import { api } from './api'
import { body, withRemoteId } from './rows'
import type { AttemptLog, CardProgress, Category, Collection, ContentWidgetSettings, ExcludedItem, LearningItem } from '../types'

/** The tables /sync/changes reports on, by the names it uses. */
export type SyncTable = 'categories' | 'collections' | 'learningItems' | 'cardProgress' | 'attemptLogs' | 'excludedItems'

/** What GET /api/sync/changes answers (LearningApp-backend SyncController). */
export interface RemoteChanges {
  /** Send back as `since` next time. */
  cursor: string
  /** No `since` was sent: these are all the rows, not changes. */
  full: boolean
  categories: Category[]
  collections: Collection[]
  learningItems: LearningItem[]
  cardProgress: CardProgress[]
  attemptLogs: AttemptLog[]
  excludedItems: ExcludedItem[]
  settings: { content_widget?: ContentWidgetSettings }
  /** Ids deleted since `since`, by table. */
  deleted: Partial<Record<SyncTable | 'settings', string[]>>
}

const TABLES: SyncTable[] = ['categories', 'collections', 'learningItems', 'cardProgress', 'attemptLogs', 'excludedItems']

/**
 * Every change since `since` (a cursor from an earlier call), or everything
 * when there's none. A first sync carries the whole library (~9 MB), hence
 * the long timeout.
 */
export async function getChanges(since?: string, onProgress?: (bytes: number) => void): Promise<RemoteChanges> {
  const path = since ? `sync/changes?since=${encodeURIComponent(since)}` : 'sync/changes'
  const changes = await api.get<RemoteChanges>(path, { timeoutMs: since ? 30_000 : 180_000, onProgress })
  // Rows carry their server id in remoteId too, as the per-table pulls stored them.
  for (const table of TABLES) (changes[table] as { id?: string }[]) = changes[table].map(withRemoteId)
  return changes
}

/**
 * Upload pending rows of any tables in one request; the server saves them in
 * one transaction, all or none. Rows go without the fields only this device
 * has (syncStatus, remoteId).
 */
export async function pushChanges(rows: Partial<Record<SyncTable, { id?: string }[]>>): Promise<void> {
  const payload: Record<string, unknown[]> = {}
  for (const [table, list] of Object.entries(rows)) {
    if (list?.length) payload[table] = list.map(row => ({ ...body(row), id: row.id! }))
  }
  await api.post('sync/push', payload, { timeoutMs: 120_000 })
}

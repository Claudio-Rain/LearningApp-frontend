import type { RemoteChanges, SyncTable } from '../remote/sync'
import { planTable, unsent, type SyncedRow } from '../sync/planChanges'
import {
  ATTEMPT_LOG_STORE,
  BY_SYNC_STATUS,
  CARD_PROGRESS_STORE,
  CATEGORIES_STORE,
  COLLECTIONS_STORE,
  dbPromise,
  EXCLUDED_ITEMS_STORE,
  LEARNING_ITEMS_STORE,
  SYNC_META_STORE,
} from './db'

const CURSOR_KEY = 'changesCursor'

interface TableSpec {
  table: SyncTable
  store: string
  stamp: (row: any) => string | undefined
  /** On a full sync, drop synced rows the server no longer has. */
  vanish: boolean
}

const TABLES: TableSpec[] = [
  { table: 'categories', store: CATEGORIES_STORE, stamp: r => r.lastModified, vanish: true },
  { table: 'collections', store: COLLECTIONS_STORE, stamp: r => r.lastModified, vanish: true },
  { table: 'learningItems', store: LEARNING_ITEMS_STORE, stamp: r => r.lastModified, vanish: true },
  { table: 'cardProgress', store: CARD_PROGRESS_STORE, stamp: r => r.last_reviewed_at, vanish: false },
  { table: 'attemptLogs', store: ATTEMPT_LOG_STORE, stamp: r => r.created_at, vanish: false },
  { table: 'excludedItems', store: EXCLUDED_ITEMS_STORE, stamp: r => r.lastModified, vanish: true },
]

/** Where the last /sync/changes left off; none before this device's first sync. */
export async function getSyncCursor(): Promise<string | undefined> {
  return (await dbPromise).get(SYNC_META_STORE, CURSOR_KEY)
}

/** Forget the cursor, so the next sync downloads everything again. */
export async function clearSyncCursor(): Promise<void> {
  await (await dbPromise).delete(SYNC_META_STORE, CURSOR_KEY)
}

/** What applySyncChanges wrote, by table. */
export type AppliedCounts = Record<SyncTable, { puts: number; deletes: number }>

/**
 * Apply a /sync/changes answer to every store, and store its cursor, in one
 * readwrite transaction: a local edit can't land between the reads and the
 * writes and be overwritten, and the cursor only moves if every row was
 * written (otherwise the next sync asks for the same changes again).
 *
 * The local rows are read inside the transaction: on a full sync the whole
 * store (rows the server no longer has are found by absence), otherwise only
 * the rows the answer names.
 */
export async function applySyncChanges(changes: RemoteChanges): Promise<AppliedCounts> {
  const db = await dbPromise
  const tx = db.transaction([...TABLES.map(t => t.store), SYNC_META_STORE], 'readwrite')
  const counts = {} as AppliedCounts

  for (const spec of TABLES) {
    const store = tx.objectStore(spec.store)
    const remote = changes[spec.table] as SyncedRow[]
    const deleted = changes.deleted[spec.table] ?? []
    const local = new Map<string, SyncedRow>()

    if (changes.full) {
      for (const row of (await store.getAll()) as SyncedRow[]) if (row.id) local.set(row.id, row)
    } else {
      const ids = [...new Set([...remote.map(r => r.id!), ...deleted])]
      const rows = await Promise.all(ids.map(id => store.get(id) as Promise<SyncedRow | undefined>))
      rows.forEach((row, i) => row && local.set(ids[i]!, row))
    }

    const { puts, deletes } = planTable({
      remote,
      local,
      deleted,
      stamp: spec.stamp,
      full: changes.full,
      vanish: spec.vanish,
    })
    for (const id of deletes) void store.delete(id)
    for (const row of puts) void store.put(row)
    counts[spec.table] = { puts: puts.length, deletes: deletes.length }
  }

  void tx.objectStore(SYNC_META_STORE).put(changes.cursor, CURSOR_KEY)
  await tx.done
  return counts
}

/** Rows to upload, by table: each table's pending and error rows. */
export type UnsentRows = Partial<Record<SyncTable, SyncedRow[]>>

/** Every row with a local change not uploaded yet, read through the syncStatus index. */
export async function getUnsentRows(): Promise<UnsentRows> {
  const db = await dbPromise
  const tx = db.transaction(TABLES.map(t => t.store), 'readonly')
  const out: UnsentRows = {}
  for (const spec of TABLES) {
    const index = tx.objectStore(spec.store).index(BY_SYNC_STATUS)
    const rows = [...(await index.getAll('pending')), ...(await index.getAll('error'))] as SyncedRow[]
    if (rows.length) out[spec.table] = rows
  }
  await tx.done
  return out
}

/**
 * Mark uploaded rows synced, in one transaction. A row edited again while it
 * was on its way up is left pending, so that edit goes up on the next push
 * (marking the stored copy synced would silently drop it).
 */
export async function markRowsSynced(sent: UnsentRows): Promise<void> {
  const db = await dbPromise
  const tx = db.transaction(TABLES.map(t => t.store), 'readwrite')
  for (const spec of TABLES) {
    const store = tx.objectStore(spec.store)
    for (const row of sent[spec.table] ?? []) {
      const current = (await store.get(row.id!)) as SyncedRow | undefined
      if (current && unsent(current) && sameRow(current, row)) void store.put({ ...current, syncStatus: 'synced' })
    }
  }
  await tx.done
}

const sameRow = (a: SyncedRow, b: SyncedRow) => {
  const { syncStatus: _a, ...restA } = a
  const { syncStatus: _b, ...restB } = b
  return JSON.stringify(restA) === JSON.stringify(restB)
}

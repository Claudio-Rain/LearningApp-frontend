import * as local from '../local'
import * as remote from '../remote'
import type { SyncTable } from '../remote/sync'
import { applyRemoteContentWidget } from '../operations/contentWidget'
import { fixItemCounts } from '../operations/learningItems'
import { announceSyncChanges, formatBytes, setSyncStep } from './syncEvents'

/** "Saving 1,234 cards and 56 collections" — what applying this answer writes. */
function savingStep(changes: remote.RemoteChanges): string {
  const n = (count: number, one: string, many: string) => `${count.toLocaleString()} ${count === 1 ? one : many}`
  const parts: string[] = []
  if (changes.learningItems.length) parts.push(n(changes.learningItems.length, 'card', 'cards'))
  if (changes.collections.length) parts.push(n(changes.collections.length, 'collection', 'collections'))
  const study = changes.cardProgress.length + changes.attemptLogs.length
  if (study) parts.push(n(study, 'study record', 'study records'))
  return parts.length ? `Saving ${parts.join(', ')}` : 'Saving'
}

/**
 * Bring this device up to date with the server in one request: only what
 * changed since the last sync, or everything on this device's first sync (or
 * after clearSyncCursor). Replaces the per-table pulls, which downloaded the
 * whole library (~9 MB) every time. Open screens hear about what changed
 * (onSyncChanges), so they can reload.
 */
export async function pullChanges(): Promise<void> {
  const since = await local.getSyncCursor()
  const what = since ? 'changes' : 'your library'
  setSyncStep(since ? 'Checking for changes' : 'Asking the server for your library')
  const changes = await remote.getChanges(since, bytes => setSyncStep(`Downloading ${what} · ${formatBytes(bytes)}`))
  setSyncStep(savingStep(changes))
  const counts = await local.applySyncChanges(changes)
  await applyRemoteContentWidget(changes.settings.content_widget)

  const changed = new Set<SyncTable | 'settings'>()
  for (const [table, c] of Object.entries(counts) as [SyncTable, { puts: number; deletes: number }][]) {
    if (c.puts + c.deletes > 0) changed.add(table)
  }
  if (changes.settings.content_widget) changed.add('settings')

  if (changed.has('collections') || changed.has('learningItems')) await fixItemCounts()
  announceSyncChanges(changed)
}

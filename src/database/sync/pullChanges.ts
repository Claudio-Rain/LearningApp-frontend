import * as local from '../local'
import * as remote from '../remote'
import type { SyncTable } from '../remote/sync'
import { applyRemoteContentWidget } from '../operations/contentWidget'
import { fixItemCounts } from '../operations/learningItems'
import { announceSyncChanges } from './syncEvents'

/**
 * Bring this device up to date with the server in one request: only what
 * changed since the last sync, or everything on this device's first sync (or
 * after clearSyncCursor). Replaces the per-table pulls, which downloaded the
 * whole library (~9 MB) every time. Open screens hear about what changed
 * (onSyncChanges), so they can reload.
 */
export async function pullChanges(): Promise<void> {
  const since = await local.getSyncCursor()
  const changes = await remote.getChanges(since)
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

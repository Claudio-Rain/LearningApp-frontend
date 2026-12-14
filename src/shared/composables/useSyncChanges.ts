import { onMounted, onUnmounted } from 'vue'
import { onSyncChanges, type ChangedTables } from '@/database'
import type { SyncTable } from '@/database/remote/sync'

/**
 * While the component is mounted, run `fn` whenever a background sync brings
 * changes to any of `tables` from the server (another device, the assistant,
 * a content script), so the screen shows them without a reload.
 */
export function useSyncChanges(tables: (SyncTable | 'settings')[], fn: (changed: ChangedTables) => void) {
  let off: (() => void) | undefined
  onMounted(() => {
    off = onSyncChanges(changed => {
      if (tables.some(t => changed.has(t))) fn(changed)
    })
  })
  onUnmounted(() => off?.())
}

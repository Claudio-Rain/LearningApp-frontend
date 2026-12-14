import { computed, onMounted, onUnmounted, ref } from 'vue'
import { getSyncState, onSyncState, resyncEverything, syncAll, type SyncState } from '@/database'

/**
 * The background sync in a few words ("Synced 2 min ago"), for where the Pull
 * button used to be, plus the two things one may still want by hand: sync now,
 * and download everything again.
 */
export function useSyncStatus() {
  const state = ref<SyncState>(getSyncState())
  const online = ref(navigator.onLine)
  const now = ref(Date.now())
  const resyncing = ref(false)

  let off: (() => void) | undefined
  let tick: ReturnType<typeof setInterval> | undefined
  const setOnline = () => (online.value = navigator.onLine)
  onMounted(() => {
    off = onSyncState(s => (state.value = s))
    tick = setInterval(() => (now.value = Date.now()), 30_000)
    window.addEventListener('online', setOnline)
    window.addEventListener('offline', setOnline)
  })
  onUnmounted(() => {
    off?.()
    clearInterval(tick)
    window.removeEventListener('online', setOnline)
    window.removeEventListener('offline', setOnline)
  })

  const busy = computed(() => state.value.running || resyncing.value)

  const label = computed(() => {
    if (resyncing.value) return 'Downloading everything…'
    if (state.value.running) return 'Syncing…'
    if (!online.value) return 'Offline · saved on this device'
    if (state.value.failed) return "Couldn't sync · will retry"
    const at = state.value.lastSuccessAt
    if (!at) return 'Not synced yet'
    const minutes = Math.floor((now.value - at) / 60_000)
    if (minutes < 1) return 'Synced just now'
    if (minutes < 60) return `Synced ${minutes} min ago`
    return `Synced at ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
  })

  const icon = computed(() => {
    if (!online.value) return 'mdi-cloud-off-outline'
    if (state.value.failed) return 'mdi-cloud-alert-outline'
    return 'mdi-cloud-check-outline'
  })

  const syncNow = () => {
    now.value = Date.now()
    syncAll().catch(err => console.error('Sync failed:', err))
  }

  const resync = async () => {
    if (!confirm('Download everything from the server again? Changes not uploaded yet are kept.')) return
    resyncing.value = true
    try {
      await resyncEverything()
    } catch (err) {
      console.error('Full resync failed:', err)
    } finally {
      resyncing.value = false
      now.value = Date.now()
    }
  }

  return { label, icon, busy, online, syncNow, resync }
}

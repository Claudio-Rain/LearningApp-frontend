import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { getSyncState, onSyncState, resyncEverything, syncAll, type SyncState } from '@/database'

/**
 * The background sync in a few words, plus the two things one may still want
 * by hand: sync now, and download everything again.
 *
 * `label` always says how it's going (for a menu). `notice` is what may show
 * on the page, and is null while all is well: like a document editor, the
 * sync speaks up only when offline, when it failed, or when a run is slow
 * enough to notice (the first download), then says "Up to date" and goes.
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

  // A quick sync (most of them) never shows; one still going after this long does.
  const SLOW_MS = 1500
  const SETTLED_MS = 2000
  const slow = ref(false)
  const settled = ref(false)
  let slowTimer: ReturnType<typeof setTimeout> | undefined
  let settledTimer: ReturnType<typeof setTimeout> | undefined
  watch(busy, b => {
    clearTimeout(slowTimer)
    clearTimeout(settledTimer)
    if (b) {
      settled.value = false
      slowTimer = setTimeout(() => (slow.value = true), SLOW_MS)
      return
    }
    if (slow.value && !state.value.failed) {
      settled.value = true
      settledTimer = setTimeout(() => (settled.value = false), SETTLED_MS)
    }
    slow.value = false
  }, { immediate: true })
  onUnmounted(() => {
    clearTimeout(slowTimer)
    clearTimeout(settledTimer)
  })

  /** While running: what it's doing now ("Downloading your library · 2.4 MB…"). */
  const busyText = computed(() => {
    if (state.value.running && state.value.step) return `${state.value.step}…`
    return resyncing.value ? 'Downloading everything…' : 'Syncing…'
  })

  /** What to show on the page right now, or null to show nothing. */
  const notice = computed<{ text: string; icon: string | null } | null>(() => {
    if (!online.value) return { text: 'Offline · saved on this device', icon: 'mdi-cloud-off-outline' }
    if (busy.value && slow.value) return { text: busyText.value, icon: null }
    if (state.value.failed && !busy.value) return { text: "Couldn't sync · will retry", icon: 'mdi-cloud-alert-outline' }
    if (settled.value) return { text: 'Up to date', icon: 'mdi-cloud-check-outline' }
    return null
  })

  const label = computed(() => {
    if (busy.value) return busyText.value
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

  return { label, icon, notice, busy, online, syncNow, resync }
}

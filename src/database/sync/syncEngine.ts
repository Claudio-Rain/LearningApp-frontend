import { pushContentWidget } from '../operations'
import * as local from '../local'
import { pullChanges } from './pullChanges'
import { setSyncState } from './syncEvents'
import { pushPending } from './pushChanges'

/**
 * The per-table pushes callers run after an edit. Each uploads every pending
 * row of every table now (pushPending: one request, read through the
 * syncStatus index), so they're one function under the old names. A failed
 * upload leaves the rows pending for the next sync.
 */
async function pushPendingQuietly() {
  try {
    await pushPending()
  } catch (err) {
    console.error('Failed to push pending changes:', err)
  }
}
export const syncCategories = pushPendingQuietly
export const syncCollections = pushPendingQuietly
export const syncLearningItems = pushPendingQuietly
export const syncCardProgress = pushPendingQuietly
export const syncAttemptLogs = pushPendingQuietly

// Runs are shared rather than stacked: a call while one is in flight waits for
// that one (app start and the collections page used to start two at once).
// A sync is one small request now (pullChanges), but a device's first one
// still downloads the whole library, and syncIfStale keeps screens that sync
// on open from repeating it.
let running: Promise<void> | null = null
let lastSyncAt = 0

/** Pull and push everything now; joins the run already in progress, if any. */
export function syncAll(): Promise<void> {
  if (!navigator.onLine) return Promise.resolve()
  if (!running) {
    setSyncState({ running: true, step: undefined })
    running = runSync().then(
      () => setSyncState({ running: false, step: undefined, failed: false, lastSuccessAt: Date.now() }),
      err => {
        setSyncState({ running: false, step: undefined, failed: true })
        throw err
      },
    ).finally(() => {
      running = null
      lastSyncAt = Date.now()
    })
  }
  return running
}

/**
 * Forget where the last sync left off and download everything again: the way
 * out if this device's copy ever looks wrong. Local changes not uploaded yet
 * are kept (and uploaded).
 */
export async function resyncEverything(): Promise<void> {
  await running?.catch(() => {})
  await local.clearSyncCursor()
  await syncAll()
}

/**
 * syncAll, unless one finished less than `maxAgeMs` ago. For screens that sync
 * whenever they open; resolves to whether a sync ran.
 */
export async function syncIfStale(maxAgeMs = 30_000): Promise<boolean> {
  if (!running && Date.now() - lastSyncAt < maxAgeMs) return false
  await syncAll()
  return true
}

async function runSync() {
  // One request for every table: only what changed since the last sync.
  // A failed pull still lets the pushes run; then the first failure is
  // rethrown, so the sync counts as failed (the status line shows it).
  const pulled = await pullChanges().then(() => undefined, (err: unknown) => err ?? new Error('pull failed'))
  // Pushes run after the pull, so a pull never reads a half-pushed row.
  const pushes = await Promise.allSettled([pushPending(), pushContentWidget()])
  const failed = pushes.find((r): r is PromiseRejectedResult => r.status === 'rejected')
  if (pulled) throw pulled
  if (failed) throw failed.reason
}

/** While the app is on screen, how often to check the server for changes (one small request). */
const POLL_MS = 2 * 60_000
let started = false
let poll: ReturnType<typeof setInterval> | undefined

/**
 * Keep this device in sync without anyone pressing a button: now, whenever
 * the connection comes back, whenever the app comes back on screen, and every
 * couple of minutes while it stays there (so the assistant's edits and other
 * devices' study show up). Started once, by App.vue; later calls do nothing.
 */
export function startSyncEngine() {
  if (started) return
  started = true
  window.addEventListener('online', onOnline)
  document.addEventListener('visibilitychange', onVisibility)
  onVisibility()
}

export function stopSyncEngine() {
  started = false
  window.removeEventListener('online', onOnline)
  document.removeEventListener('visibilitychange', onVisibility)
  clearInterval(poll)
  poll = undefined
}

function onOnline() {
  syncAll().catch(err => console.error('Sync after reconnecting failed:', err))
}

// A hidden tab or a phone in a pocket doesn't poll; coming back syncs at once
// (unless one ran in the last half minute).
function onVisibility() {
  clearInterval(poll)
  poll = undefined
  if (document.visibilityState !== 'visible') return
  syncIfStale().catch(err => console.error('Background sync failed:', err))
  poll = setInterval(() => {
    syncIfStale(POLL_MS / 2).catch(err => console.error('Background sync failed:', err))
  }, POLL_MS)
}

import type { SyncTable } from '../remote/sync'

/** Tables a sync wrote to (rows added, updated or removed on this device). */
export type ChangedTables = ReadonlySet<SyncTable | 'settings'>

// A plain EventTarget, not Vue state: the database layer also runs in the
// extension's service worker, which has no Vue app.
const target = new EventTarget()

/** Tell open screens that a sync brought changes from the server. */
export function announceSyncChanges(tables: ChangedTables) {
  if (tables.size) target.dispatchEvent(new CustomEvent('changed', { detail: tables }))
}

/** Run `fn` whenever a sync brings changes; returns the unsubscribe. */
export function onSyncChanges(fn: (tables: ChangedTables) => void): () => void {
  const listener = (e: Event) => fn((e as CustomEvent<ChangedTables>).detail)
  target.addEventListener('changed', listener)
  return () => target.removeEventListener('changed', listener)
}

/** What the background sync is up to, for the small status line on screen. */
export interface SyncState {
  running: boolean
  /** When the last sync finished without an error (ms since epoch); 0 = not yet in this session. */
  lastSuccessAt: number
  /** The last sync failed (offline server, timeout…); cleared by the next success. */
  failed: boolean
  /** While running: what it's doing right now, in a few words ("Downloading · 2.4 MB"). */
  step?: string
}

let state: SyncState = { running: false, lastSuccessAt: 0, failed: false }

/** Say what the running sync is doing now (shown under "Syncing…" once it's slow). */
export function setSyncStep(step: string | undefined) {
  if (state.step !== step) setSyncState({ step })
}

/** "2.4 MB", "830 KB": a byte count for the status line. */
export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function getSyncState(): SyncState {
  return state
}

export function setSyncState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  target.dispatchEvent(new Event('state'))
}

/** Run `fn` whenever the sync state changes; returns the unsubscribe. */
export function onSyncState(fn: (s: SyncState) => void): () => void {
  const listener = () => fn(state)
  target.addEventListener('state', listener)
  return () => target.removeEventListener('state', listener)
}

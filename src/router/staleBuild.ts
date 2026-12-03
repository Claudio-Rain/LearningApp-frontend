import type { Router } from 'vue-router'

/*
 * A tab left open across a deploy still runs the old build, whose lazy pages
 * (Progress, Study…) point at chunk files the new build no longer has. Opening
 * one then fails silently: the click does nothing. The fix is to load the new
 * build, landing on the page that was asked for.
 */

const RELOADED_AT = 'staleBuildReloadedAt'
/** A second failure this soon after reloading is a real outage, not a stale tab: don't loop. */
const LOOP_GUARD_MS = 10_000

/** The errors browsers give when a dynamically imported chunk can't be fetched. */
export function isChunkLoadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err)
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(message)
}

/** Reloads into `href` unless a reload already happened moments ago. Returns whether it reloaded. */
export function reloadOnce(href: string, storage: Storage = sessionStorage, now = Date.now()): boolean {
  const last = Number(storage.getItem(RELOADED_AT))
  if (last && now - last < LOOP_GUARD_MS) return false
  storage.setItem(RELOADED_AT, String(now))
  window.location.assign(href)
  return true
}

export function recoverFromStaleBuild(router: Router): void {
  router.onError((err, to) => {
    if (isChunkLoadError(err)) reloadOnce(router.resolve(to.fullPath).href)
  })
  // Vite's own signal for a failed preload (CSS or JS) outside navigation.
  window.addEventListener('vite:preloadError', event => {
    if (reloadOnce(window.location.href)) event.preventDefault()
  })
}

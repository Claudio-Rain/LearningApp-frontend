/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from 'virtual:pwa-register'
import type { Router } from 'vue-router'

const HOUR = 60 * 60 * 1000
const VERSION_CHECK_MS = 20 * 1000
const FRESH_MS = 15 * 1000

/**
 * Registers the service worker that lets the website open with no connection
 * and be installed as an app. Only on the website (http/https): the Chrome
 * extension shares this build but runs from chrome-extension://.
 *
 * A new deploy is downloaded in the background and takes over at a moment
 * that can't interrupt anything:
 * - at once, within 15 s of opening or coming back if the user hasn't touched
 *   it yet (a page left open on screen is never reloaded under the user's eyes:
 *   deploys made it blink while it sat beside another window);
 * - on the next move to another page (the reload lands on that page);
 * - when the app goes out of sight (tab switched, app minimized).
 * While on screen it asks the server for its build every 20 seconds
 * (version.json, a few bytes), so a deploy is noticed in seconds, not hours.
 * A study session on screen is never reloaded under the user.
 *
 * It looks for a deploy whenever the app comes back on screen, not only
 * hourly: an installed iPhone app is suspended in the background (timers
 * stop) and resumed rather than reloaded, so without that it kept an old
 * version for days.
 */
export function registerServiceWorker(router: Router) {
  if (!/^https?:$/.test(location.protocol) || !('serviceWorker' in navigator)) return

  let ready = false
  let touched = false
  let backAt = Date.now()
  // Just opened or back on screen, and not touched yet: reloading costs nothing.
  const fresh = () => !touched && Date.now() - backAt < FRESH_MS
  let registration: ServiceWorkerRegistration | undefined
  const markTouched = () => { touched = true }
  const watchTouches = () => {
    touched = false
    backAt = Date.now()
    window.addEventListener('pointerdown', markTouched, { once: true, capture: true })
    window.addEventListener('keydown', markTouched, { once: true, capture: true })
  }
  watchTouches()

  // The new version already took over while this page kept running the old
  // code: on iPhone the switch made on the way out lands while the app is
  // frozen, the reload that should follow never comes, and there's no waiting
  // worker left to switch again, so it stayed old until killed by hand.
  let swapped = false
  const hadController = !!navigator.serviceWorker.controller
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) swapped = true
  })

  // The server has a newer build than this page (version.json, checked every 20 s
  // while on screen). The stored page is refreshed from the server each time
  // it opens, so a plain reload is enough even before the new worker is in;
  // once per build, so a page still stored old can't make it reload in a loop.
  let stale = false
  const RELOADED_KEY = 'pwa.reloadedFor'
  let latest = ''
  const pending = () => ready || swapped || stale

  const apply = () => {
    if (registration?.waiting) void updateSW(true)
    else if (swapped) location.reload()
    else if (stale && sessionStorage.getItem(RELOADED_KEY) !== latest) {
      sessionStorage.setItem(RELOADED_KEY, latest)
      location.reload()
    }
  }

  const checkVersion = async () => {
    if (document.visibilityState === 'hidden') return
    try {
      const res = await fetch('/version.json', { cache: 'no-store' })
      if (!res.ok) return
      const { build } = await res.json() as { build?: string }
      if (!build || build === __BUILD_TIME__) return
      latest = build
      if (!stale) void registration?.update()
      stale = true
      if (fresh()) apply()
    } catch {
      // Offline: try again on the next check.
    }
  }
  setInterval(() => void checkVersion(), VERSION_CHECK_MS)

  const updateSW = registerSW({
    onNeedRefresh() {
      ready = true
      if (fresh() || document.visibilityState === 'hidden') apply()
    },
    onRegisteredSW(_url, reg) {
      registration = reg
      // Long-open tabs check for a deploy every hour too.
      if (reg) setInterval(() => void reg.update(), HOUR)
    }
  })

  // Back on screen: as good as freshly opened until the next touch. iPhone
  // apps don't always say so with visibilitychange when resumed, so pageshow
  // and focus count too; checking twice is harmless.
  let lastBack = 0
  const onBack = () => {
    if (document.visibilityState === 'hidden' || Date.now() - lastBack < 2000) return
    lastBack = Date.now()
    watchTouches()
    if (pending()) apply()
    else {
      void registration?.update()
      void checkVersion()
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (pending()) apply()
      return
    }
    onBack()
  })
  window.addEventListener('pageshow', onBack)
  // Only the installed iPhone app: on a computer, clicking back into a window
  // that never left the screen isn't coming back.
  if ((navigator as Navigator & { standalone?: boolean }).standalone) window.addEventListener('focus', onBack)

  // Moving to another page is a natural break: load the new version there.
  router.afterEach((to, from) => {
    if (pending() && from.matched.length && to.fullPath !== from.fullPath) apply()
  })
}

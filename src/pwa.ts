/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from 'virtual:pwa-register'
import type { Router } from 'vue-router'

const HOUR = 60 * 60 * 1000

/**
 * Registers the service worker that lets the website open with no connection
 * and be installed as an app. Only on the website (http/https): the Chrome
 * extension shares this build but runs from chrome-extension://.
 *
 * A new deploy is downloaded in the background and takes over at a moment
 * that can't interrupt anything:
 * - at once, if the user hasn't touched the app since it opened or came back
 *   on screen;
 * - on the next move to another page (the reload lands on that page);
 * - when the app goes out of sight (tab switched, app minimized).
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
  let registration: ServiceWorkerRegistration | undefined
  const markTouched = () => { touched = true }
  const watchTouches = () => {
    touched = false
    window.addEventListener('pointerdown', markTouched, { once: true, capture: true })
    window.addEventListener('keydown', markTouched, { once: true, capture: true })
  }
  watchTouches()

  const updateSW = registerSW({
    onNeedRefresh() {
      ready = true
      if (!touched || document.visibilityState === 'hidden') void updateSW(true)
    },
    onRegisteredSW(_url, reg) {
      registration = reg
      // Long-open tabs check for a deploy every hour too.
      if (reg) setInterval(() => void reg.update(), HOUR)
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      if (ready) void updateSW(true)
      return
    }
    // Back on screen: as good as freshly opened until the next touch.
    watchTouches()
    if (ready) void updateSW(true)
    else void registration?.update()
  })

  // Moving to another page is a natural break: load the new version there.
  router.afterEach((to, from) => {
    if (ready && from.matched.length && to.fullPath !== from.fullPath) void updateSW(true)
  })
}

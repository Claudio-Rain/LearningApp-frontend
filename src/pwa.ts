/// <reference types="vite-plugin-pwa/client" />
import { registerSW } from 'virtual:pwa-register'

const HOUR = 60 * 60 * 1000

/**
 * Registers the service worker that lets the website open with no connection
 * and be installed as an app. Only on the website (http/https): the Chrome
 * extension shares this build but runs from chrome-extension://.
 *
 * A new deploy is downloaded in the background. It takes over at once if the
 * user hasn't touched the app yet (just opened), else the next time the app
 * is out of sight (tab switched, app minimized), so a study session on screen
 * is never reloaded under the user. iOS suspends a backgrounded app almost at
 * once, so the "just opened" case is the one that updates an iPhone.
 */
export function registerServiceWorker() {
  if (!/^https?:$/.test(location.protocol) || !('serviceWorker' in navigator)) return

  let ready = false
  let touched = false
  const markTouched = () => { touched = true }
  window.addEventListener('pointerdown', markTouched, { once: true, capture: true })
  window.addEventListener('keydown', markTouched, { once: true, capture: true })

  const updateSW = registerSW({
    onNeedRefresh() {
      ready = true
      if (!touched || document.visibilityState === 'hidden') void updateSW(true)
    },
    // Long-open tabs and installed apps check for a deploy every hour.
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), HOUR)
    }
  })

  document.addEventListener('visibilitychange', () => {
    if (ready && document.visibilityState === 'hidden') void updateSW(true)
  })
}

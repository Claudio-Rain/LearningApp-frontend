import type { Router } from 'vue-router'

/*
 * The loading screen (#boot in index.html: the icon on the theme's background,
 * the same as the iPhone launch screen) stays up until the first screen has
 * its data, and then the whole app replaces it in one fade. Showing the app
 * as each part arrived made it appear in steps: the bar, then a faded list,
 * then the rest.
 */

let done = false

export function markAppReady(): void {
  if (done) return
  done = true
  // A frame first, so the screen's last change is painted under the fade.
  requestAnimationFrame(() => {
    document.documentElement.classList.add('app-ready')
    setTimeout(() => document.getElementById('boot')?.remove(), 400)
  })
}

/** Screens that read their data first, and call markAppReady once shown whole. */
const WAITS_FOR_DATA = new Set(['collections', 'study'])
/** However long the data takes, the app shows by then. */
const MAX_WAIT_MS = 3000

export function revealWhenReady(router: Router): void {
  void router.isReady().then(() => {
    if (!WAITS_FOR_DATA.has(String(router.currentRoute.value.name))) markAppReady()
  })
  setTimeout(markAppReady, MAX_WAIT_MS)
}

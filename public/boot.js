// Runs before the app's code loads: paints the page in the theme's background
// at once, so opening the app goes from the launch screen straight to the app
// instead of flashing white in between (the page is white until Vuetify sets
// the theme). Same choice as useAppTheme: the saved preference, else the OS.
// A file, not an inline script: index.html is also the Chrome extension's
// popup, where inline scripts are blocked.
(function () {
  try {
    var pref = localStorage.getItem('appThemePreference')
    var dark = pref === 'dark' || (pref !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    var color = dark ? '#212121' : '#FFFFFF'
    var root = document.documentElement
    root.style.background = color
    root.style.colorScheme = dark ? 'dark' : 'light'
    // The screen's own size, so the loading icon can sit exactly where the
    // iPhone launch screen draws it (the middle of the whole screen), not the
    // middle of the page, which can stop above the home bar.
    root.style.setProperty('--screen-w', screen.width + 'px')
    root.style.setProperty('--screen-h', screen.height + 'px')
    var meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', color)
  } catch (e) {
    // No storage (private mode): the page just starts white, as before.
  }
})()

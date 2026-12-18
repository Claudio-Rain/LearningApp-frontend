import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'path'
import path from 'path'

// When this build was made. Shown in the menu (tells at a glance whether a
// device runs the latest deploy) and written to version.json, which an open
// app checks every 20 seconds to notice a deploy (pwa.ts).
const BUILD_TIME = new Date().toISOString()

export default defineConfig({
  define: {
    __BUILD_TIME__: JSON.stringify(BUILD_TIME)
  },
  plugins: [
    {
      name: 'version-file',
      apply: 'build',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_TIME }) })
      }
    },
    // <math-field> is MathLive's web component (the Study math sheet, MathSheet.vue).
    vue({ template: { compilerOptions: { isCustomElement: tag => tag === 'math-field' } } }),
    vuetify(),
    // Installable web app that opens with no connection: a service worker keeps
    // every built file on the device (the cards themselves already live in
    // IndexedDB). main.ts registers it on the website only, never in the
    // Chrome extension, which shares this build and has its own worker.
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      manifestFilename: 'app.webmanifest',
      manifest: {
        name: 'Learning App',
        short_name: 'Learning',
        description: 'Flashcards that work offline',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#212121',
        theme_color: '#212121',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // The extension's own files, and the iPhone launch screens (iOS keeps
        // those itself when the app is added to the home screen).
        globIgnores: ['background.js', 'content.js', 'manifest.json', 'splash/**'],
        // Mermaid, Highcharts and the editors make some chunks large.
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        // The icon font is asked for as …webfont-hash.woff2?v=7.4.47; without
        // ignoring "v" it misses the stored copy and the icons fail offline.
        ignoreURLParametersMatching: [/^v$/, /^utm_/, /^fbclid$/],
        // Any page path opens the app offline; server endpoints never do.
        // Pages open from the device at once, and the copy is refreshed from the
        // server behind them for next time. Waiting for the server first cost
        // about a second on every launch. A deploy still shows up quickly: the
        // open app checks version.json and reloads (pwa.ts), and the stored page
        // isn't tied to the worker's own copy, which on an iPhone app could stay
        // old for many launches.
        navigateFallback: null,
        directoryIndex: '__no_directory_index__',
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' && !/^\/(api|mcp|swagger)(\/|$)/.test(url.pathname),
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'pages',
              precacheFallback: { fallbackURL: 'index.html' }
            }
          }
        ],
        cleanupOutdatedCaches: true
      }
    })
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src')
    }
  },
  // `npm run dev` serves the app on its own port; send its /api calls to the
  // local backend (LearningApp-backend, `dotnet run` → http://localhost:5000),
  // so the app always calls its own origin, as it does in production.
  server: {
    proxy: {
      '/api': 'http://localhost:5000'
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        popup: resolve(__dirname, 'index.html'),
        background: resolve(__dirname, 'src/background.js'),
        content: resolve(__dirname, 'src/content.js')
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'popup' ? '[name]-[hash].js' : '[name].js'
      }
    }
  }
})
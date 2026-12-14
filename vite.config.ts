import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'path'
import path from 'path'

// When this build was made. Shown in the menu (tells at a glance whether a
// device runs the latest deploy) and written to version.json, which an open
// app checks every minute to notice a deploy (pwa.ts).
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
    vue(),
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
        // The extension's own files, not part of the website.
        globIgnores: ['background.js', 'content.js', 'manifest.json'],
        // Mermaid, Highcharts and the editors make some chunks large.
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        // The icon font is asked for as …webfont-hash.woff2?v=7.4.47; without
        // ignoring "v" it misses the stored copy and the icons fail offline.
        ignoreURLParametersMatching: [/^v$/, /^utm_/, /^fbclid$/],
        // Any page path opens the app offline; server endpoints never do.
        // Pages come from the server first and from the device only offline (or
        // after 3 s without an answer). Serving the stored page first meant a
        // deploy showed up only after the new worker installed and took over,
        // which on an iPhone app could take many launches.
        navigateFallback: null,
        directoryIndex: '__no_directory_index__',
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.mode === 'navigate' && !/^\/(api|mcp|swagger)(\/|$)/.test(url.pathname),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'pages',
              networkTimeoutSeconds: 3,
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
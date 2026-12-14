import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'path'
import path from 'path'

export default defineConfig({
  plugins: [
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
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/api\//, /^\/mcp\//, /^\/swagger/],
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
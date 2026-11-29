import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { resolve } from 'path'
import path from 'path'

export default defineConfig({
  plugins: [vue(), vuetify()],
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
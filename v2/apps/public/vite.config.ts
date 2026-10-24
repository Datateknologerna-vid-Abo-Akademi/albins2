import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Public SPA. The production deployment serves dist/ from Workers Static
 * Assets, so page requests never invoke a Worker. The dev proxy points API
 * calls at the local albins-v2-api worker.
 */
export default defineConfig({
  base: '/',
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    target: 'es2022',
  },
})

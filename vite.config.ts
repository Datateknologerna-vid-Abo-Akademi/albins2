import { fileURLToPath } from 'node:url'
import { cloudflare } from '@cloudflare/vite-plugin'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    cloudflare(),
    VitePWA({
      filename: 'service-worker.js',
      outDir: 'dist/client',
      registerType: 'autoUpdate',
      injectRegister: false,
      manifest: {
        id: '/', name: 'Albins sångbok', short_name: 'Albins', lang: 'sv',
        start_url: '/', scope: '/', display: 'standalone',
        theme_color: '#081039', background_color: '#081039',
        icons: [{ src: '/note.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: {
        globPatterns: ['**/*.{html,js,css,svg,woff2,webmanifest}'],
        globIgnores: ['**/admin-*.{js,css}', 'note.svg', 'manifest.webmanifest'],
        skipWaiting: true,
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/api(?:\/|\?|$)/, /^\/admin(?:\/|\?|$)/, /^\/cdn-cgi\//],
      },
    }),
  ],
})

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import path from 'node:path'

// Constellation Vite config — PWA enabled, dev proxy to Hono (8521),
// source served from :5173 during development, prod built into dist/ and
// mounted by Hono at runtime.
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Constellation v1 is LAN-only / HTTP.  Service Worker registration is
      // best-effort — see src/lib/pwa.ts where we sniff `isSecureContext`
      // and silently skip on non-secure origins to avoid console exceptions.
      registerType: 'prompt',
      injectRegister: false, // we manage registration manually
      strategies: 'generateSW',
      workbox: {
        // App-shell only, per PRD §G4 — never cache /api/* responses.
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            // static fonts/images only
            urlPattern: ({ request }) =>
              ['style', 'script', 'worker', 'image', 'font'].includes(request.destination),
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'constellation-static' },
          },
        ],
        navigateFallbackDenylist: [/^\/api\//],
      },
      manifest: {
        name: 'Constellation',
        short_name: 'Constellation',
        description: 'LAN-side aggregator for projects, scripts and secrets.',
        theme_color: '#0a0c10',
        background_color: '#0a0c10',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      devOptions: { enabled: false }, // SW disabled in dev
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': {
        target: 'http://localhost:8521',
        changeOrigin: false,
        // SSE needs to stay open
        ws: false,
      },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
  },
})

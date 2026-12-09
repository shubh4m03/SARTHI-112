/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Brand tokens from src/index.css (light theme): --color-ink and --color-paper.
const INK = '#14161a'
const PAPER = '#f3f0e8'

// The service-worker CacheStorage global, used inside the serialised workbox plugin below.
declare const caches: { open(name: string): Promise<{ delete(url: string): Promise<boolean> }> }

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'generateSW',
      registerType: 'autoUpdate',
      // External /registerSW.js: the CSP forbids inline scripts, and no app code imports a virtual module.
      injectRegister: 'script',
      devOptions: { enabled: false },
      // The PNG icons are already in the precache via globPatterns; listing them twice would duplicate entries.
      includeManifestIcons: false,
      manifest: {
        name: 'SARTHI-112',
        short_name: 'SARTHI-112',
        description: 'Check emergency messages against official alerts and prepare a verified handoff for 112.',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: INK,
        background_color: PAPER,
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // A new deploy takes over at once. vite-plugin-pwa only adds these itself for
        // injectRegister 'auto'; with 'script' (CSP) a new worker would wait until every tab closed,
        // so old app shells (and old safety rules) kept running after a deploy.
        skipWaiting: true,
        clientsClaim: true,
        // The whole app shell, lazy route chunks included, so /offline opens with no network.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json}'],
        // Font subsets for scripts the app never renders (EN/HI/PA only) stay out of the precache.
        globIgnores: ['**/*-{cyrillic,cyrillic-ext,greek,greek-ext,vietnamese}-wght-*.woff2'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // Only GET /api/cards/{id} is ever cached; every other /api/* call goes straight to the network.
        // NetworkFirst, not stale-while-revalidate: SWR would show a one-poll-stale status while online.
        runtimeCaching: [
          {
            urlPattern: ({ url, request, sameOrigin }) =>
              sameOrigin && request.method === 'GET' && /^\/api\/cards\/[^/]+$/.test(url.pathname),
            handler: 'NetworkFirst',
            method: 'GET',
            options: {
              cacheName: 'sarthi-cards',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 20, maxAgeSeconds: 86400 },
              plugins: [
                // Serialised into sw.js: plain JS, no references outside the function bodies.
                // The markers let src/test/pwa.test.ts run this exact code.
                // card-cache-plugin:start
                {
                  cacheWillUpdate: async ({ request, response }) => {
                    if (response.status === 404) {
                      // The card is gone (expired or revoked): drop any copy so offline never shows it.
                      await (await caches.open('sarthi-cards')).delete(request.url)
                      return null
                    }
                    if (response.status !== 200) return null
                    const headers = new Headers(response.headers)
                    headers.set('x-fetched-at', String(Date.now()))
                    return new Response(await response.arrayBuffer(), {
                      status: response.status,
                      statusText: response.statusText,
                      headers,
                    })
                  },
                  cachedResponseWillBeUsed: async ({ cachedResponse, request }) => {
                    if (!cachedResponse) return null
                    const body = await cachedResponse.arrayBuffer()
                    let expireAt = Number.NaN
                    try {
                      expireAt = Date.parse(JSON.parse(new TextDecoder().decode(body)).expire_at)
                    } catch {
                      // Not a card body: served as is.
                    }
                    if (expireAt <= Date.now()) {
                      // Past the card's own expire_at: gone on the server, so never shown offline.
                      await (await caches.open('sarthi-cards')).delete(request.url)
                      return null
                    }
                    const headers = new Headers(cachedResponse.headers)
                    headers.set('x-from-cache', '1')
                    return new Response(body, {
                      status: cachedResponse.status,
                      statusText: cachedResponse.statusText,
                      headers,
                    })
                  },
                },
                // card-cache-plugin:end
              ],
            },
          },
        ],
      },
    }),
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { proxy: { '/api': 'http://127.0.0.1:8080' } },
  build: {
    target: 'es2022',
    sourcemap: false,
    // offline.html is a second entry: a static /offline page that works without JavaScript.
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        offline: fileURLToPath(new URL('./offline.html', import.meta.url)),
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    // Typing-heavy flow tests (Witness, Check) can exceed 5 s on a loaded machine.
    testTimeout: 15000,
    css: false,
  },
})

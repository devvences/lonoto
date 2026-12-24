import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  // GitHub Pages project sites live under /<repo>/. The Pages workflow sets
  // VITE_BASE_PATH; local dev and the AWS deployment use the root.
  const env = loadEnv(mode, '.', 'VITE_');
  const rawBase = (env.VITE_BASE_PATH || '/').trim();
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: null,
        includeAssets: ['favicon.svg', 'icons/apple-touch-icon.png'],
        manifest: {
          name: 'My Workspace — Notes',
          short_name: 'Workspace',
          description:
            'Offline-first notes with tags, checklists, images, code, links and lists.',
          theme_color: '#0b57d0',
          background_color: '#f8fafd',
          display: 'standalone',
          orientation: 'any',
          categories: ['productivity', 'utilities'],
          // Android's share sheet can send text and links here once the app is
          // installed. `action` is the app root so no server rewrite is needed.
          share_target: {
            action: base,
            method: 'GET',
            params: {
              title: 'title',
              text: 'text',
              url: 'url',
            },
          },
          icons: [
            {
              src: `${base}icons/pwa-192x192.png`,
              sizes: '192x192',
              type: 'image/png',
            },
            {
              src: `${base}icons/pwa-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
            },
            {
              src: `${base}icons/maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          globPatterns: [
            '**/*.{js,css,html,svg,png,ico,webmanifest,woff2}',
            // Bundle the on-device image recognition model so automatic tags
            // work offline too. The weight shards are 4 MB each and have no
            // file extension, hence the explicit models pattern.
            'models/**/*',
          ],
          maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
          cleanupOutdatedCaches: true,
          // Keep the Google Fonts requests working offline once loaded.
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'StaleWhileRevalidate',
              options: { cacheName: 'google-fonts-stylesheets' },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-webfonts',
                expiration: {
                  maxEntries: 20,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
          clientsClaim: true,
          skipWaiting: false,
          // Reminder notifications are posted by the page (or by this worker on
          // mobile); this script adds the `notificationclick` handler that
          // opens the board at the note.
          importScripts: ['notifications-sw.js'],
        },
      }),
    ],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 1200,
    },
    server: {
      port: 5173,
      host: true,
      proxy: {
        '/api': {
          target: 'http://localhost:8787',
          changeOrigin: true,
        },
      },
    },
  };
});

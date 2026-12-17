import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icons/*.png'],
      manifest: {
        name: 'SnapCat — In-Browser Image & PDF Studio',
        short_name: 'SnapCat',
        description: '100% client-side image editing, background removal, Ultra HDR, and PDF tools running locally on your device.',
        theme_color: '#0f172a',
        background_color: '#0f172a',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        icons: [
          {
            src: '/icons/icon-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/icon-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: '/icons/icon-maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
     workbox: {
  globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm,woff2}'],
  maximumFileSizeToCacheInBytes: 35 * 1024 * 1024,
  navigateFallback: '/index.html',
  runtimeCaching: [
    {
      // Cache CDN stylesheets, icons, and fonts (Bootstrap Icons, Google Fonts)
      urlPattern: /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\/.*/i,
      handler: 'CacheFirst',
      options: {
        cacheName: 'cdn-assets-cache',
        expiration: {
          maxEntries: 60,
          maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
        },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
    {
      // Cache on-demand AI & OCR models (Tesseract, @imgly, ONNX/WASM weights) after first run
      urlPattern: /\.(wasm|onnx|traineddata|traineddata\.gz|bin)$/i,
      handler: 'CacheFirst',
      options: {
        cacheName: 'ai-models-cache',
        expiration: {
          maxEntries: 30,
          maxAgeSeconds: 60 * 60 * 24 * 60, // 60 days
        },
        cacheableResponse: { statuses: [0, 200] },
      },
    },
  ],
},
    }),
  ],
});
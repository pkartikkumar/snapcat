import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
  registerType: 'prompt',
  includeAssets: ['favicon.ico', 'icons/*.png', 'sw-share-target.js'],
  manifest: {
    id: '/',
    name: 'SnapCat — In-Browser Image & PDF Studio',
        short_name: 'SnapCat',
        description:
          '100% client-side image editing, background removal, Ultra HDR, and PDF tools running locally on your device.',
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

        // Android Share Sheet (Gallery, WhatsApp, Files → Share → SnapCat)
        share_target: {
          action: '/share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            url: 'url',
            files: [
              {
                name: 'media',
                accept: [
                  'image/*',
                  '.jpg',
                  '.jpeg',
                  '.png',
                  '.webp',
                  '.avif',
                  '.gif',
                  '.svg',
                  '.heic',
                  '.heif',
                  'application/pdf',
                  '.pdf',
                ],
              },
            ],
          },
        },

        // Desktop "Open With" (File Explorer / Finder → Open With → SnapCat)
        // Note: Chromium requires explicit MIME types (no image/* wildcard) in file_handlers
        file_handlers: [
          {
            action: '/?open-file=image',
            accept: {
              'image/jpeg': ['.jpg', '.jpeg'],
              'image/png': ['.png'],
              'image/webp': ['.webp'],
              'image/avif': ['.avif'],
              'image/gif': ['.gif'],
              'image/svg+xml': ['.svg'],
              'image/heic': ['.heic', '.heif'],
            },
          },
          {
            action: '/?open-file=pdf',
            accept: {
              'application/pdf': ['.pdf'],
            },
          },
        ],
      },
      workbox: {
        importScripts: ['/sw-share-target.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,wasm,woff2}'],
        globIgnores: ['**/sw-share-target.js', '**/embedpdf*.wasm'],
        maximumFileSizeToCacheInBytes: 35 * 1024 * 1024,
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            urlPattern:
              /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'cdn-assets-cache',
              expiration: {
                maxEntries: 60,
                maxAgeSeconds: 60 * 60 * 24 * 30,
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            urlPattern: /\.(wasm|onnx|traineddata|traineddata\.gz|bin)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'ai-models-cache',
              expiration: {
                maxEntries: 30,
                maxAgeSeconds: 60 * 60 * 24 * 60,
              },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
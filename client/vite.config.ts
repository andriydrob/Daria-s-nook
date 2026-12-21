/// <reference types="vitest/config" />
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Zod schemas and API types shared with the server live in server/src/shared
  resolve: { alias: { '@shared': fileURLToPath(new URL('../server/src/shared', import.meta.url)) } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // Own service worker (src/sw.ts) instead of a generated one: we need custom caching later,
      // and generateSW also breaks on the apostrophe in this folder's path.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: "Daria's Nook",
        short_name: "Daria's Nook", // shown under the home screen icon; 12 characters still fit on iOS
        description: 'Затишний куточок для читачів',
        lang: 'uk',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#fbf5ec',
        background_color: '#fbf5ec',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Fonts: only the Latin + Cyrillic subsets the UI actually needs
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,ico}', '**/*-{latin,cyrillic}-*.woff2'] },
    }),
  ],
  // Allows opening the app through a temporary https tunnel (cloudflared) to test PWA install on a phone
  preview: { allowedHosts: ['.trycloudflare.com'], proxy: { '/api': 'http://localhost:5080' } },
  server: {
    allowedHosts: ['.trycloudflare.com'],
    // In dev the API is reached through the same origin, so the refresh-token cookie just works
    proxy: { '/api': 'http://localhost:5080' },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})

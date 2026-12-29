import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the app from https://<owner>.github.io/sinavigator/
const BASE = '/sinavigator/';

export default defineConfig({
  base: BASE,
  worker: { format: 'es' },
  define: {
    __BUILD_ID__: JSON.stringify((process.env.GITHUB_SHA ?? 'local').slice(0, 7)),
  },
  plugins: [
    VitePWA({
      // 'prompt' so that an update never reloads the page during a recording.
      registerType: 'prompt',
      workbox: {
        // The new version is active at once; src/main.ts decides when the page may reload.
        skipWaiting: true,
        clientsClaim: true,
        globPatterns: ['**/*.{js,mjs,css,html,png,svg,geojson,json}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
      manifest: {
        name: 'Sínavigátor',
        short_name: 'Sínavigátor',
        description: 'Ski map and tracker for the Schladming 4-Berge area',
        lang: 'en',
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#0b2a4a',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
    }),
  ],
});

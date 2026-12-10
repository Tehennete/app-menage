import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// Chemins relatifs : l'app fonctionne quel que soit le dossier où elle est hébergée.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null, // enregistrement fait à la main dans src/main.tsx
      includeAssets: ['favicon.svg', 'apple-touch-icon.png', 'push-sw.js', 'notif-badge.png'],
      manifest: {
        name: 'Ménage',
        short_name: 'Ménage',
        description: 'Tâches ménagères à deux : répartition, état des pièces et médailles.',
        lang: 'fr',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1E1B2E',
        theme_color: '#1E1B2E',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        // Gestion des rappels (notifications) dans le même service worker
        importScripts: ['push-sw.js'],
      },
    }),
  ],
  test: {
    environment: 'node',
  },
});

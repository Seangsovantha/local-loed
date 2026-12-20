import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
  const base = mode === 'pages' ? '/local-loed/' : '/';

  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'pwa-192.png', 'pwa-512.png'],
        manifest: {
          name: 'OLED LOCAL',
          short_name: 'OLED LOCAL',
          description: 'Local-first OLED graphics and animation studio',
          theme_color: '#090b10',
          background_color: '#090b10',
          display: 'standalone',
          start_url: base,
          scope: base,
          icons: [
            { src: `${base}pwa-192.png`, sizes: '192x192', type: 'image/png' },
            { src: `${base}pwa-512.png`, sizes: '512x512', type: 'image/png' }
          ]
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: 'index.html',
          navigateFallbackDenylist: [/\/downloads\//]
        }
      })
    ],
    server: { host: '127.0.0.1' }
  };
});

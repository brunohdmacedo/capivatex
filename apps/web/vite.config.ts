import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const MB = 1024 * 1024;

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // A atualização espera o usuário confirmar: recarregar no meio da edição perderia o foco.
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'CapivaTeX',
        short_name: 'CapivaTeX',
        description: 'Editor LaTeX online e offline',
        lang: 'pt-BR',
        theme_color: '#16a36a',
        background_color: '#0b1210',
        display: 'standalone',
        start_url: '.',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Interface completa no precache; o motor LaTeX (centenas de MB) fica de fora.
        globPatterns: ['**/*.{js,mjs,css,html,svg,png,ico,woff2}'],
        globIgnores: ['busytex/**'],
        maximumFileSizeToCacheInBytes: 8 * MB,
        // Na 1ª visita o SW assume a página já aberta: sem isso, o motor baixado nessa sessão
        // não passaria pelo cache e faltaria offline. Atualizações seguem esperando o usuário.
        clientsClaim: true,
        navigateFallback: 'index.html',
        navigateFallbackDenylist: [/^\/busytex\//],
        runtimeCaching: [
          {
            // Índice pequeno: sempre o mais novo quando há rede.
            urlPattern: ({ url }) => url.pathname.endsWith('/busytex/capivatex-index.json'),
            handler: 'NetworkFirst',
            options: { cacheName: 'capivatex-busytex-index', networkTimeoutSeconds: 3 },
          },
          {
            // Motor e pacotes complementares: baixados na 1ª compilação e guardados.
            // Os .data (conjuntos do TeX Live) o próprio Emscripten guarda no IndexedDB.
            urlPattern: ({ url }) =>
              url.pathname.includes('/busytex/') && !url.pathname.endsWith('.data'),
            handler: 'CacheFirst',
            // As URLs trazem a versão do motor (busytex/<versão>/...); versões antigas saem do
            // cache pelo limite de entradas (~30 por versão).
            options: {
              cacheName: 'capivatex-busytex',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 80 },
            },
          },
        ],
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { port: 3000 },
  preview: { port: 3000 },
});

import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * In sviluppo le richieste /api/* le serve la stessa app Hono della function
 * di Netlify, caricata da Vite: niente secondo processo, e le modifiche al
 * server valgono alla richiesta successiva. Usa DATABASE_URL del file .env.
 */
function apiLocale(): Plugin {
  return {
    name: 'api-locale',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const { creaApp } = await server.ssrLoadModule('/server/app.ts');
          const { creaDb } = await server.ssrLoadModule('/server/db.ts');
          const { getRequestListener } = await import('@hono/node-server');
          const app = creaApp({ db: env.DATABASE_URL ? creaDb(env.DATABASE_URL) : null });
          await getRequestListener(app.fetch, { overrideGlobalObjects: false })(req, res);
        } catch (errore) {
          next(errore);
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [
    apiLocale(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
        name: 'Magic Fantaleague',
        short_name: 'Magic Fantaleague',
        lang: 'it',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#0b1120',
        theme_color: '#0b1120',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        // Il service worker mette in cache solo la shell dell'app. I dati li
        // conserva l'app (IndexedDB) e li riscarica solo quando cambia la
        // versione: docs/progettazione-v2.md §3.5.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});

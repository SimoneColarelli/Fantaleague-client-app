import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * In sviluppo le richieste /api/* le serve la stessa app Hono della function
 * di Netlify, caricata da Vite: niente secondo processo, e le modifiche al
 * server valgono alla richiesta successiva. Usa DATABASE_URL, ADMIN_PASSWORD
 * e ADMIN_SESSION_SECRET del file .env. In locale non c'è la CDN: nessuna
 * cache da svuotare.
 *
 * Con `npm run dev:prova` (modalità "prova") le API usano invece un Postgres
 * in memoria con i dati reali della lega e la password admin di prova qui
 * sotto: si può provare tutto senza toccare il database. Ogni riavvio riparte
 * dai dati iniziali.
 */
export const PASSWORD_ADMIN_PROVA = 'prova-admin-locale';
/**
 * Senza sostituire gli oggetti globali, node-server passa all'app una sua
 * richiesta "leggera" che il `Request` globale non sa copiare: `bodyLimit`
 * la copia quando il corpo non ha lunghezza, come nel DELETE dell'uscita
 * dall'admin, e la richiesta finiva con un 500. In produzione la function
 * riceve già una richiesta standard.
 */
async function richiestaStandard(richiesta: Request): Promise<Request> {
  const conCorpo = richiesta.method !== 'GET' && richiesta.method !== 'HEAD';
  const corpo = conCorpo ? await richiesta.arrayBuffer() : null;
  return new Request(richiesta.url, {
    method: richiesta.method,
    headers: [...richiesta.headers],
    body: corpo?.byteLength ? corpo : null,
    signal: richiesta.signal,
  });
}

function apiLocale(): Plugin {
  return {
    name: 'api-locale',
    apply: 'serve',
    configureServer(server) {
      const env = loadEnv(server.config.mode, process.cwd(), '');
      const prova = server.config.mode === 'prova';
      let limite: unknown;
      let dbProva: Promise<unknown> | undefined;
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next();
        try {
          const { creaApp } = await server.ssrLoadModule('/server/app.ts');
          const { creaDb, transazioneNeon } = await server.ssrLoadModule('/server/db.ts');
          const { configAdmin, LimiteTentativi } = await server.ssrLoadModule('/server/admin/sessione.ts');
          const { getRequestListener } = await import('@hono/node-server');
          limite ??= new LimiteTentativi();
          let app;
          if (prova) {
            const { dbConDatiReali } = await server.ssrLoadModule('/server/test/dbDiProva.ts');
            dbProva ??= dbConDatiReali();
            app = creaApp({
              db: await dbProva,
              admin: { config: configAdmin(PASSWORD_ADMIN_PROVA, 'segreto-di-prova-'.repeat(3)), limite },
            });
          } else {
            const url = env.DATABASE_URL;
            app = creaApp({
              db: url ? creaDb(url) : null,
              admin: {
                config: configAdmin(env.ADMIN_PASSWORD, env.ADMIN_SESSION_SECRET),
                transazione: url ? transazioneNeon(url) : undefined,
                limite,
              },
            });
          }
          await getRequestListener((richiesta: Request) => richiestaStandard(richiesta).then(app.fetch), {
            overrideGlobalObjects: false,
          })(req, res);
        } catch (errore) {
          next(errore);
        }
      });
    },
  };
}

const inAdmin = (id: string) => id.replaceAll('\\', '/').includes('/src/admin/');
/** Un pezzo del bundle dell'area admin: caricato da una sua pagina, o fatto solo di suoi moduli. */
const pezzoAdmin = (chunk: { facadeModuleId: string | null; moduleIds: readonly string[] }) =>
  chunk.facadeModuleId ? inAdmin(chunk.facadeModuleId) : chunk.moduleIds.length > 0 && chunk.moduleIds.every(inAdmin);

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        // I file dell'area admin hanno il prefisso "admin-": il service worker
        // non li scarica in anticipo per chi visita solo il sito pubblico.
        chunkFileNames: (chunk) => (pezzoAdmin(chunk) ? 'assets/admin-[name]-[hash].js' : 'assets/[name]-[hash].js'),
      },
    },
  },
  plugins: [
    apiLocale(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        id: '/',
        name: 'Magic League',
        short_name: 'Magic League',
        lang: 'it',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#0f1d2e',
        theme_color: '#0f1d2e',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Il service worker mette in cache solo la shell dell'app. I dati li
        // conserva l'app (IndexedDB) e li riscarica solo quando cambia la
        // versione: docs/progettazione-v2.md §3.5.
        globPatterns: ['**/*.{js,css,html,woff2,png,svg}'],
        // L'area admin funziona solo online e la apre solo il presidente.
        // Gli originali del marchio (1,4 MB l'uno) servono solo a `npm run
        // marchio`; il marchio completo compare solo nell'accesso admin.
        globIgnores: ['**/assets/admin-*', '**/icons/magic-league-*', '**/icons/completo.png'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
});

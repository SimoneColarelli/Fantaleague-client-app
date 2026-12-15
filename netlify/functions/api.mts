import { purgeCache } from '@netlify/cache';
import type { Config } from '@netlify/functions';
import { configAdmin, LimiteTentativi } from '../../server/admin/sessione';
import { creaApp } from '../../server/app';
import { creaDb, transazioneNeon } from '../../server/db';

const url = Netlify.env.get('DATABASE_URL');
const app = creaApp({
  db: url ? creaDb(url) : null,
  admin: {
    config: configAdmin(Netlify.env.get('ADMIN_PASSWORD'), Netlify.env.get('ADMIN_SESSION_SECRET')),
    transazione: url ? transazioneNeon(url) : undefined,
    // Svuota le risposte con questi tag su tutti i deploy del sito.
    svuotaCache: (tag) => purgeCache({ tags: tag }),
    limite: new LimiteTentativi(),
  },
});

export default (richiesta: Request) => app.fetch(richiesta);

export const config: Config = {
  path: '/api/*',
};

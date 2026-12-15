import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { creaRotteAdmin, type DipendenzeAdmin } from './admin/rotte';
import { intestazioniCachePubblica, NESSUNA_CACHE } from './cache';
import type { Db } from './db';
import {
  isStagioneValida,
  leggiDati,
  leggiOperazione,
  leggiOperazioni,
  leggiRegolamento,
  leggiStorico,
  leggiVersione,
} from './letture';
import { ErroreScrittura } from './scritture';

const DATABASE_NON_CONFIGURATO = { errore: 'Database non configurato.' };

export interface Dipendenze {
  /** `null` se DATABASE_URL non è impostata. */
  db: Db | null;
  /** Accesso e scritture dell'admin; senza, le API admin rispondono 503. */
  admin?: Omit<DipendenzeAdmin, 'db'>;
}

/** Router di tutte le API sotto /api (docs/progettazione-v2.md §7). */
export function creaApp({ db, admin }: Dipendenze) {
  const app = new Hono().basePath('/api');

  // Solo le risposte pubbliche riuscite vanno in cache: tutto il resto no.
  app.use('*', async (c, next) => {
    await next();
    if (!c.res.headers.has('Netlify-CDN-Cache-Control')) c.res.headers.set('Cache-Control', NESSUNA_CACHE);
  });

  app.get('/salute', async (c) => {
    if (!db) return c.json({ ok: false, database: 'non configurato' }, 503);
    try {
      await db.execute(sql`select 1`);
      return c.json({ ok: true, database: 'raggiungibile' });
    } catch (errore) {
      console.error('Database non raggiungibile', errore);
      return c.json({ ok: false, database: 'non raggiungibile' }, 503);
    }
  });

  app.get('/versione', async (c) => {
    if (!db) return c.json(DATABASE_NON_CONFIGURATO, 503);
    return c.json({ versione: await leggiVersione(db) }, 200, intestazioniCachePubblica('dati'));
  });

  app.get('/dati', async (c) => {
    if (!db) return c.json(DATABASE_NON_CONFIGURATO, 503);
    return c.json(await leggiDati(db), 200, intestazioniCachePubblica('dati'));
  });

  app.get('/regolamento', async (c) => {
    if (!db) return c.json(DATABASE_NON_CONFIGURATO, 503);
    return c.json(await leggiRegolamento(db), 200, intestazioniCachePubblica('regolamento'));
  });

  app.get('/giocatori/:id/storico', async (c) => {
    if (!db) return c.json(DATABASE_NON_CONFIGURATO, 503);
    const id = Number(c.req.param('id'));
    if (!Number.isSafeInteger(id) || id <= 0) return c.json({ errore: 'Giocatore non valido.' }, 400);
    const storico = await leggiStorico(db, id);
    if (!storico) return c.json({ errore: 'Giocatore non trovato.' }, 404);
    return c.json(storico, 200, intestazioniCachePubblica('dati'));
  });

  app.get('/operazioni', async (c) => {
    if (!db) return c.json(DATABASE_NON_CONFIGURATO, 503);
    const stagione = c.req.query('stagione') || undefined;
    if (stagione !== undefined && !isStagioneValida(stagione)) {
      return c.json({ errore: 'Stagione non valida: usa il formato 2026-27.' }, 400);
    }
    return c.json(await leggiOperazioni(db, stagione), 200, intestazioniCachePubblica('dati', 'stagione'));
  });

  app.get('/operazioni/:id', async (c) => {
    if (!db) return c.json(DATABASE_NON_CONFIGURATO, 503);
    const id = Number(c.req.param('id'));
    if (!Number.isSafeInteger(id) || id <= 0) return c.json({ errore: 'Operazione non valida.' }, 400);
    const operazione = await leggiOperazione(db, id);
    if (!operazione) return c.json({ errore: 'Operazione non trovata.' }, 404);
    return c.json(operazione, 200, intestazioniCachePubblica('dati'));
  });

  app.route('/admin', creaRotteAdmin({ db, config: null, ...admin }));

  app.notFound((c) => c.json({ errore: 'Risorsa non trovata.' }, 404));
  app.onError((errore, c) => {
    if (errore instanceof ErroreScrittura) {
      return c.json({ errore: errore.message, errori: errore.errori }, errore.stato);
    }
    console.error(errore);
    return c.json({ errore: 'Errore interno del server.' }, 500);
  });

  return app;
}

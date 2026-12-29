// Rotte delle API admin (docs/progettazione-v2.md §7). Tutte richiedono una
// sessione valida, tranne la gestione della sessione stessa; le modifiche
// richiedono anche l'Origin del sito. Nessuna risposta va in cache.

import { desc, isNull } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { z } from 'zod';
import * as s from '../../db/schema';
import type { TipoAggiornamento } from '../../src/domain/aggiornamenti';
import { riuscito, type Esito } from '../../src/domain/tipi';
import {
  PAROLA_RIPRISTINO,
  PERCORSI_AGGIORNAMENTO,
  type AnteprimaOperazioneApi,
  type DatiAdminApi,
  type EsitoMercatoApi,
  type EsitoOperazioneApi,
  type OperazioniAdminApi,
  type SessioneApi,
} from '../../src/shared/admin';
import { transazioneSu, type Db } from '../db';
import { costruisciOperazioni, leggiDati } from '../letture';
import { anteprimaAggiornamento, preparaAggiornamento, registraAggiornamento } from '../operazioni/aggiornamento';
import { annullaOperazione, ultimaOperazione, verificaAnnullamento } from '../operazioni/annullamento';
import {
  anteprimaOperazione,
  contestoAnteprima,
  type ContestoOperazione,
  type PianoOperazione,
} from '../operazioni/comuni';
import {
  preparaFinePrestito,
  preparaProlungamento,
  registraFinePrestito,
  registraProlungamento,
} from '../operazioni/prolungamento';
import { preparaScambioDefinitivo, registraScambioDefinitivo } from '../operazioni/scambioDefinitivo';
import { preparaScambioPrestiti, registraScambioPrestiti } from '../operazioni/scambioPrestiti';
import { preparaSvincolo, registraSvincolo } from '../operazioni/svincolo';
import { eseguiScrittura, ErroreScrittura, oggiDa, svuotaConRiprova, type DipendenzeScrittura } from '../scritture';
import { creaBackup, elencaBackupSalvati, leggiBackupSalvato, nomeFileBackup, ripristinaBackup } from './backup';
import {
  caricaRegolamento,
  salvaFantasquadra,
  salvaFasce,
  salvaParametri,
  verificaParolaConferma,
} from './impostazioni';
import { anteprimaMovimentoFm, cambiaStatoMercato, registraMovimentoFm } from './mercato';
import { salvaModificheRose } from './rose';
import {
  schemaAggiornamento,
  schemaAnnullamento,
  schemaFantasquadra,
  schemaFasce,
  schemaLogin,
  schemaMercato,
  schemaModificheRose,
  schemaMovimentoFm,
  schemaParametri,
  schemaRegolamento,
  schemaRipristino,
  schemaScambioDefinitivo,
  schemaScambioPrestiti,
  schemaSoloData,
  schemaSvincolo,
} from './schemi';
import {
  cookieSessione,
  cookieUscita,
  indirizzoClient,
  LimiteTentativi,
  passwordCorretta,
  sessioneValida,
  stessaOrigine,
  type ConfigAdmin,
} from './sessione';

export interface DipendenzeAdmin extends Partial<DipendenzeScrittura> {
  db: Db | null;
  /** `null` se ADMIN_PASSWORD o ADMIN_SESSION_SECRET mancano o sono troppo corti. */
  config: ConfigAdmin | null;
  limite?: LimiteTentativi;
}

async function leggiCorpo<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  let corpo: unknown;
  try {
    corpo = await c.req.json();
  } catch {
    throw new ErroreScrittura(400, 'Richiesta non valida: il corpo non è JSON.');
  }
  const letto = schema.safeParse(corpo);
  if (!letto.success) {
    throw new ErroreScrittura(
      400,
      'Richiesta non valida.',
      letto.error.issues.slice(0, 10).map((i) => `${i.path.join('.') || 'richiesta'}: ${i.message}`),
    );
  }
  return letto.data;
}

function idDaParametro(c: Context, nome = 'id'): number {
  const id = Number(c.req.param(nome));
  if (!Number.isSafeInteger(id) || id <= 0) throw new ErroreScrittura(400, 'Identificativo non valido.');
  return id;
}

export function creaRotteAdmin(dip: DipendenzeAdmin) {
  const app = new Hono();
  const limite = dip.limite ?? new LimiteTentativi();
  const { config, db } = dip;

  app.use(
    '*',
    bodyLimit({
      maxSize: 5 * 1024 * 1024,
      onError: (c) => c.json({ errore: 'Richiesta troppo grande (massimo 5 MB).' }, 413),
    }),
  );

  // ——— Sessione ———

  app.get('/sessione', (c) => {
    const autenticato = !!config && sessioneValida(config, c.req.header('cookie'));
    return c.json<SessioneApi>({ autenticato });
  });

  app.post('/sessione', async (c) => {
    if (!config)
      return c.json(
        {
          errore: 'Accesso admin non configurato: mancano la password o il segreto.',
        },
        503,
      );
    if (!stessaOrigine(c.req.raw)) return c.json({ errore: 'Richiesta non consentita.' }, 403);
    const chiave = indirizzoClient(c.req.raw);
    if (limite.bloccato(chiave)) {
      return c.json({ errore: 'Troppi tentativi sbagliati: riprova tra un quarto d’ora.' }, 429);
    }
    const { password } = await leggiCorpo(c, schemaLogin);
    if (!passwordCorretta(config, password)) {
      limite.registraErrore(chiave);
      return c.json({ errore: 'Password sbagliata.' }, 401);
    }
    limite.azzera(chiave);
    c.header('Set-Cookie', cookieSessione(config));
    return c.json<SessioneApi>({ autenticato: true });
  });

  app.delete('/sessione', (c) => {
    if (!stessaOrigine(c.req.raw)) return c.json({ errore: 'Richiesta non consentita.' }, 403);
    c.header('Set-Cookie', cookieUscita());
    return c.json<SessioneApi>({ autenticato: false });
  });

  // ——— Da qui in poi serve la sessione ———

  app.use('*', async (c, next) => {
    if (!config) return c.json({ errore: 'Accesso admin non configurato.' }, 503);
    if (!sessioneValida(config, c.req.header('cookie'))) {
      return c.json({ errore: 'Sessione scaduta: accedi di nuovo.' }, 401);
    }
    if (c.req.method !== 'GET' && !stessaOrigine(c.req.raw)) {
      return c.json({ errore: 'Richiesta non consentita.' }, 403);
    }
    if (!db) return c.json({ errore: 'Database non configurato.' }, 503);
    await next();
  });

  const scrittura = (): DipendenzeScrittura => ({
    transazione: dip.transazione ?? transazioneSu(db!),
    svuotaCache: dip.svuotaCache,
    adesso: dip.adesso,
    attendi: dip.attendi,
  });

  app.get('/dati', async (c) => {
    const [dati, nomi] = await Promise.all([
      leggiDati(db!),
      db!.select({ id: s.fantasquadre.id, nomeLeghe: s.fantasquadre.nomeLeghe }).from(s.fantasquadre),
    ]);
    return c.json<DatiAdminApi>({
      ...dati,
      nomiLeghe: Object.fromEntries(nomi.map((n) => [n.id, n.nomeLeghe])),
    });
  });

  app.post('/cache', async (c) => {
    const cacheSvuotata = await svuotaConRiprova(scrittura());
    if (!cacheSvuotata)
      return c.json(
        {
          errore: 'Netlify non ha svuotato la cache: riprova tra qualche secondo.',
        },
        502,
      );
    return c.json({ cacheSvuotata });
  });

  app.post('/rose', async (c) => {
    const { versione, modifiche } = await leggiCorpo(c, schemaModificheRose);
    const { valore, esito } = await eseguiScrittura(scrittura(), versione, (ctx) => salvaModificheRose(ctx, modifiche));
    return c.json({ ...esito, ...valore });
  });

  app.post('/mercato', async (c) => {
    const { versione, aperto, conferma } = await leggiCorpo(c, schemaMercato);
    const { valore, esito } = await eseguiScrittura(scrittura(), versione, (ctx) =>
      cambiaStatoMercato(ctx, aperto, conferma),
    );
    return c.json<EsitoMercatoApi>({ ...esito, prolungamentiChiusi: valore });
  });

  app.post('/operazioni/movimento-fm', async (c) => {
    const richiesta = await leggiCorpo(c, schemaMovimentoFm);
    if (c.req.query('anteprima') === '1') {
      return c.json(await anteprimaMovimentoFm(db!, richiesta, oggiDa(dip.adesso)));
    }
    const { valore, esito } = await eseguiScrittura(scrittura(), richiesta.versione, (ctx) =>
      registraMovimentoFm(ctx, richiesta),
    );
    return c.json({ ...esito, operazioneId: valore });
  });

  // ——— Operazioni (§5.5–§5.8, §5.14) ———
  // Con `?anteprima=1` verificano e calcolano senza scrivere; senza, ripetono
  // la verifica nella transazione e registrano.

  async function operazione<R, P extends PianoOperazione>(
    c: Context,
    versione: number,
    richiesta: R,
    prepara: (ctx: ContestoOperazione, r: R) => Promise<Esito<P>>,
    registra: (ctx: ContestoOperazione, r: R) => Promise<Esito<number>>,
    messaggio: string,
    anteprima: (piano: P) => AnteprimaOperazioneApi = anteprimaOperazione,
  ) {
    if (c.req.query('anteprima') === '1') {
      const esito = await prepara(await contestoAnteprima(db!, oggiDa(dip.adesso)), richiesta);
      if (!esito.ok) throw new ErroreScrittura(422, messaggio, esito.errori);
      return c.json<AnteprimaOperazioneApi>(anteprima(esito.valore));
    }
    const { valore, esito } = await eseguiScrittura(scrittura(), versione, async (ctx) => {
      const registrata = await registra(ctx, richiesta);
      if (!registrata.ok) throw new ErroreScrittura(422, messaggio, registrata.errori);
      ctx.avvisi.push(...registrata.avvisi);
      return registrata.valore;
    });
    return c.json<EsitoOperazioneApi>({ ...esito, operazioneId: valore });
  }

  app.post('/operazioni/scambio-definitivo', async (c) => {
    const richiesta = await leggiCorpo(c, schemaScambioDefinitivo);
    return operazione(
      c,
      richiesta.versione,
      richiesta,
      preparaScambioDefinitivo,
      async (ctx, r) => {
        const esito = await registraScambioDefinitivo(ctx, r);
        return esito.ok ? riuscito(esito.valore.operazioneId, esito.avvisi) : esito;
      },
      'Lo scambio non si può registrare.',
    );
  });

  app.post('/operazioni/scambio-prestiti', async (c) => {
    const richiesta = await leggiCorpo(c, schemaScambioPrestiti);
    return operazione(
      c,
      richiesta.versione,
      richiesta,
      preparaScambioPrestiti,
      registraScambioPrestiti,
      'Lo scambio di prestiti non si può registrare.',
    );
  });

  app.post('/operazioni/svincolo', async (c) => {
    const richiesta = await leggiCorpo(c, schemaSvincolo);
    return operazione(
      c,
      richiesta.versione,
      richiesta,
      preparaSvincolo,
      registraSvincolo,
      'Lo svincolo non si può registrare.',
    );
  });

  app.post('/contratti/:id/prolunga', async (c) => {
    const contrattoId = idDaParametro(c);
    const { versione, data } = await leggiCorpo(c, schemaSoloData);
    return operazione(
      c,
      versione,
      { contrattoId, data },
      preparaProlungamento,
      registraProlungamento,
      'Il contratto non si può prolungare.',
    );
  });

  app.post('/prestiti/:id/termina', async (c) => {
    const prestitoId = idDaParametro(c);
    const { versione, data } = await leggiCorpo(c, schemaSoloData);
    return operazione(
      c,
      versione,
      { prestitoId, data },
      preparaFinePrestito,
      registraFinePrestito,
      'Il prestito non si può terminare.',
    );
  });

  app.get('/operazioni', async (c) => {
    const [recenti, ultima] = await Promise.all([
      db!.select().from(s.operazioni).where(isNull(s.operazioni.annullataIl)).orderBy(desc(s.operazioni.id)).limit(30),
      ultimaOperazione(db!),
    ]);
    return c.json<OperazioniAdminApi>({
      operazioni: await costruisciOperazioni(db!, recenti, false),
      annullabile: ultima
        ? { operazioneId: ultima.id, errori: await verificaAnnullamento(db!, ultima, oggiDa(dip.adesso)) }
        : null,
    });
  });

  // ——— Aggiornamenti dal file 1 (§5.4) ———

  for (const [tipo, percorso] of Object.entries(PERCORSI_AGGIORNAMENTO) as [TipoAggiornamento, string][]) {
    app.post(`/import/${percorso}`, async (c) => {
      const richiesta = await leggiCorpo(c, schemaAggiornamento);
      return operazione(
        c,
        richiesta.versione,
        richiesta,
        (ctx, r) => preparaAggiornamento(tipo, ctx, r),
        (ctx, r) => registraAggiornamento(tipo, ctx, r),
        "L'aggiornamento non si può registrare.",
        anteprimaAggiornamento,
      );
    });
  }

  app.post('/operazioni/ultima/annulla', async (c) => {
    const { versione, operazioneId } = await leggiCorpo(c, schemaAnnullamento);
    const { esito } = await eseguiScrittura(scrittura(), versione, (ctx) => annullaOperazione(ctx, operazioneId));
    return c.json<EsitoOperazioneApi>({ ...esito, operazioneId });
  });

  // ——— Impostazioni ———

  app.put('/parametri', async (c) => {
    const { versione, conferma, parametri } = await leggiCorpo(c, schemaParametri);
    const { esito } = await eseguiScrittura(scrittura(), versione, (ctx) => salvaParametri(ctx, parametri, conferma));
    return c.json(esito);
  });

  app.put('/fasce', async (c) => {
    const { versione, conferma, fasce } = await leggiCorpo(c, schemaFasce);
    const { esito } = await eseguiScrittura(scrittura(), versione, (ctx) => salvaFasce(ctx, fasce, conferma));
    return c.json(esito);
  });

  app.put('/fantasquadre/:id', async (c) => {
    const id = idDaParametro(c);
    const { versione, ...dati } = await leggiCorpo(c, schemaFantasquadra);
    const { esito } = await eseguiScrittura(scrittura(), versione, (ctx) => salvaFantasquadra(ctx, id, dati));
    return c.json(esito);
  });

  app.post('/regolamento', async (c) => {
    const { versione, markdown } = await leggiCorpo(c, schemaRegolamento);
    const { esito } = await eseguiScrittura(scrittura(), versione, (ctx) => caricaRegolamento(ctx, markdown));
    return c.json(esito);
  });

  // ——— Backup ———

  const scaricaJson = (c: Context, contenuto: unknown, nomeFile: string) =>
    c.body(JSON.stringify(contenuto), 200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${nomeFile}"`,
    });

  app.get('/backup', async (c) => scaricaJson(c, await creaBackup(db!), nomeFileBackup()));

  app.get('/backup/salvati', async (c) => c.json(await elencaBackupSalvati(db!)));

  app.get('/backup/salvati/:id', async (c) => {
    const id = idDaParametro(c);
    const dati = await leggiBackupSalvato(db!, id);
    if (!dati) return c.json({ errore: 'Backup non trovato.' }, 404);
    return scaricaJson(c, dati, `magic-fantaleague-backup-automatico-${id}.json`);
  });

  app.post('/ripristino', async (c) => {
    const { versione, conferma, backup } = await leggiCorpo(c, schemaRipristino);
    verificaParolaConferma(conferma, PAROLA_RIPRISTINO);
    const { esito } = await eseguiScrittura(scrittura(), versione, (ctx) => ripristinaBackup(ctx, backup));
    return c.json(esito);
  });

  return app;
}

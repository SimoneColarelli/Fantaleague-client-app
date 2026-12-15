import { and, desc, eq, isNull } from 'drizzle-orm';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as s from '../db/schema';
import type { DatiAdminApi, EsitoScritturaApi } from '../src/shared/admin';
import type { RegolamentoApi } from '../src/shared/api';
import { configAdmin, cookieSessione, LimiteTentativi, sessioneValida } from './admin/sessione';
import { creaApp } from './app';
import type { Db } from './db';
import { VERSIONE_CAMBIATA } from './scritture';
import { dbConDatiReali } from './test/dbDiProva';

const PASSWORD = 'password-di-prova-lunga';
const CONFIG = configAdmin(PASSWORD, 's'.repeat(40))!;
const ORIGINE = 'http://localhost';
/** 15/12/2026 alle 11 in Italia. */
const ADESSO = new Date('2026-12-15T10:00:00Z');

type App = ReturnType<typeof creaApp>;

const dbMigrato = () => dbConDatiReali();

function creaAppProva(db: Db | null, extra: { svuotaCache?: (tag: string[]) => Promise<void> } = {}) {
  return creaApp({
    db,
    admin: {
      config: CONFIG,
      adesso: () => ADESSO,
      attendi: async () => {},
      limite: new LimiteTentativi(),
      ...extra,
    },
  });
}

interface OpzioniChiamata {
  corpo?: unknown;
  cookie?: string;
  origine?: string | null;
}

function chiama(app: App, metodo: string, percorso: string, opzioni: OpzioniChiamata = {}) {
  const headers = new Headers();
  if (opzioni.corpo !== undefined) headers.set('Content-Type', 'application/json');
  if (opzioni.cookie) headers.set('Cookie', opzioni.cookie);
  const origine = opzioni.origine === undefined ? ORIGINE : opzioni.origine;
  if (origine) headers.set('Origin', origine);
  return app.fetch(
    new Request(`http://localhost${percorso}`, {
      method: metodo,
      headers,
      body: opzioni.corpo === undefined ? undefined : JSON.stringify(opzioni.corpo),
    }),
  );
}

/** Cookie valido adesso (la sessione la controlla l'orologio vero). */
const sessione = () => cookieSessione(CONFIG).split(';')[0]!;

async function dati(app: App): Promise<DatiAdminApi> {
  const risposta = await chiama(app, 'GET', '/api/admin/dati', {
    cookie: sessione(),
  });
  expect(risposta.status).toBe(200);
  return risposta.json();
}

async function scrivi(app: App, metodo: string, percorso: string, corpo: Record<string, unknown>) {
  const { versione } = await dati(app);
  return chiama(app, metodo, percorso, {
    cookie: sessione(),
    corpo: { versione, ...corpo },
  });
}

async function esito(risposta: Response, stato = 200) {
  const corpo = await risposta.json();
  expect(risposta.status, JSON.stringify(corpo)).toBe(stato);
  return corpo;
}

describe('admin: accesso', () => {
  const app = creaAppProva(null);

  it('senza cookie la sessione non è attiva e la risposta non va in cache', async () => {
    const risposta = await chiama(app, 'GET', '/api/admin/sessione');
    expect(await risposta.json()).toEqual({ autenticato: false });
    expect(risposta.headers.get('Cache-Control')).toBe('no-store');
  });

  it('con la password giusta imposta un cookie sicuro di 8 ore', async () => {
    const sbagliata = await chiama(app, 'POST', '/api/admin/sessione', {
      corpo: { password: 'no' },
    });
    expect(sbagliata.status).toBe(401);

    const risposta = await chiama(app, 'POST', '/api/admin/sessione', {
      corpo: { password: PASSWORD },
    });
    expect(risposta.status).toBe(200);
    const setCookie = risposta.headers.get('Set-Cookie')!;
    expect(setCookie).toMatch(/^__Host-fantaleague-admin=\d+\.[a-f0-9]{64}; /);
    for (const parte of ['Path=/', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Max-Age=28800']) {
      expect(setCookie).toContain(parte);
    }
    const verifica = await chiama(app, 'GET', '/api/admin/sessione', {
      cookie: setCookie.split(';')[0],
    });
    expect(await verifica.json()).toEqual({ autenticato: true });
  });

  it("il login e l'uscita richiedono l'Origin del sito", async () => {
    for (const origine of [null, 'https://altro.example']) {
      const login = await chiama(app, 'POST', '/api/admin/sessione', {
        corpo: { password: PASSWORD },
        origine,
      });
      expect(login.status).toBe(403);
    }
    const uscita = await chiama(app, 'DELETE', '/api/admin/sessione', {
      origine: null,
    });
    expect(uscita.status).toBe(403);
  });

  it("l'uscita cancella il cookie", async () => {
    const risposta = await chiama(app, 'DELETE', '/api/admin/sessione', {
      cookie: sessione(),
    });
    expect(risposta.headers.get('Set-Cookie')).toContain('Max-Age=0');
  });

  it('dopo 10 password sbagliate blocca anche quella giusta', async () => {
    const appLimitata = creaAppProva(null);
    for (let i = 0; i < 10; i++) {
      const r = await chiama(appLimitata, 'POST', '/api/admin/sessione', {
        corpo: { password: `sbagliata-${i}` },
      });
      expect(r.status).toBe(401);
    }
    const bloccata = await chiama(appLimitata, 'POST', '/api/admin/sessione', {
      corpo: { password: PASSWORD },
    });
    expect(bloccata.status).toBe(429);
  });

  it('il limite dei tentativi si azzera dopo 15 minuti', () => {
    const limite = new LimiteTentativi(2, 1000);
    limite.registraErrore('ip', 0);
    limite.registraErrore('ip', 10);
    expect(limite.bloccato('ip', 500)).toBe(true);
    expect(limite.bloccato('ip', 1500)).toBe(false);
  });

  it('rifiuta cookie scaduti, contraffatti o firmati con un altro segreto', () => {
    const adesso = ADESSO.getTime();
    const valido = cookieSessione(CONFIG, adesso).split(';')[0]!;
    expect(sessioneValida(CONFIG, valido, adesso)).toBe(true);
    expect(sessioneValida(CONFIG, valido, adesso + 8 * 3600 * 1000 + 1000)).toBe(false);
    expect(
      sessioneValida(
        CONFIG,
        valido.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')),
        adesso,
      ),
    ).toBe(false);
    const altro = configAdmin(PASSWORD, 't'.repeat(40))!;
    expect(sessioneValida(altro, valido, adesso)).toBe(false);
    const altraPassword = configAdmin('un-altra-password-lunga', 's'.repeat(40))!;
    expect(sessioneValida(altraPassword, valido, adesso)).toBe(false);
  });

  it('password e segreto troppo corti lasciano l’accesso disattivato', async () => {
    expect(configAdmin('corta', 's'.repeat(40))).toBeNull();
    expect(configAdmin(PASSWORD, 'corto')).toBeNull();
    const senza = creaApp({ db: null });
    const login = await chiama(senza, 'POST', '/api/admin/sessione', {
      corpo: { password: PASSWORD },
    });
    expect(login.status).toBe(503);
    expect((await chiama(senza, 'GET', '/api/admin/sessione')).status).toBe(200);
  });

  it('le API admin richiedono la sessione, e le modifiche anche l’Origin', async () => {
    expect((await chiama(app, 'GET', '/api/admin/dati')).status).toBe(401);
    expect((await chiama(app, 'POST', '/api/admin/mercato', { corpo: {} })).status).toBe(401);
    const senzaOrigine = await chiama(app, 'POST', '/api/admin/mercato', {
      cookie: sessione(),
      corpo: { versione: 1, aperto: true },
      origine: null,
    });
    expect(senzaOrigine.status).toBe(403);
    // Sessione e Origin giusti ma niente database.
    const senzaDb = await chiama(app, 'GET', '/api/admin/dati', {
      cookie: sessione(),
    });
    expect(senzaDb.status).toBe(503);
  });
});

describe('admin: scritture', () => {
  let db: Db;
  let app: App;
  const svuotaCache = vi.fn(async (_tag: string[]) => {});

  beforeAll(async () => {
    db = await dbMigrato();
    app = creaAppProva(db, { svuotaCache });
  });

  beforeEach(() => svuotaCache.mockClear());

  it('i dati admin si leggono dal database, senza cache, con i nomi di Leghe', async () => {
    const risposta = await chiama(app, 'GET', '/api/admin/dati', {
      cookie: sessione(),
    });
    expect(risposta.headers.get('Cache-Control')).toBe('no-store');
    const corpo: DatiAdminApi = await risposta.json();
    expect(corpo.versione).toBe(1);
    expect(Object.keys(corpo.nomiLeghe)).toHaveLength(corpo.fantasquadre.length);
  });

  it('aprire il mercato chiude il periodo, aumenta la versione e svuota la cache', async () => {
    const corpo: EsitoScritturaApi = await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
    expect(corpo).toEqual({ versione: 2, cacheSvuotata: true, avvisi: [] });
    expect(svuotaCache).toHaveBeenCalledWith(['dati', 'regolamento']);

    const periodi = await db.select().from(s.periodi).orderBy(s.periodi.id);
    expect(periodi.map((p) => p.tipo)).toEqual(['non_mercato', 'mercato']);
    expect(periodi[0]!.fine).not.toBeNull();
    expect(periodi[1]!.fine).toBeNull();

    const ancora = await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }), 422);
    expect(ancora.errore).toBe('Il mercato è già aperto.');
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false }));
    expect((await dati(app)).periodo?.tipo).toBe('non_mercato');
  });

  it('rifiuta la scrittura se la versione è cambiata nel frattempo', async () => {
    const { versione } = await dati(app);
    const risposta = await chiama(app, 'POST', '/api/admin/mercato', {
      cookie: sessione(),
      corpo: { versione: versione - 1, aperto: true },
    });
    const corpo = await esito(risposta, 409);
    expect(corpo.errore).toBe(VERSIONE_CAMBIATA);
    expect((await dati(app)).versione).toBe(versione);
    expect(svuotaCache).not.toHaveBeenCalled();
  });

  it('se Netlify non svuota la cache la scrittura resta valida e lo segnala', async () => {
    const fallisce = vi.fn(async () => {
      throw new Error('429');
    });
    const appCacheRotta = creaAppProva(db, { svuotaCache: fallisce });
    const { versione } = await dati(app);
    const corpo = await esito(
      await scrivi(appCacheRotta, 'POST', '/api/admin/mercato', {
        aperto: true,
      }),
    );
    expect(corpo.cacheSvuotata).toBe(false);
    expect(corpo.versione).toBe(versione + 1);
    expect(fallisce).toHaveBeenCalledTimes(3);

    const manuale = await chiama(appCacheRotta, 'POST', '/api/admin/cache', {
      cookie: sessione(),
    });
    expect(manuale.status).toBe(502);
    const riuscito = await chiama(app, 'POST', '/api/admin/cache', {
      cookie: sessione(),
    });
    expect(await riuscito.json()).toEqual({ cacheSvuotata: true });
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false }));
  });

  it('rifiuta corpi non validi con l’elenco dei problemi', async () => {
    const risposta = await chiama(app, 'POST', '/api/admin/mercato', {
      cookie: sessione(),
      corpo: { aperto: 'sì' },
    });
    const corpo = await esito(risposta, 400);
    expect(corpo.errori.length).toBeGreaterThan(0);
  });

  it('chiude i prestiti scaduti prima di ogni scrittura', async () => {
    const [contratto] = await db.select().from(s.contratti).where(isNull(s.contratti.chiusoIl)).limit(1);
    const altra = (await db.select().from(s.fantasquadre)).find((f) => f.id !== contratto!.fantasquadraId)!;
    const [operazione] = await db
      .insert(s.operazioni)
      .values({
        tipo: 'scambio_prestiti',
        data: '2026-10-01',
        stagione: '2026-27',
        fantasquadraAId: contratto!.fantasquadraId,
        fantasquadraBId: altra.id,
      })
      .returning();
    const [prestito] = await db
      .insert(s.prestiti)
      .values({
        contrattoId: contratto!.id,
        fantasquadraId: altra.id,
        dataInizio: '2026-10-01',
        dataFine: '2026-12-01',
        operazioneId: operazione!.id,
      })
      .returning();
    await db.update(s.contratti).set({ convocato: true }).where(eq(s.contratti.id, contratto!.id));

    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));

    const [chiuso] = await db.select().from(s.prestiti).where(eq(s.prestiti.id, prestito!.id));
    expect(chiuso).toMatchObject({
      chiusoIl: '2026-12-01',
      motivoChiusura: 'scadenza',
    });
    const [fine] = await db.select().from(s.operazioni).where(eq(s.operazioni.id, chiuso!.operazioneChiusuraId!));
    expect(fine).toMatchObject({ tipo: 'fine_prestito', data: '2026-12-01' });
    const [dopo] = await db.select().from(s.contratti).where(eq(s.contratti.id, contratto!.id));
    expect(dopo!.convocato).toBe(false);
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false }));
  });
});

describe('admin: convocati e Serie A', () => {
  let db: Db;
  let app: App;

  beforeEach(async () => {
    db = await dbMigrato();
    app = creaAppProva(db);
    await db.update(s.parametri).set({ maxCambiNonMercato: 2 });
  });

  /** Contratti aperti di una squadra con giocatori in Serie A, divisi per convocato. */
  async function rosa() {
    const d = await dati(app);
    const squadra = d.fantasquadre[0]!;
    const suoi = d.contratti.filter((c) => c.fantasquadraId === squadra.id && !c.prestito);
    return {
      squadra,
      convocati: suoi.filter((c) => c.convocato && c.giocatore.inSerieA),
      nonConvocati: suoi.filter((c) => !c.convocato && c.giocatore.inSerieA),
    };
  }

  async function cambi() {
    return db.select().from(s.cambiConvocati).orderBy(s.cambiConvocati.id);
  }

  it('fuori mercato le uscite sono libere e le entrate contano fino al massimo', async () => {
    const { convocati, nonConvocati } = await rosa();
    expect(nonConvocati.length).toBeGreaterThanOrEqual(3);

    const corpo = await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [
          { contrattoId: nonConvocati[0]!.id, convocato: true },
          { contrattoId: convocati[0]!.id, convocato: false },
          { contrattoId: nonConvocati[1]!.id, convocato: true },
        ],
      }),
    );
    expect(corpo).toMatchObject({ convocati: 3, serieA: 0 });
    const registrati = await cambi();
    expect(registrati.map((c) => [c.azione, c.conteggiato])).toEqual([
      ['uscita', false],
      ['entrata', true],
      ['entrata', true],
    ]);

    // La terza entrata supera il massimo: non si salva niente.
    const troppi = await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [
          { contrattoId: convocati[1]!.id, convocato: false },
          { contrattoId: nonConvocati[2]!.id, convocato: true },
        ],
      }),
      422,
    );
    expect(troppi.errori.join(' ')).toContain(nonConvocati[2]!.giocatore.nome);
    expect(await cambi()).toHaveLength(3);
    const d = await dati(app);
    expect(d.contratti.find((c) => c.id === convocati[1]!.id)!.convocato).toBe(true);
    expect(d.cambiConvocati.find((c) => c.fantasquadraId === convocati[0]!.fantasquadraId)?.conteggiati).toBe(2);
  });

  it('a mercato aperto le entrate non contano', async () => {
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
    const { nonConvocati } = await rosa();
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: nonConvocati.slice(0, 3).map((c) => ({ contrattoId: c.id, convocato: true })),
      }),
    );
    expect((await cambi()).every((c) => !c.conteggiato)).toBe(true);
  });

  it('un giocatore fuori dalla Serie A entra solo se torna in Serie A nella stessa modifica', async () => {
    const { nonConvocati } = await rosa();
    const giocatore = nonConvocati[0]!;
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [{ contrattoId: giocatore.id, inSerieA: false }],
      }),
    );
    const rifiutato = await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [{ contrattoId: giocatore.id, convocato: true }],
      }),
      422,
    );
    expect(rifiutato.errori.join(' ')).toContain(giocatore.giocatore.nome);

    const corpo = await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [{ contrattoId: giocatore.id, convocato: true, inSerieA: true }],
      }),
    );
    expect(corpo).toMatchObject({ convocati: 1, serieA: 1 });
  });

  it('rifiuta contratti chiusi, doppioni e richieste senza modifiche', async () => {
    const { convocati } = await rosa();
    const c = convocati[0]!;
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [
          { contrattoId: c.id, convocato: false },
          { contrattoId: c.id, convocato: true },
        ],
      }),
      400,
    );
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [{ contrattoId: c.id, convocato: true }],
      }),
      422,
    );
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [{ contrattoId: 999_999, convocato: true }],
      }),
      422,
    );
  });
});

describe('admin: movimenti FM', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbMigrato();
    app = creaAppProva(db);
  });

  it("l'anteprima calcola gli FM senza scrivere e avvisa se vanno sotto zero", async () => {
    const d = await dati(app);
    const squadra = d.fantasquadre[0]!;
    const risposta = await chiama(app, 'POST', '/api/admin/operazioni/movimento-fm?anteprima=1', {
      cookie: sessione(),
      corpo: {
        versione: d.versione,
        fantasquadraId: squadra.id,
        importo: -(squadra.fm + 5),
        etichetta: 'Multa',
        data: '2026-12-15',
      },
    });
    const corpo = await esito(risposta);
    expect(corpo).toMatchObject({
      squadra: squadra.nome,
      fmPrima: squadra.fm,
      fmDopo: -5,
    });
    expect(corpo.avvisi).toHaveLength(1);
    expect((await dati(app)).versione).toBe(d.versione);
  });

  it('la conferma registra operazione e movimento', async () => {
    const d = await dati(app);
    const squadra = d.fantasquadre[1]!;
    const corpo = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/movimento-fm', {
        fantasquadraId: squadra.id,
        importo: 7,
        etichetta: '  Premio fair play  ',
        data: '2026-12-14',
      }),
    );
    expect(corpo.versione).toBe(d.versione + 1);
    const dopo = await dati(app);
    expect(dopo.fantasquadre.find((f) => f.id === squadra.id)!.fm).toBe(squadra.fm + 7);
    const [operazione] = await db.select().from(s.operazioni).where(eq(s.operazioni.id, corpo.operazioneId));
    expect(operazione).toMatchObject({
      tipo: 'movimento_fm',
      etichetta: 'Premio fair play',
      fmImporto: 7,
      data: '2026-12-14',
    });
    const movimenti = await db.select().from(s.movimentiFm).where(eq(s.movimentiFm.operazioneId, corpo.operazioneId));
    expect(movimenti).toMatchObject([{ fantasquadraId: squadra.id, importo: 7, causale: 'Premio fair play' }]);
  });

  it('rifiuta importo zero, etichetta vuota, data futura e squadra inesistente', async () => {
    const d = await dati(app);
    const corpo = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/movimento-fm', {
        fantasquadraId: d.fantasquadre[0]!.id,
        importo: 0,
        etichetta: ' ',
        data: '2026-12-16',
      }),
      422,
    );
    expect(corpo.errori).toHaveLength(3);
    await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/movimento-fm', {
        fantasquadraId: 999,
        importo: 1,
        etichetta: 'x',
        data: '2026-12-15',
      }),
      404,
    );
  });
});

describe('admin: impostazioni', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbMigrato();
    app = creaAppProva(db);
  });

  const parametri = {
    maxRosa: 35,
    minRosa: 23,
    maxConvocati: 30,
    minConvocati: 23,
    minPortieri: 2,
    maxCambiNonMercato: 3,
  };

  it('i parametri richiedono la parola di conferma e regole coerenti', async () => {
    const senza = await esito(
      await scrivi(app, 'PUT', '/api/admin/parametri', {
        conferma: 'ok',
        parametri,
      }),
      422,
    );
    expect(senza.errore).toContain('CONFERMO');
    const incoerenti = await esito(
      await scrivi(app, 'PUT', '/api/admin/parametri', {
        conferma: 'CONFERMO',
        parametri: { ...parametri, minRosa: 40 },
      }),
      422,
    );
    expect(incoerenti.errori).toContain('Il minimo in rosa non può superare il massimo.');
    await esito(
      await scrivi(app, 'PUT', '/api/admin/parametri', {
        conferma: 'CONFERMO',
        parametri,
      }),
    );
    expect((await dati(app)).parametri.maxCambiNonMercato).toBe(3);
  });

  it('le fasce si sostituiscono solo se valide', async () => {
    const { fasce } = await dati(app);
    const buchi = fasce.map((f, i) => (i === 1 ? { ...f, valoreMin: f.valoreMin + 1 } : f));
    const rifiutate = await esito(
      await scrivi(app, 'PUT', '/api/admin/fasce', {
        conferma: 'CONFERMO',
        fasce: buchi,
      }),
      422,
    );
    expect(rifiutate.errori.length).toBeGreaterThan(0);

    const nuove = fasce.map((f) => ({ ...f, dqPiu: f.dqPiu + 0.5 }));
    await esito(
      await scrivi(app, 'PUT', '/api/admin/fasce', {
        conferma: 'CONFERMO',
        fasce: nuove,
      }),
    );
    expect((await dati(app)).fasce).toEqual(nuove);
  });

  it('rinomina una fantasquadra e rifiuta i nomi già usati', async () => {
    const [prima, seconda] = (await dati(app)).fantasquadre;
    const corpo = {
      nome: 'Nuovo nome',
      nomeLeghe: '',
      campionati: 2,
      coppe: 1,
      supercoppe: 0,
    };
    await esito(await scrivi(app, 'PUT', `/api/admin/fantasquadre/${prima!.id}`, corpo));
    const d = await dati(app);
    expect(d.fantasquadre.find((f) => f.id === prima!.id)).toMatchObject({
      nome: 'Nuovo nome',
      campionati: 2,
      coppe: 1,
    });
    expect(d.nomiLeghe[prima!.id]).toBeNull();

    const doppione = await esito(
      await scrivi(app, 'PUT', `/api/admin/fantasquadre/${seconda!.id}`, {
        ...corpo,
        nome: 'nuovo NOME',
      }),
      422,
    );
    expect(doppione.errore).toContain('Nuovo nome');
    await esito(await scrivi(app, 'PUT', '/api/admin/fantasquadre/9999', corpo), 404);
  });

  it('il regolamento caricato diventa quello pubblico', async () => {
    await esito(
      await scrivi(app, 'POST', '/api/admin/regolamento', {
        markdown: '# Regolamento\n\nNuovo testo.',
      }),
    );
    const pubblico: RegolamentoApi = await (await chiama(app, 'GET', '/api/regolamento')).json();
    expect(pubblico.markdown).toBe('# Regolamento\n\nNuovo testo.');
    await esito(await scrivi(app, 'POST', '/api/admin/regolamento', { markdown: '  ' }), 422);
  });
});

describe('admin: backup e ripristino', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbMigrato();
    app = creaAppProva(db);
  });

  async function scaricaBackup() {
    const risposta = await chiama(app, 'GET', '/api/admin/backup', {
      cookie: sessione(),
    });
    expect(risposta.status).toBe(200);
    expect(risposta.headers.get('Content-Disposition')).toMatch(/^attachment; filename="magic-fantaleague-backup-/);
    return risposta.json();
  }

  it('il ripristino riporta i dati, salva prima una copia e non fa tornare indietro la versione', async () => {
    const backup = await scaricaBackup();
    expect(backup).toMatchObject({ formato: 1, app: 'magic-fantaleague' });
    const prima = await dati(app);

    const squadra = prima.fantasquadre[0]!;
    await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/movimento-fm', {
        fantasquadraId: squadra.id,
        importo: 50,
        etichetta: 'Prova',
        data: '2026-12-15',
      }),
    );
    const modificati = await dati(app);

    const sbagliata = await esito(
      await scrivi(app, 'POST', '/api/admin/ripristino', {
        conferma: 'CONFERMO',
        backup,
      }),
      422,
    );
    expect(sbagliata.errore).toContain('RIPRISTINA');

    const corpo = await esito(
      await scrivi(app, 'POST', '/api/admin/ripristino', {
        conferma: 'RIPRISTINA',
        backup,
      }),
    );
    expect(corpo.versione).toBe(modificati.versione + 1);

    const dopo = await dati(app);
    const { versione: _a, ...restoDopo } = dopo;
    const { versione: _b, ...restoPrima } = prima;
    expect(restoDopo).toEqual(restoPrima);

    const salvati = await (
      await chiama(app, 'GET', '/api/admin/backup/salvati', {
        cookie: sessione(),
      })
    ).json();
    expect(salvati).toHaveLength(1);
    expect(salvati[0].motivo).toBe('Prima del ripristino');
    const copia = await (
      await chiama(app, 'GET', `/api/admin/backup/salvati/${salvati[0].id}`, {
        cookie: sessione(),
      })
    ).json();
    expect(copia.tabelle.movimentiFm.length).toBe(backup.tabelle.movimentiFm.length + 1);

    // I contatori degli id ripartono dopo i dati ripristinati.
    await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/movimento-fm', {
        fantasquadraId: squadra.id,
        importo: 1,
        etichetta: 'Dopo',
        data: '2026-12-15',
      }),
    );
  });

  it('rifiuta un file che non è un backup e lascia i dati come sono', async () => {
    const prima = await dati(app);
    const corpo = await esito(
      await scrivi(app, 'POST', '/api/admin/ripristino', {
        conferma: 'RIPRISTINA',
        backup: { formato: 1, tabelle: {} },
      }),
      422,
    );
    expect(corpo.errori.length).toBeGreaterThan(0);
    expect(await dati(app)).toEqual(prima);
  });

  it('tiene solo gli ultimi 10 backup automatici', async () => {
    const backup = await scaricaBackup();
    for (let i = 0; i < 11; i++) {
      await esito(
        await scrivi(app, 'POST', '/api/admin/ripristino', {
          conferma: 'RIPRISTINA',
          backup,
        }),
      );
    }
    const salvati = await db.select({ id: s.backup.id }).from(s.backup).orderBy(desc(s.backup.id));
    expect(salvati).toHaveLength(10);
    const contratti = await db
      .select()
      .from(s.contratti)
      .where(and(isNull(s.contratti.chiusoIl)));
    expect(contratti.length).toBe(
      backup.tabelle.contratti.filter((c: { chiusoIl: unknown }) => c.chiusoIl === null).length,
    );
  });
});

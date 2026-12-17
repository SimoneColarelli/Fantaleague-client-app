import { and, eq, isNull } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '../db/schema';
import type { DatiApi, RegolamentoApi, StoricoGiocatoreApi } from '../src/shared/api';
import { SEGNAPOSTO_TABELLA_FASCE } from '../src/shared/regolamento';
import { creaApp } from './app';
import type { Db } from './db';
import { migraDatiV1 } from './migrazione/v1';
import { dbDiProva, inputMigrazioneReale } from './test/dbDiProva';

function chiama(app: ReturnType<typeof creaApp>, percorso: string) {
  return app.fetch(new Request(`http://localhost${percorso}`));
}

function cachePubblica(risposta: Response, tag: string) {
  expect(risposta.headers.get('Cache-Control')).toBe('public, max-age=0, must-revalidate');
  expect(risposta.headers.get('Netlify-CDN-Cache-Control')).toBe('public, durable, s-maxage=31536000');
  expect(risposta.headers.get('Netlify-Cache-Tag')).toBe(tag);
}

function nessunaCache(risposta: Response) {
  expect(risposta.headers.get('Cache-Control')).toBe('no-store');
  expect(risposta.headers.get('Netlify-CDN-Cache-Control')).toBeNull();
}

describe('api: salute e errori', () => {
  it('salute: segnala il database non configurato', async () => {
    const risposta = await chiama(creaApp({ db: null }), '/api/salute');
    expect(risposta.status).toBe(503);
    expect(await risposta.json()).toEqual({ ok: false, database: 'non configurato' });
    nessunaCache(risposta);
  });

  it('salute: risponde se il database è raggiungibile', async () => {
    const db = { execute: async () => ({ rows: [] }) } as unknown as Db;
    const risposta = await chiama(creaApp({ db }), '/api/salute');
    expect(risposta.status).toBe(200);
    expect(await risposta.json()).toEqual({ ok: true, database: 'raggiungibile' });
  });

  it('salute: segnala il database irraggiungibile senza dettagli', async () => {
    const db = {
      execute: async () => {
        throw new Error('connessione rifiutata');
      },
    } as unknown as Db;
    const risposta = await chiama(creaApp({ db }), '/api/salute');
    expect(risposta.status).toBe(503);
    expect(await risposta.json()).toEqual({ ok: false, database: 'non raggiungibile' });
  });

  it('le rotte sconosciute rispondono 404 in JSON, senza cache', async () => {
    const risposta = await chiama(creaApp({ db: null }), '/api/niente');
    expect(risposta.status).toBe(404);
    expect(await risposta.json()).toEqual({ errore: 'Risorsa non trovata.' });
    nessunaCache(risposta);
  });

  it('senza database le API pubbliche rispondono 503 e la CDN non le tiene', async () => {
    for (const percorso of ['/api/versione', '/api/dati', '/api/regolamento', '/api/giocatori/1/storico']) {
      const risposta = await chiama(creaApp({ db: null }), percorso);
      expect(risposta.status).toBe(503);
      nessunaCache(risposta);
    }
  });

  it('un errore del database dà 500, senza cache', async () => {
    const db = {
      select: () => {
        throw new Error('rotto');
      },
    } as unknown as Db;
    const risposta = await chiama(creaApp({ db }), '/api/versione');
    expect(risposta.status).toBe(500);
    nessunaCache(risposta);
  });
});

describe('api pubbliche sui dati migrati', () => {
  let app: ReturnType<typeof creaApp>;
  let db: Db;

  beforeAll(async () => {
    db = await dbDiProva();
    const input = await inputMigrazioneReale();
    await db.transaction((tx) => migraDatiV1(tx, input));
    app = creaApp({ db });
  });

  it('versione: il numero che l\'app confronta con la sua copia locale', async () => {
    const risposta = await chiama(app, '/api/versione');
    expect(risposta.status).toBe(200);
    expect(await risposta.json()).toEqual({ versione: 1 });
    cachePubblica(risposta, 'dati');
  });

  it('dati: squadre con FM, contratti aperti con anagrafica, periodo e parametri', async () => {
    const risposta = await chiama(app, '/api/dati');
    expect(risposta.status).toBe(200);
    cachePubblica(risposta, 'dati');
    const dati = (await risposta.json()) as DatiApi;

    expect(dati.versione).toBe(1);
    expect(dati.periodo).toMatchObject({ tipo: 'non_mercato' });
    expect(dati.periodo!.inizio).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(dati.parametri).toEqual({
      maxRosa: 35,
      minRosa: 23,
      maxConvocati: 30,
      minConvocati: 23,
      minPortieri: 2,
      maxCambiNonMercato: 2,
    });
    expect(dati.fasce.map((f) => [f.numero, f.valoreMin, f.valoreMax, f.dqPiu, f.dqMeno])).toEqual([
      [1, 1, 49, 21.5, -3],
      [2, 50, 99, 18, -8],
      [3, 100, 199, 12, -12],
      [4, 200, 399, 8, -18],
      [5, 400, 599, 3, -21.5],
      [6, 600, null, 1, -30],
    ]);
    expect(dati.fantasquadre.map((q) => [q.nome, q.fm])).toEqual([
      ['Zarro Team', 6],
      ['Bayern Muten', 0],
      ['DeLorean FC', 101],
      ['young girls', 0],
      ['JOGA BENITO', 17],
      ['Real Marcuccio', 55],
      ['Sleal Madrid', 1],
      ['U.S. Cremonegre', 16],
    ]);
    expect(dati.contratti).toHaveLength(280);
    expect(dati.cambiConvocati).toEqual([]);

    const lauriente = dati.contratti.find((c) => c.giocatore.nome === 'Laurientè');
    expect(lauriente).toMatchObject({
      fantasquadraId: 2,
      dataAcquisto: '2026-09-17',
      prezzoAcquisto: 13,
      valoreSvincolo: 13,
      quotazione: 16,
      dq: 0,
      fascia: 1,
      scadenza: '2030-06-30',
      prolungato: false,
      prolungabile: true,
      convocato: true,
      prestito: null,
      giocatore: { inSerieA: true },
    });
    expect(lauriente!.giocatore.ruoli.length).toBeGreaterThan(0);
  });

  it('dati: il prestito aperto arriva con le date, i cambi del periodo con il giocatore', async () => {
    const [contratto] = await db
      .select()
      .from(s.contratti)
      .where(and(eq(s.contratti.fantasquadraId, 1), isNull(s.contratti.chiusoIl)))
      .limit(1);
    const [periodo] = await db.select().from(s.periodi);
    await db.insert(s.prestiti).values({
      contrattoId: contratto!.id,
      fantasquadraId: 2,
      dataInizio: '2026-12-01',
      dataFine: '2027-06-30',
    });
    await db.insert(s.cambiConvocati).values([
      { contrattoId: contratto!.id, fantasquadraId: 2, periodoId: periodo!.id, azione: 'entrata', conteggiato: true },
      { contrattoId: contratto!.id, fantasquadraId: 2, periodoId: periodo!.id, azione: 'uscita', conteggiato: false },
    ]);

    const dati = (await (await chiama(app, '/api/dati')).json()) as DatiApi;
    expect(dati.contratti.find((c) => c.id === contratto!.id)!.prestito).toMatchObject({
      fantasquadraId: 2,
      dataInizio: '2026-12-01',
      dataFine: '2027-06-30',
    });
    const [giocatore] = await db.select().from(s.giocatori).where(eq(s.giocatori.id, contratto!.giocatoreId));
    expect(dati.cambiConvocati).toEqual([
      expect.objectContaining({
        fantasquadraId: 2,
        giocatoreId: giocatore!.id,
        nome: giocatore!.nome,
        azione: 'entrata',
        conteggiato: true,
      }),
      expect.objectContaining({ fantasquadraId: 2, giocatoreId: giocatore!.id, azione: 'uscita', conteggiato: false }),
    ]);
    expect(dati.cambiConvocati[0]!.ruoli).toEqual(giocatore!.ruoli);
    expect(dati.cambiConvocati[0]!.il).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('regolamento: l\'ultima versione, con il segnaposto della tabella fasce', async () => {
    const risposta = await chiama(app, '/api/regolamento');
    expect(risposta.status).toBe(200);
    cachePubblica(risposta, 'regolamento');
    const regolamento = (await risposta.json()) as RegolamentoApi;
    expect(regolamento.markdown).toContain('# **Regolamento ufficiale**');
    expect(regolamento.markdown).toContain(SEGNAPOSTO_TABELLA_FASCE);
    expect(regolamento.caricatoIl).toMatch(/Z$/);
  });

  it('storico: le operazioni del giocatore con i valori prima e dopo', async () => {
    const dati = (await (await chiama(app, '/api/dati')).json()) as DatiApi;
    const kessie = dati.contratti.find((c) => c.giocatore.nome === 'Kessiè')!;

    const risposta = await chiama(app, `/api/giocatori/${kessie.giocatore.id}/storico`);
    expect(risposta.status).toBe(200);
    cachePubblica(risposta, 'dati');
    const storico = (await risposta.json()) as StoricoGiocatoreApi;
    expect(storico.voci).toHaveLength(1);
    expect(storico.voci[0]).toMatchObject({
      tipo: 'scambio_definitivo',
      data: '2026-09-17',
      stagione: '2026-27',
      daFantasquadraId: 2,
      aFantasquadraId: 8,
      prima: { fantasquadraId: 2, prezzoAcquisto: 16, valoreSvincolo: 16 },
      dopo: { fantasquadraId: 8, prezzoAcquisto: 35, valoreSvincolo: 35, quotazione: 11, dq: 0 },
      dettagli: { quotazioneUsata: 11, totale: 58, riscatto: false },
    });

    // Un giocatore mai scambiato ha lo storico vuoto: il seed non è un'operazione.
    const bowie = dati.contratti.find((c) => c.giocatore.nome === 'Bowie')!;
    const vuoto = (await (await chiama(app, `/api/giocatori/${bowie.giocatore.id}/storico`)).json()) as StoricoGiocatoreApi;
    expect(vuoto.voci).toEqual([]);
  });

  it('storico: id non valido o inesistente, senza cache', async () => {
    const nonValido = await chiama(app, '/api/giocatori/abc/storico');
    expect(nonValido.status).toBe(400);
    nessunaCache(nonValido);
    const inesistente = await chiama(app, '/api/giocatori/99999/storico');
    expect(inesistente.status).toBe(404);
    nessunaCache(inesistente);
  });
});

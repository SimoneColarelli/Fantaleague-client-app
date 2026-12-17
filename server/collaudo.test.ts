// Collaudo della v2 (fase di test): i casi indicati da chi gestisce la lega,
// provati sulle API con i dati reali migrati dalla v1. Oggi è il 15/12/2026,
// a mercato chiuso. Ogni blocco ha il suo database, così i casi non si toccano.
//
// 1. Convocati e Serie A: contatori dei cambi e storico uguali nel sito e
//    nell'admin, fino al blocco.
// 2. Operazioni di mercato: giocatori in prestito, valori dopo uno scambio,
//    svincolo, prolungamenti, annullamento.
// 3. Backup e ripristino: una fotografia completa e fedele dei dati.

import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnteprimaOperazioneApi, DatiAdminApi, EsitoOperazioneApi, OperazioniAdminApi } from '../src/shared/admin';
import type { ContrattoApi, DatiApi, OperazioniApi, RegolamentoApi, StoricoGiocatoreApi } from '../src/shared/api';
import { numeroFascia } from '../src/domain/fasce';
import { vistaLega, type VistaSquadra } from '../src/shared/lega';
import { LimiteTentativi } from './admin/sessione';
import { creaApp } from './app';
import type { Db } from './db';
import { chiama, CONFIG, creaAppProva, dati, esito, scrivi, sessione, type App } from './test/admin';
import { dbConDatiReali } from './test/dbDiProva';

const OGGI = '2026-12-15';
const ZARRO = 1;
const BAYERN = 2;
const DELOREAN = 3;

// ——— Aiuti ———

function contratto(d: DatiApi, nome: string): ContrattoApi {
  const c = d.contratti.find((x) => x.giocatore.nome === nome);
  if (!c) throw new Error(`${nome} non ha un contratto aperto`);
  return c;
}

const fm = (d: DatiApi, id: number) => d.fantasquadre.find((q) => q.id === id)!.fm;

/** I dati come li scarica il sito pubblico. */
async function pubblici(app: App): Promise<DatiApi> {
  return esito(await chiama(app, 'GET', '/api/dati'));
}

/** La squadra come la mostrano il sito e l'admin (stessa funzione, dati diversi). */
function squadra(d: DatiApi, id: number): VistaSquadra {
  return vistaLega(d, OGGI).squadre.find((q) => q.squadra.id === id)!;
}

/** Tutto ciò che deve tornare com'era (la versione invece cresce sempre). */
function senzaVersione<T extends { versione: number }>(d: T): Omit<T, 'versione'> {
  const { versione: _versione, ...resto } = d;
  return resto;
}

async function anteprima(app: App, percorso: string, corpo: Record<string, unknown>): Promise<AnteprimaOperazioneApi> {
  return esito(await scrivi(app, 'POST', `${percorso}?anteprima=1`, corpo));
}

async function registra(app: App, percorso: string, corpo: Record<string, unknown>): Promise<EsitoOperazioneApi> {
  return esito(await scrivi(app, 'POST', percorso, corpo));
}

/** Una richiesta che deve essere rifiutata: restituisce gli errori. */
async function rifiutata(app: App, metodo: string, percorso: string, corpo: Record<string, unknown>) {
  const risposta = await scrivi(app, metodo, percorso, corpo);
  const json = await risposta.json();
  expect(risposta.status, JSON.stringify(json)).toBeGreaterThanOrEqual(400);
  return json as { errore: string; errori?: string[] };
}

async function annullaUltima(app: App): Promise<number> {
  const { annullabile }: OperazioniAdminApi = await esito(
    await chiama(app, 'GET', '/api/admin/operazioni', { cookie: sessione() }),
  );
  expect(annullabile?.errori).toEqual([]);
  await esito(
    await scrivi(app, 'POST', '/api/admin/operazioni/ultima/annulla', { operazioneId: annullabile!.operazioneId }),
  );
  return annullabile!.operazioneId;
}

const scambio = (corpo: Record<string, unknown>) => ({
  conguaglio: null,
  data: OGGI,
  clausoleDettagli: null,
  ...corpo,
});
const prestiti = (corpo: Record<string, unknown>) => ({
  prestatiDaB: [],
  pagamento: null,
  data: OGGI,
  clausoleDettagli: null,
  ...corpo,
});
const svincolo = (fantasquadraId: number, contrattoIds: number[]) => ({
  fantasquadraId,
  contrattoIds,
  data: OGGI,
  clausoleDettagli: null,
});

/** Righe di una query SQL scritta a mano. */
async function righe<T = Record<string, unknown>>(db: Db, query: Parameters<Db['execute']>[0]): Promise<T[]> {
  const risultato = (await db.execute(query)) as unknown as { rows: T[] };
  return risultato.rows;
}

// ——— 1. Convocati e Serie A ———

describe('collaudo 1: convocati e Serie A, contatori e storico nel sito e nell’admin', () => {
  let app: App;
  const svuotamenti: string[][] = [];

  beforeAll(async () => {
    app = creaAppProva(await dbConDatiReali(), {
      svuotaCache: async (tag) => {
        svuotamenti.push(tag);
      },
    });
  });

  async function salva(modifiche: Record<string, unknown>[]) {
    return esito(await scrivi(app, 'POST', '/api/admin/rose', { modifiche }));
  }

  /**
   * Contatore, storico e numeri della rosa di una squadra: il sito (API
   * pubblica) e l'admin devono vedere esattamente le stesse cose.
   */
  async function stato(id: number) {
    const [sito, admin] = await Promise.all([pubblici(app), dati(app)]);
    const s = squadra(sito, id);
    const a = squadra(admin, id);
    expect(s.cambiUsati).toBe(a.cambiUsati);
    expect(s.cambi).toEqual(a.cambi);
    expect(s.riepilogo).toEqual(a.riepilogo);
    return {
      usati: s.cambiUsati,
      storico: s.cambi.map((c) => [c.nome, c.azione, c.conteggiato]),
      convocati: s.riepilogo.convocati,
      rosa: s.riepilogo.rosa,
      sito,
    };
  }

  it('fuori mercato: la Serie A non conta, ogni entrata conta, al massimo si blocca senza salvare niente', async () => {
    const d = await dati(app);
    expect(d.parametri.maxCambiNonMercato).toBe(2);
    const suoi = d.contratti.filter((c) => c.fantasquadraId === DELOREAN && !c.prestito && c.giocatore.inSerieA);
    const conv = suoi.filter((c) => c.convocato);
    const non = suoi.filter((c) => !c.convocato);
    expect(conv.length).toBeGreaterThanOrEqual(5);
    expect(non.length).toBeGreaterThanOrEqual(3);
    const nome = (c: ContrattoApi) => c.giocatore.nome;

    const inizio = await stato(DELOREAN);
    expect(inizio).toMatchObject({ usati: 0, storico: [] });

    // Fuori dalla Serie A: esce dalla rosa e dai convocati contati, ma non è un cambio.
    await salva([{ contrattoId: conv[0]!.id, inSerieA: false }]);
    let ora = await stato(DELOREAN);
    expect(ora).toMatchObject({ usati: 0, storico: [], rosa: inizio.rosa - 1, convocati: inizio.convocati - 1 });
    expect(ora.sito.contratti.find((c) => c.id === conv[0]!.id)).toMatchObject({
      convocato: true,
      giocatore: { inSerieA: false },
    });
    // Di nuovo in Serie A: torna tra i convocati senza consumare cambi.
    await salva([{ contrattoId: conv[0]!.id, inSerieA: true }]);
    ora = await stato(DELOREAN);
    expect(ora).toMatchObject({ usati: 0, storico: [], rosa: inizio.rosa, convocati: inizio.convocati });

    // Primo cambio: un'uscita (libera) e un'entrata (conta).
    await salva([
      { contrattoId: conv[1]!.id, convocato: false },
      { contrattoId: non[0]!.id, convocato: true },
    ]);
    ora = await stato(DELOREAN);
    expect(ora.usati).toBe(1);
    expect(ora.storico).toEqual([
      [nome(conv[1]!), 'uscita', false],
      [nome(non[0]!), 'entrata', true],
    ]);
    expect(ora.convocati).toBe(inizio.convocati);

    // Secondo cambio: si arriva al massimo. Lo storico è dal salvataggio più recente.
    await salva([
      { contrattoId: conv[2]!.id, convocato: false },
      { contrattoId: non[1]!.id, convocato: true },
    ]);
    ora = await stato(DELOREAN);
    expect(ora.usati).toBe(2);
    expect(ora.storico).toEqual([
      [nome(conv[2]!), 'uscita', false],
      [nome(non[1]!), 'entrata', true],
      [nome(conv[1]!), 'uscita', false],
      [nome(non[0]!), 'entrata', true],
    ]);

    // Terza entrata: rifiutata, e con lei anche l'uscita e il cambio di Serie A della stessa richiesta.
    const alLimite = await dati(app);
    const rifiuto = await roseRifiutate([
      { contrattoId: conv[3]!.id, convocato: false },
      { contrattoId: conv[4]!.id, inSerieA: false },
      { contrattoId: non[2]!.id, convocato: true },
    ]);
    expect(rifiuto.errore).toBe('Modifiche non salvate: nessun cambio è stato registrato.');
    expect(rifiuto.errori).toEqual([`${nome(non[2]!)}: Limite di cambi raggiunto: 2 su 2 in questo periodo.`]);
    expect(await dati(app)).toEqual(alLimite);
    expect(await stato(DELOREAN)).toMatchObject({ usati: 2, storico: ora.storico });

    // Al limite le uscite e i cambi di Serie A restano liberi.
    await salva([{ contrattoId: conv[3]!.id, convocato: false }]);
    await salva([{ contrattoId: conv[4]!.id, inSerieA: false }]);
    await salva([{ contrattoId: conv[4]!.id, inSerieA: true }]);
    ora = await stato(DELOREAN);
    expect(ora.usati).toBe(2);
    expect(ora.storico[0]).toEqual([nome(conv[3]!), 'uscita', false]);
    expect(ora.storico).toHaveLength(5);

    // Ogni salvataggio svuota la cache del sito, così il sito vede subito i cambi.
    expect(svuotamenti.length).toBe(7);
    expect(svuotamenti.every((t) => t.includes('dati'))).toBe(true);
  });

  async function roseRifiutate(modifiche: Record<string, unknown>[]) {
    const risposta = await scrivi(app, 'POST', '/api/admin/rose', { modifiche });
    const corpo = await risposta.json();
    expect(risposta.status, JSON.stringify(corpo)).toBe(422);
    return corpo as { errore: string; errori: string[] };
  }

  it('un giocatore preso in prestito conta tra i cambi della squadra che lo ha in prestito', async () => {
    const d = await dati(app);
    const thuram = contratto(d, 'Thuram');
    await registra(
      app,
      '/api/admin/operazioni/scambio-prestiti',
      prestiti({
        squadraAId: ZARRO,
        squadraBId: BAYERN,
        prestatiDaA: [{ contrattoId: thuram.id, dataFine: '2027-06-30' }],
      }),
    );
    const prima = await stato(BAYERN);
    await salva([{ contrattoId: thuram.id, convocato: true }]);
    const dopo = await stato(BAYERN);
    expect(dopo.usati).toBe(prima.usati + 1);
    expect(dopo.storico[0]).toEqual(['Thuram', 'entrata', true]);
    expect(dopo.convocati).toBe(prima.convocati + 1);
    expect((await stato(ZARRO)).storico.some(([n]) => n === 'Thuram')).toBe(false);
  });

  it('il contatore riparte a ogni periodo; a mercato aperto i cambi si vedono ma non contano', async () => {
    expect((await stato(DELOREAN)).usati).toBe(2);
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
    expect(await stato(DELOREAN)).toMatchObject({ usati: 0, storico: [] });

    const d = await dati(app);
    const non = d.contratti.filter(
      (c) => c.fantasquadraId === DELOREAN && !c.prestito && c.giocatore.inSerieA && !c.convocato,
    );
    await salva(non.slice(0, 3).map((c) => ({ contrattoId: c.id, convocato: true })));
    const aperto = await stato(DELOREAN);
    expect(aperto.usati).toBe(0);
    expect(aperto.storico).toHaveLength(3);
    expect(aperto.storico.every(([, azione, conta]) => azione === 'entrata' && conta === false)).toBe(true);

    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'CONFERMO' }));
    expect(await stato(DELOREAN)).toMatchObject({ usati: 0, storico: [] });
  });
});

// ——— 2. Operazioni di mercato ———

describe('collaudo 2a: un giocatore in prestito non entra in scambi, prestiti e svincoli', () => {
  let app: App;

  beforeAll(async () => {
    app = creaAppProva(await dbConDatiReali());
  });

  it('né la squadra che lo presta né quella che lo riceve possono usarlo', async () => {
    const d = await dati(app);
    const woltemade = contratto(d, 'Woltemade');
    await registra(
      app,
      '/api/admin/operazioni/scambio-prestiti',
      prestiti({
        squadraAId: DELOREAN,
        squadraBId: ZARRO,
        prestatiDaA: [{ contrattoId: woltemade.id, dataFine: '2027-06-30' }],
      }),
    );
    const conPrestito = await dati(app);
    expect(contratto(conPrestito, 'Woltemade').prestito).toMatchObject({ fantasquadraId: ZARRO });
    const mcTominay = contratto(conPrestito, 'McTominay').id;
    const w = woltemade.id;

    const casi: [string, string, Record<string, unknown>, string][] = [
      [
        'la proprietaria lo cede a un terzo',
        '/api/admin/operazioni/scambio-definitivo',
        scambio({
          squadraAId: DELOREAN,
          squadraBId: BAYERN,
          cedutiDaA: [{ contrattoId: w }],
          cedutiDaB: [{ contrattoId: mcTominay }],
        }),
        'Woltemade è in prestito: può essere ceduto solo alla squadra che lo ha in prestito, con il riscatto.',
      ],
      [
        'chi lo ha in prestito lo cede',
        '/api/admin/operazioni/scambio-definitivo',
        scambio({
          squadraAId: ZARRO,
          squadraBId: BAYERN,
          cedutiDaA: [{ contrattoId: w }],
          cedutiDaB: [{ contrattoId: mcTominay }],
        }),
        'Woltemade non è di Zarro Team.',
      ],
      [
        'la proprietaria lo presta di nuovo',
        '/api/admin/operazioni/scambio-prestiti',
        prestiti({
          squadraAId: DELOREAN,
          squadraBId: BAYERN,
          prestatiDaA: [{ contrattoId: w, dataFine: '2027-01-31' }],
        }),
        'Woltemade è già in prestito.',
      ],
      [
        'chi lo ha in prestito lo gira a un terzo',
        '/api/admin/operazioni/scambio-prestiti',
        prestiti({ squadraAId: ZARRO, squadraBId: BAYERN, prestatiDaA: [{ contrattoId: w, dataFine: '2027-01-31' }] }),
        'Woltemade non è di Zarro Team.',
      ],
      [
        'la proprietaria lo svincola',
        '/api/admin/operazioni/svincolo',
        svincolo(DELOREAN, [w]),
        'Woltemade è in prestito: non può essere svincolato.',
      ],
      [
        'chi lo ha in prestito lo svincola',
        '/api/admin/operazioni/svincolo',
        svincolo(ZARRO, [w]),
        'Woltemade non è di Zarro Team.',
      ],
    ];

    for (const [caso, percorso, corpo, errore] of casi) {
      // Rifiutato già nell'anteprima, e anche se si prova a registrarlo direttamente.
      for (const p of [`${percorso}?anteprima=1`, percorso]) {
        const r = await rifiutata(app, 'POST', p, corpo);
        expect(r.errori, caso).toContain(errore);
      }
    }
    expect(await dati(app)).toEqual(conPrestito);

    // L'unica eccezione prevista dal regolamento (§5.5): il riscatto da parte di chi lo ha in prestito.
    const riscatto = await anteprima(
      app,
      '/api/admin/operazioni/scambio-definitivo',
      scambio({
        squadraAId: DELOREAN,
        squadraBId: ZARRO,
        cedutiDaA: [{ contrattoId: w }],
        cedutiDaB: [{ contrattoId: contratto(conPrestito, 'Raimondo').id }],
      }),
    );
    expect(riscatto.operazione.righe!.find((r) => r.nome === 'Woltemade')!.dettagli).toMatchObject({ riscatto: true });

    // Finito il prestito, il giocatore torna utilizzabile.
    await registra(app, `/api/admin/prestiti/${contratto(conPrestito, 'Woltemade').prestito!.id}/termina`, {
      data: OGGI,
    });
    await anteprima(app, '/api/admin/operazioni/svincolo', svincolo(DELOREAN, [w]));
  });
});

describe('collaudo 2b–2c: valori dopo uno scambio e svincolo', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbConDatiReali();
    app = creaAppProva(db);
  });

  /** arrotonda(T × q / Σq), con ,5 per eccesso e minimo 1, in interi (§5.5). */
  const prezzo = (totale: number, q: number, sommaQ: number) =>
    Math.max(1, Math.floor((2 * totale * q + sommaQ) / (2 * sommaQ)));

  it('uno scambio con conguaglio dà a ogni giocatore prezzo, valore, fascia e scadenza secondo le regole', async () => {
    const d = await dati(app);
    const [thuram, raimondo, paz, vicario] = ['Thuram', 'Raimondo', 'Paz N.', 'Vicario'].map((n) => contratto(d, n));
    const conguaglio = 7;
    const qRaimondo = 5; // quotazione cambiata a mano nell'operazione

    await registra(
      app,
      '/api/admin/operazioni/scambio-definitivo',
      scambio({
        squadraAId: ZARRO,
        squadraBId: DELOREAN,
        cedutiDaA: [{ contrattoId: thuram!.id }, { contrattoId: raimondo!.id, quotazione: qRaimondo }],
        cedutiDaB: [{ contrattoId: paz!.id }, { contrattoId: vicario!.id }],
        conguaglio: { importo: conguaglio, pagatoDa: DELOREAN },
      }),
    );
    const dopo = await dati(app);

    // Zarro riceve Paz N. e Vicario con il valore di chi ha ceduto; DeLorean aggiunge il conguaglio.
    const tZarro = thuram!.valoreSvincolo + raimondo!.valoreSvincolo;
    const tDelorean = paz!.valoreSvincolo + vicario!.valoreSvincolo + conguaglio;
    const qZarro = paz!.quotazione + vicario!.quotazione;
    const qDelorean = thuram!.quotazione + qRaimondo;
    const attesi = [
      { c: paz!, a: ZARRO, p: prezzo(tZarro, paz!.quotazione, qZarro), q: paz!.quotazione },
      { c: vicario!, a: ZARRO, p: prezzo(tZarro, vicario!.quotazione, qZarro), q: vicario!.quotazione },
      { c: thuram!, a: DELOREAN, p: prezzo(tDelorean, thuram!.quotazione, qDelorean), q: thuram!.quotazione },
      { c: raimondo!, a: DELOREAN, p: prezzo(tDelorean, qRaimondo, qDelorean), q: qRaimondo },
    ];
    for (const { c, a, p, q } of attesi) {
      const nuovo = contratto(dopo, c.giocatore.nome);
      expect(nuovo, c.giocatore.nome).toMatchObject({
        fantasquadraId: a,
        prezzoAcquisto: p,
        valoreSvincolo: p,
        fascia: numeroFascia(p, dopo.fasce),
        quotazione: q,
        dq: 0,
        dataAcquisto: OGGI,
        scadenza: '2030-06-30',
        prolungato: false,
        prolungabile: true,
        convocato: false,
        prestito: null,
      });
      expect(nuovo.id).not.toBe(c.id);
    }
    // La somma dei prezzi ricevuti è il totale, a meno degli arrotondamenti.
    expect(Math.abs(attesi[0]!.p + attesi[1]!.p - tZarro)).toBeLessThanOrEqual(1);
    expect(Math.abs(attesi[2]!.p + attesi[3]!.p - tDelorean)).toBeLessThanOrEqual(1);

    // Il conguaglio passa da DeLorean a Zarro; il valore rosa cambia di conseguenza, nel sito come nell'admin.
    expect(fm(dopo, ZARRO)).toBe(fm(d, ZARRO) + conguaglio);
    expect(fm(dopo, DELOREAN)).toBe(fm(d, DELOREAN) - conguaglio);
    const sito = await pubblici(app);
    expect(squadra(sito, ZARRO).valori.valoreRosa).toBe(
      squadra(d, ZARRO).valori.valoreRosa - tZarro + attesi[0]!.p + attesi[1]!.p,
    );
    expect(squadra(sito, DELOREAN).valori.valoreRosa).toBe(
      squadra(d, DELOREAN).valori.valoreRosa - (tDelorean - conguaglio) + attesi[2]!.p + attesi[3]!.p,
    );

    // I vecchi contratti sono chiusi come ceduti.
    const chiusi = await righe<{ motivo_chiusura: string }>(
      db,
      sql`select motivo_chiusura from contratti where id in (${thuram!.id}, ${raimondo!.id}, ${paz!.id}, ${vicario!.id})`,
    );
    expect(chiusi.map((r) => r.motivo_chiusura)).toEqual(['ceduto', 'ceduto', 'ceduto', 'ceduto']);
  });

  it('lo svincolo accredita il valore di svincolo e toglie il giocatore dalla rosa per sempre', async () => {
    const d = await dati(app);
    const scelto = d.contratti
      .filter((c) => c.fantasquadraId === BAYERN && c.convocato && c.giocatore.inSerieA && !c.prestito)
      .sort((a, b) => b.valoreSvincolo - a.valoreSvincolo)[0]!;
    const prima = squadra(d, BAYERN);

    const a = await anteprima(app, '/api/admin/operazioni/svincolo', svincolo(BAYERN, [scelto.id]));
    expect(a.fm).toEqual([
      { fantasquadraId: BAYERN, prima: fm(d, BAYERN), dopo: fm(d, BAYERN) + scelto.valoreSvincolo },
    ]);
    await registra(app, '/api/admin/operazioni/svincolo', svincolo(BAYERN, [scelto.id]));

    const [admin, sito] = [await dati(app), await pubblici(app)];
    for (const v of [admin, sito]) {
      expect(fm(v, BAYERN)).toBe(fm(d, BAYERN) + scelto.valoreSvincolo);
      expect(v.contratti.some((c) => c.giocatore.id === scelto.giocatore.id)).toBe(false);
      const dopo = squadra(v, BAYERN);
      expect(dopo.riepilogo.rosa).toBe(prima.riepilogo.rosa - 1);
      expect(dopo.riepilogo.convocati).toBe(prima.riepilogo.convocati - 1);
      expect(dopo.valori.valoreRosa).toBe(prima.valori.valoreRosa - scelto.valoreSvincolo);
      // Uscire per uno svincolo non è un cambio dei convocati.
      expect(dopo.cambiUsati).toBe(prima.cambiUsati);
    }
    const [chiuso] = await righe<{ motivo_chiusura: string; chiuso_il: unknown }>(
      db,
      sql`select motivo_chiusura, chiuso_il from contratti where id = ${scelto.id}`,
    );
    expect(chiuso).toMatchObject({ motivo_chiusura: 'svincolato' });
    expect(chiuso!.chiuso_il).not.toBeNull();

    // Non si può più usare in nessuna operazione.
    const versione = admin.versione;
    await rifiutata(app, 'POST', '/api/admin/operazioni/svincolo', svincolo(BAYERN, [scelto.id]));
    await rifiutata(
      app,
      'POST',
      '/api/admin/operazioni/scambio-definitivo',
      scambio({
        squadraAId: BAYERN,
        squadraBId: ZARRO,
        cedutiDaA: [{ contrattoId: scelto.id }],
        cedutiDaB: [{ contrattoId: contratto(admin, 'Paz N.').id }],
      }),
    );
    await rifiutata(
      app,
      'POST',
      '/api/admin/operazioni/scambio-prestiti',
      prestiti({
        squadraAId: BAYERN,
        squadraBId: ZARRO,
        prestatiDaA: [{ contrattoId: scelto.id, dataFine: '2027-01-31' }],
      }),
    );
    await rifiutata(app, 'POST', `/api/admin/contratti/${scelto.id}/prolunga`, { data: OGGI });
    await rifiutata(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: scelto.id, convocato: false }] });
    expect((await dati(app)).versione).toBe(versione);

    // Resta solo nello storico, come prevede il regolamento (§5.8).
    const storico: StoricoGiocatoreApi = await esito(
      await chiama(app, 'GET', `/api/giocatori/${scelto.giocatore.id}/storico`),
    );
    expect(storico.voci[0]).toMatchObject({ tipo: 'svincolo', daFantasquadraId: BAYERN, dopo: null });
  });
});

describe('collaudo 2d: prolungamenti possibili e prolungamenti chiusi per sempre', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbConDatiReali();
    app = creaAppProva(db);
  });

  it('si prolunga una volta sola, pagando il 35% per gli acquisti estivi, se gli FM bastano', async () => {
    const d = await dati(app);
    const scelto = d.contratti.find(
      (c) =>
        c.fantasquadraId === DELOREAN &&
        c.prolungabile &&
        !c.prolungato &&
        Math.round(c.prezzoAcquisto * 0.35) <= fm(d, DELOREAN) &&
        c.prezzoAcquisto >= 20,
    )!;
    const costo = Math.floor((scelto.prezzoAcquisto * 35 + 50) / 100);
    const anno = Number(scelto.scadenza.slice(0, 4));

    await registra(app, `/api/admin/contratti/${scelto.id}/prolunga`, { data: OGGI });
    const dopo = await dati(app);
    expect(contratto(dopo, scelto.giocatore.nome)).toEqual({
      ...scelto,
      scadenza: `${anno + 1}${scelto.scadenza.slice(4)}`,
      prolungato: true,
    });
    expect(fm(dopo, DELOREAN)).toBe(fm(d, DELOREAN) - costo);

    const ancora = await rifiutata(app, 'POST', `/api/admin/contratti/${scelto.id}/prolunga`, { data: OGGI });
    expect(ancora.errori).toEqual([
      `Il contratto di ${scelto.giocatore.nome} è già stato prolungato: si può fare una sola volta.`,
    ]);

    const povero = d.contratti.find((c) => c.fantasquadraId === BAYERN && c.prolungabile && !c.prolungato)!;
    const senzaFm = await rifiutata(app, 'POST', `/api/admin/contratti/${povero.id}/prolunga`, { data: OGGI });
    expect(senzaFm.errori![0]).toMatch(/^FM insufficienti per Bayern Muten: ha 0 FM/);
  });

  it('chiuso il mercato nessun contratto si prolunga più, neanche riaprendolo o annullando; i nuovi acquisti sì', async () => {
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'CONFERMO' }));
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
    const d = await dati(app);
    expect(d.contratti.every((c) => !c.prolungabile)).toBe(true);

    const vicario = contratto(d, 'Vicario');
    const chiuso = await rifiutata(app, 'POST', `/api/admin/contratti/${vicario.id}/prolunga`, { data: OGGI });
    expect(chiuso.errori).toEqual(['I prolungamenti per il contratto di Vicario sono chiusi.']);

    // Uno scambio crea contratti nuovi, che nascono prolungabili; annullandolo tornano i vecchi, non prolungabili.
    await registra(
      app,
      '/api/admin/operazioni/scambio-definitivo',
      scambio({
        squadraAId: ZARRO,
        squadraBId: DELOREAN,
        cedutiDaA: [{ contrattoId: contratto(d, 'Thuram').id }],
        cedutiDaB: [{ contrattoId: vicario.id }],
      }),
    );
    const nuovoVicario = contratto(await dati(app), 'Vicario');
    expect(nuovoVicario.prolungabile).toBe(true);
    // Zarro ha solo 6 FM: un premio gli permette di pagare il prolungamento.
    await registra(app, '/api/admin/operazioni/movimento-fm', {
      fantasquadraId: ZARRO,
      importo: 100,
      etichetta: 'Premio',
      data: OGGI,
    });
    await anteprima(app, `/api/admin/contratti/${nuovoVicario.id}/prolunga`, { data: OGGI });

    await annullaUltima(app); // il premio
    await annullaUltima(app); // lo scambio
    expect(contratto(await dati(app), 'Vicario')).toMatchObject({ id: vicario.id, prolungabile: false });
    await rifiutata(app, 'POST', `/api/admin/contratti/${vicario.id}/prolunga`, { data: OGGI });
  });

  it('per gli acquisti tra gennaio e giugno il prolungamento costa il 30%', async () => {
    // Il 20/01/2027: uno scambio quel giorno crea contratti acquistati in inverno.
    const inverno = creaApp({
      db,
      admin: {
        config: CONFIG,
        adesso: () => new Date('2027-01-20T10:00:00Z'),
        attendi: async () => {},
        limite: new LimiteTentativi(),
      },
    });
    const d = await dati(inverno);
    await registra(
      inverno,
      '/api/admin/operazioni/scambio-definitivo',
      scambio({
        squadraAId: ZARRO,
        squadraBId: DELOREAN,
        cedutiDaA: [{ contrattoId: contratto(d, 'Raimondo').id }],
        cedutiDaB: [{ contrattoId: contratto(d, 'Paz N.').id }],
        data: '2027-01-20',
      }),
    );
    const paz = contratto(await dati(inverno), 'Paz N.');
    expect(paz.dataAcquisto).toBe('2027-01-20');
    // Zarro ha solo 6 FM: un premio gli permette di pagare il prolungamento.
    await registra(inverno, '/api/admin/operazioni/movimento-fm', {
      fantasquadraId: ZARRO,
      importo: 100,
      etichetta: 'Premio',
      data: '2027-01-20',
    });
    const a = await anteprima(inverno, `/api/admin/contratti/${paz.id}/prolunga`, { data: '2027-01-20' });
    expect(a.operazione.righe![0]!.dettagli).toEqual({
      percentuale: 30,
      costo: Math.floor((paz.prezzoAcquisto * 30 + 50) / 100),
    });
  });
});

describe('collaudo 2e: annullare un’operazione riporta FM, valori e convocazioni di prima', () => {
  let app: App;

  beforeAll(async () => {
    app = creaAppProva(await dbConDatiReali());
  });

  /** Lo stato completo visto dall'admin e dal sito, senza la versione. */
  async function fotografia() {
    return { admin: senzaVersione(await dati(app)), sito: senzaVersione(await pubblici(app)) };
  }

  /** Il convocato in Serie A di valore più alto di una squadra. */
  function convocato(d: DatiApi, id: number, escludi: number[] = []): ContrattoApi {
    return d.contratti
      .filter(
        (c) => c.fantasquadraId === id && c.convocato && c.giocatore.inSerieA && !c.prestito && !escludi.includes(c.id),
      )
      .sort((a, b) => b.valoreSvincolo - a.valoreSvincolo)[0]!;
  }

  it('ogni tipo di operazione, annullato, lascia tutto com’era nel sito e nell’admin', async () => {
    const d = await dati(app);
    const z1 = convocato(d, ZARRO);
    const z2 = convocato(d, ZARRO, [z1.id]);
    const d1 = convocato(d, DELOREAN);
    const b1 = convocato(d, BAYERN);
    const daProlungare = d.contratti.find(
      (c) =>
        c.fantasquadraId === DELOREAN &&
        c.prolungabile &&
        !c.prolungato &&
        c.prezzoAcquisto >= 20 &&
        Math.round(c.prezzoAcquisto * 0.35) <= fm(d, DELOREAN),
    )!;

    const operazioni: [string, () => Promise<[string, Record<string, unknown>]>, (d: DatiAdminApi) => void][] = [
      [
        'scambio con conguaglio tra convocati',
        async () => [
          '/api/admin/operazioni/scambio-definitivo',
          scambio({
            squadraAId: ZARRO,
            squadraBId: DELOREAN,
            cedutiDaA: [{ contrattoId: z1.id }],
            cedutiDaB: [{ contrattoId: d1.id }],
            conguaglio: { importo: 5, pagatoDa: ZARRO },
          }),
        ],
        (dopo) => {
          expect(contratto(dopo, z1.giocatore.nome)).toMatchObject({ fantasquadraId: DELOREAN, convocato: false });
          expect(contratto(dopo, d1.giocatore.nome)).toMatchObject({ fantasquadraId: ZARRO, convocato: false });
          expect(fm(dopo, ZARRO)).toBe(fm(d, ZARRO) - 5);
        },
      ],
      [
        'scambio di prestiti con pagamento',
        async () => [
          '/api/admin/operazioni/scambio-prestiti',
          prestiti({
            squadraAId: DELOREAN,
            squadraBId: ZARRO,
            prestatiDaA: [{ contrattoId: d1.id, dataFine: '2027-06-30' }],
            prestatiDaB: [{ contrattoId: z2.id, dataFine: '2027-06-30' }],
            pagamento: { importo: 3, pagatoDa: DELOREAN },
          }),
        ],
        (dopo) => {
          expect(contratto(dopo, d1.giocatore.nome)).toMatchObject({
            convocato: false,
            prestito: { fantasquadraId: ZARRO },
          });
          expect(contratto(dopo, z2.giocatore.nome)).toMatchObject({ convocato: false });
          expect(fm(dopo, DELOREAN)).toBe(fm(d, DELOREAN) - 3);
        },
      ],
      [
        'svincolo di un convocato',
        async () => ['/api/admin/operazioni/svincolo', svincolo(BAYERN, [b1.id])],
        (dopo) => {
          expect(dopo.contratti.some((c) => c.id === b1.id)).toBe(false);
          expect(fm(dopo, BAYERN)).toBe(fm(d, BAYERN) + b1.valoreSvincolo);
        },
      ],
      [
        'prolungamento',
        async () => [`/api/admin/contratti/${daProlungare.id}/prolunga`, { data: OGGI }],
        (dopo) => {
          expect(contratto(dopo, daProlungare.giocatore.nome).prolungato).toBe(true);
          expect(fm(dopo, DELOREAN)).toBeLessThan(fm(d, DELOREAN));
        },
      ],
      [
        'movimento FM',
        async () => [
          '/api/admin/operazioni/movimento-fm',
          { fantasquadraId: BAYERN, importo: -20, etichetta: 'Multa', data: OGGI },
        ],
        (dopo) => expect(fm(dopo, BAYERN)).toBe(fm(d, BAYERN) - 20),
      ],
    ];

    for (const [nome, richiesta, controlla] of operazioni) {
      const prima = await fotografia();
      const [percorso, corpo] = await richiesta();
      await registra(app, percorso, corpo);
      controlla(await dati(app));
      await annullaUltima(app);
      expect(await fotografia(), nome).toEqual(prima);
    }

    // Fine anticipata di un prestito: si annulla e il prestito riprende, con il giocatore com'era.
    await registra(
      app,
      '/api/admin/operazioni/scambio-prestiti',
      prestiti({
        squadraAId: DELOREAN,
        squadraBId: ZARRO,
        prestatiDaA: [{ contrattoId: d1.id, dataFine: '2027-06-30' }],
      }),
    );
    await esito(await scrivi(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: d1.id, convocato: true }] }));
    const inPrestito = await fotografia();
    const prestito = contratto(await dati(app), d1.giocatore.nome).prestito!;
    await registra(app, `/api/admin/prestiti/${prestito.id}/termina`, { data: OGGI });
    expect(contratto(await dati(app), d1.giocatore.nome)).toMatchObject({ prestito: null, convocato: false });
    await annullaUltima(app);
    expect(await fotografia()).toEqual(inPrestito);
  });
});

// ——— 3. Backup e ripristino ———

describe('collaudo 3: il backup è una fotografia completa e fedele, e il ripristino la riporta tale e quale', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbConDatiReali();
    app = creaAppProva(db);
  });

  /** Tutte le tabelle dell'app nel database (la tabella `backup` tiene le copie automatiche). */
  async function tabelle(): Promise<string[]> {
    const r = await righe<{ table_name: string }>(
      db,
      sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`,
    );
    return r.map((t) => t.table_name).filter((t) => t !== 'backup');
  }

  /** Il contenuto grezzo di ogni tabella, letto direttamente in SQL, riga per riga e colonna per colonna. */
  async function contenuto(): Promise<Record<string, unknown[]>> {
    const tutto: Record<string, unknown[]> = {};
    for (const t of await tabelle()) {
      tutto[t] = await righe(db, sql.raw(`select * from "${t}" order by 1`));
    }
    return tutto;
  }

  const senzaVersioneDb = (c: Record<string, unknown[]>) => ({
    ...c,
    parametri: c.parametri!.map((p) => ({ ...(p as object), versione: 0 })),
  });

  async function scaricaBackup() {
    const risposta = await chiama(app, 'GET', '/api/admin/backup', { cookie: sessione() });
    expect(risposta.status).toBe(200);
    // Come un file: testo JSON scaricato e poi riletto.
    return JSON.parse(await risposta.text()) as { tabelle: Record<string, Record<string, unknown>[]> };
  }

  const camel = (t: string) => t.replace(/_(\w)/g, (_, l: string) => l.toUpperCase());

  it('il backup contiene ogni tabella e ogni riga dei dati', async () => {
    // Un prestito e un cambio dei convocati, così nessuna tabella è vuota.
    const d = await dati(app);
    await registra(
      app,
      '/api/admin/operazioni/scambio-prestiti',
      prestiti({
        squadraAId: BAYERN,
        squadraBId: ZARRO,
        prestatiDaA: [{ contrattoId: contratto(d, 'McTominay').id, dataFine: '2027-06-30' }],
      }),
    );
    const suoi = d.contratti.filter((c) => c.fantasquadraId === ZARRO && !c.prestito && c.giocatore.inSerieA);
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [
          { contrattoId: suoi.find((c) => c.convocato)!.id, convocato: false },
          { contrattoId: suoi.find((c) => !c.convocato)!.id, convocato: true },
        ],
      }),
    );

    const backup = await scaricaBackup();
    const db0 = await contenuto();
    expect(Object.keys(backup.tabelle).sort()).toEqual(Object.keys(db0).map(camel).sort());
    for (const [t, righe] of Object.entries(db0)) {
      expect(righe.length, t).toBeGreaterThan(0);
      // Le stesse righe, riconosciute dalla chiave (id, o numero per le fasce).
      const chiave = (r: unknown) => (r as { id?: number; numero?: number }).id ?? (r as { numero: number }).numero;
      expect(backup.tabelle[camel(t)]!.map(chiave), t).toEqual(righe.map(chiave));
    }
  });

  it('dopo modifiche a tutte le tabelle, il ripristino riporta ogni riga com’era e non lascia niente di nuovo', async () => {
    const backup = await scaricaBackup();
    const db0 = await contenuto();
    const sito0 = senzaVersione(await pubblici(app));
    const regolamento0: RegolamentoApi = await esito(await chiama(app, 'GET', '/api/regolamento'));
    const operazioni0: OperazioniApi = await esito(await chiama(app, 'GET', '/api/operazioni'));

    // Modifiche a tutto: convocati e Serie A, operazioni di ogni tipo, impostazioni, regolamento, periodi.
    const d = await dati(app);
    const suoi = d.contratti.filter((c) => c.fantasquadraId === ZARRO && !c.prestito && c.giocatore.inSerieA);
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', {
        modifiche: [
          { contrattoId: suoi.find((c) => c.convocato)!.id, convocato: false },
          { contrattoId: suoi.find((c) => !c.convocato)!.id, convocato: true, inSerieA: true },
          { contrattoId: suoi.filter((c) => c.convocato)[1]!.id, inSerieA: false },
        ],
      }),
    );
    await registra(
      app,
      '/api/admin/operazioni/scambio-definitivo',
      scambio({
        squadraAId: ZARRO,
        squadraBId: DELOREAN,
        cedutiDaA: [{ contrattoId: contratto(d, 'Thuram').id }],
        cedutiDaB: [{ contrattoId: contratto(d, 'Paz N.').id }],
        conguaglio: { importo: 4, pagatoDa: DELOREAN },
      }),
    );
    await registra(
      app,
      '/api/admin/operazioni/scambio-prestiti',
      prestiti({
        squadraAId: DELOREAN,
        squadraBId: BAYERN,
        prestatiDaA: [{ contrattoId: contratto(d, 'Woltemade').id, dataFine: '2027-06-30' }],
      }),
    );
    await registra(app, '/api/admin/operazioni/svincolo', svincolo(ZARRO, [contratto(d, 'Raimondo').id]));
    await registra(app, `/api/admin/contratti/${contratto(d, 'Vicario').id}/prolunga`, { data: OGGI });
    await registra(app, '/api/admin/operazioni/movimento-fm', {
      fantasquadraId: BAYERN,
      importo: 30,
      etichetta: 'Premio',
      data: OGGI,
    });
    await esito(
      await scrivi(app, 'PUT', '/api/admin/parametri', {
        conferma: 'CONFERMO',
        parametri: { ...d.parametri, maxCambiNonMercato: 3 },
      }),
    );
    await esito(
      await scrivi(app, 'PUT', '/api/admin/fasce', {
        conferma: 'CONFERMO',
        fasce: d.fasce.map((f) => ({ ...f, dqPiu: f.dqPiu + 1 })),
      }),
    );
    await esito(
      await scrivi(app, 'PUT', `/api/admin/fantasquadre/${BAYERN}`, {
        nome: 'Nome cambiato',
        nomeLeghe: '',
        campionati: 9,
        coppe: 9,
        supercoppe: 9,
      }),
    );
    await esito(await scrivi(app, 'POST', '/api/admin/regolamento', { markdown: '# Regolamento\n\nTesto nuovo.' }));
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));

    // Ogni tabella è cambiata.
    const modificato = await contenuto();
    for (const t of Object.keys(db0)) expect(modificato[t], t).not.toEqual(db0[t]);
    const backupModificato = await scaricaBackup();

    const { versione: versionePrima } = await dati(app);
    const ripristino = await esito(
      await scrivi(app, 'POST', '/api/admin/ripristino', { conferma: 'RIPRISTINA', backup }),
    );
    // La versione cresce, così ogni telefono riscarica i dati.
    expect(ripristino.versione).toBe(versionePrima + 1);

    // Nel database ogni tabella è identica a com'era al momento del backup, riga per riga.
    const db1 = await contenuto();
    expect(senzaVersioneDb(db1)).toEqual(senzaVersioneDb(db0));
    expect((await scaricaBackup()).tabelle).toEqual({
      ...backup.tabelle,
      parametri: [{ ...backup.tabelle.parametri![0], versione: versionePrima + 1 }],
    });

    // Il sito vede esattamente i dati di allora.
    expect(senzaVersione(await pubblici(app))).toEqual(sito0);
    expect(await esito(await chiama(app, 'GET', '/api/regolamento'))).toEqual(regolamento0);
    expect(await esito(await chiama(app, 'GET', '/api/operazioni'))).toEqual(operazioni0);

    // Lo stato che c'era prima del ripristino non si perde: resta nella copia automatica.
    const salvati = await esito(await chiama(app, 'GET', '/api/admin/backup/salvati', { cookie: sessione() }));
    expect(salvati[0].motivo).toBe('Prima del ripristino');
    const copia = await esito(
      await chiama(app, 'GET', `/api/admin/backup/salvati/${salvati[0].id}`, { cookie: sessione() }),
    );
    expect(copia.tabelle).toEqual(backupModificato.tabelle);

    // Si riparte senza intoppi: i nuovi id seguono quelli del backup.
    const maxOperazione = Math.max(...backup.tabelle.operazioni!.map((o) => o.id as number));
    const nuova = await registra(app, '/api/admin/operazioni/movimento-fm', {
      fantasquadraId: ZARRO,
      importo: 1,
      etichetta: 'Dopo il ripristino',
      data: OGGI,
    });
    expect(nuova.operazioneId).toBe(maxOperazione + 1);
  });
});

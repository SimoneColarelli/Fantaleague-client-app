// Operazioni dell'admin (§5.5–§5.8, §5.14) e operazioni pubbliche (§7), sui
// dati reali migrati dalla v1. Oggi è il 15/12/2026, a mercato chiuso.

import { beforeAll, describe, expect, it } from 'vitest';
import type {
  AnteprimaOperazioneApi,
  DatiAdminApi,
  EsitoMercatoApi,
  EsitoOperazioneApi,
  OperazioniAdminApi,
} from '../src/shared/admin';
import type { ContrattoApi, OperazioneApi, OperazioniApi } from '../src/shared/api';
import { AVVISO_MERCATO_CHIUSO } from '../src/domain/scadenze';
import { LimiteTentativi } from './admin/sessione';
import { creaApp } from './app';
import type { Db } from './db';
import { chiama, CONFIG, creaAppProva, dati, esito, scrivi, sessione, type App } from './test/admin';
import { dbConDatiReali } from './test/dbDiProva';

const OGGI = '2026-12-15';
const ZARRO = 1;
const BAYERN = 2;
const DELOREAN = 3;

function contratto(d: DatiAdminApi, nome: string): ContrattoApi {
  const c = d.contratti.find((x) => x.giocatore.nome === nome);
  if (!c) throw new Error(`${nome} non ha un contratto aperto`);
  return c;
}

const fm = (d: DatiAdminApi, id: number) => d.fantasquadre.find((q) => q.id === id)!.fm;

/** Tutto ciò che un annullamento deve riportare com'era (la versione invece cresce). */
function istantanea(d: DatiAdminApi) {
  const { versione: _versione, ...resto } = d;
  return resto;
}

async function anteprima(app: App, percorso: string, corpo: Record<string, unknown>): Promise<AnteprimaOperazioneApi> {
  return esito(await scrivi(app, 'POST', `${percorso}?anteprima=1`, corpo));
}

async function registra(app: App, percorso: string, corpo: Record<string, unknown>): Promise<EsitoOperazioneApi> {
  return esito(await scrivi(app, 'POST', percorso, corpo));
}

async function pubbliche(app: App, query = ''): Promise<{ risposta: Response; corpo: OperazioniApi }> {
  const risposta = await chiama(app, 'GET', `/api/operazioni${query}`);
  return { risposta, corpo: await esito(risposta) };
}

async function operazioniAdmin(app: App): Promise<OperazioniAdminApi> {
  return esito(await chiama(app, 'GET', '/api/admin/operazioni', { cookie: sessione() }));
}

/** Apre il mercato se è chiuso, così il test può chiuderlo. */
async function apriMercato(app: App): Promise<void> {
  if ((await dati(app)).periodo?.tipo !== 'mercato') {
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: true }));
  }
}

async function annullaUltima(app: App): Promise<number> {
  const { annullabile } = await operazioniAdmin(app);
  expect(annullabile?.errori).toEqual([]);
  await esito(
    await scrivi(app, 'POST', '/api/admin/operazioni/ultima/annulla', { operazioneId: annullabile!.operazioneId }),
  );
  return annullabile!.operazioneId;
}

/** Scambio di prova: Zarro cede Thuram (150) a DeLorean, che cede Paz N. (150, q 27) e Vicario (56, q 17). */
function scambioDiProva(d: DatiAdminApi, extra: Record<string, unknown> = {}) {
  return {
    squadraAId: ZARRO,
    squadraBId: DELOREAN,
    cedutiDaA: [{ contrattoId: contratto(d, 'Thuram').id }],
    cedutiDaB: [{ contrattoId: contratto(d, 'Paz N.').id }, { contrattoId: contratto(d, 'Vicario').id }],
    conguaglio: null,
    data: OGGI,
    clausoleDettagli: 'Diritto di prelazione per DeLorean',
    ...extra,
  };
}

describe('operazioni: scambio definitivo', () => {
  let app: App;

  beforeAll(async () => {
    app = creaAppProva(await dbConDatiReali());
  });

  it("l'anteprima calcola prezzi e scadenze senza scrivere", async () => {
    const prima = await dati(app);
    const a = await anteprima(app, '/api/admin/operazioni/scambio-definitivo', scambioDiProva(prima));

    const prezzi = Object.fromEntries(a.operazione.righe!.map((r) => [r.nome, r.dopo!.prezzoAcquisto]));
    // Zarro cede 150: 150 × 27/44 = 92,05 → 92 e 150 × 17/44 = 57,95 → 58. DeLorean cede 150 + 56 = 206.
    expect(prezzi).toEqual({ Thuram: 206, 'Paz N.': 92, Vicario: 58 });
    const thuram = a.operazione.righe!.find((r) => r.nome === 'Thuram')!;
    expect(thuram).toMatchObject({ daFantasquadraId: ZARRO, aFantasquadraId: DELOREAN, ruolo: 'A' });
    expect(thuram.dopo).toMatchObject({ fantasquadraId: DELOREAN, scadenza: '2030-06-30', dq: 0, convocato: false });
    expect(thuram.dettagli).toMatchObject({ totale: 206, quotazioneUsata: 28, riscatto: false });
    expect(a.operazione).toMatchObject({ id: 0, tipo: 'scambio_definitivo', stagione: '2026-27', numeroRighe: 3 });
    expect(a.fm).toEqual([
      { fantasquadraId: ZARRO, prima: 6, dopo: 6 },
      { fantasquadraId: DELOREAN, prima: 101, dopo: 101 },
    ]);
    expect(a.avvisi).toEqual([AVVISO_MERCATO_CHIUSO]);
    expect((await dati(app)).versione).toBe(prima.versione);
  });

  it('la conferma registra lo scambio e lo mostra tra le operazioni pubbliche', async () => {
    const prima = await dati(app);
    const corpo = scambioDiProva(prima, {
      cedutiDaA: [{ contrattoId: contratto(prima, 'Thuram').id, quotazione: 30 }],
      conguaglio: { importo: 10, pagatoDa: DELOREAN },
    });
    const registrato = await registra(app, '/api/admin/operazioni/scambio-definitivo', corpo);
    expect(registrato.avvisi).toEqual([AVVISO_MERCATO_CHIUSO]);

    const dopo = await dati(app);
    expect(dopo.versione).toBe(prima.versione + 1);
    // DeLorean paga 10 di conguaglio: T = 206 + 10 = 216, tutto a Thuram.
    expect(contratto(dopo, 'Thuram')).toMatchObject({
      fantasquadraId: DELOREAN,
      prezzoAcquisto: 216,
      valoreSvincolo: 216,
      quotazione: 30,
      dataAcquisto: OGGI,
      convocato: false,
      prolungabile: true,
    });
    expect(contratto(dopo, 'Vicario').fantasquadraId).toBe(ZARRO);
    expect(fm(dopo, ZARRO)).toBe(16);
    expect(fm(dopo, DELOREAN)).toBe(91);

    const { risposta, corpo: elenco } = await pubbliche(app);
    expect(risposta.headers.get('Netlify-Vary')).toBe('query=stagione');
    expect(risposta.headers.get('Netlify-Cache-Tag')).toBe('dati');
    expect(elenco.stagione).toBe('2026-27');
    const ultima = elenco.operazioni[0]!;
    expect(ultima).toMatchObject({
      id: registrato.operazioneId,
      data: OGGI,
      fmImporto: 10,
      fmPagatoDa: DELOREAN,
      clausoleDettagli: 'Diritto di prelazione per DeLorean',
    });
    expect(ultima.movimentiFm).toEqual([
      { fantasquadraId: DELOREAN, importo: -10, causale: 'Conguaglio dello scambio' },
      { fantasquadraId: ZARRO, importo: 10, causale: 'Conguaglio dello scambio' },
    ]);

    const dettaglio: OperazioneApi = await esito(
      await chiama(app, 'GET', `/api/operazioni/${registrato.operazioneId}`),
    );
    expect(dettaglio).toEqual(ultima);
  });

  it('rifiuta lo scambio con tutti gli errori, senza scrivere', async () => {
    const prima = await dati(app);
    const rifiutato = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/scambio-definitivo', {
        squadraAId: ZARRO,
        squadraBId: BAYERN,
        cedutiDaA: [{ contrattoId: contratto(prima, 'Raimondo').id }],
        cedutiDaB: [],
        conguaglio: { importo: 10, pagatoDa: BAYERN },
        data: '2026-12-16',
        clausoleDettagli: null,
      }),
      422,
    );
    expect(rifiutato.errore).toBe('Lo scambio non si può registrare.');
    expect(rifiutato.errori).toEqual([
      "La data dell'operazione non può essere futura.",
      'FM insufficienti per Bayern Muten: ha 0 FM e il conguaglio è di 10.',
      'Cede giocatori solo Zarro Team: Bayern Muten deve pagare un conguaglio maggiore di 63 FM, la somma dei valori di svincolo dei giocatori che riceve.',
    ]);
    expect((await dati(app)).versione).toBe(prima.versione);
  });

  it('la richiesta deve avere la forma giusta', async () => {
    const rifiutato = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/scambio-definitivo', { squadraAId: 'uno' }),
      400,
    );
    expect(rifiutato.errori.length).toBeGreaterThan(0);
  });
});

describe('operazioni: prestiti, svincoli e prolungamenti', () => {
  let app: App;

  beforeAll(async () => {
    app = creaAppProva(await dbConDatiReali());
  });

  it('lo scambio di prestiti apre il prestito, toglie il convocato e sposta gli FM', async () => {
    const prima = await dati(app);
    const woltemade = contratto(prima, 'Woltemade');
    expect(woltemade.convocato).toBe(true);
    const corpo = {
      squadraAId: DELOREAN,
      squadraBId: ZARRO,
      prestatiDaA: [{ contrattoId: woltemade.id, dataFine: '2027-06-30' }],
      prestatiDaB: [],
      pagamento: { importo: 5, pagatoDa: ZARRO },
      data: OGGI,
      clausoleDettagli: null,
    };
    const a = await anteprima(app, '/api/admin/operazioni/scambio-prestiti', corpo);
    expect(a.operazione.righe![0]).toMatchObject({
      nome: 'Woltemade',
      daFantasquadraId: DELOREAN,
      aFantasquadraId: ZARRO,
      dettagli: { dataInizio: OGGI, dataFine: '2027-06-30' },
    });
    expect(a.operazione.righe![0]!.dopo!.convocato).toBe(false);

    await registra(app, '/api/admin/operazioni/scambio-prestiti', corpo);
    const dopo = await dati(app);
    expect(contratto(dopo, 'Woltemade')).toMatchObject({
      fantasquadraId: DELOREAN,
      convocato: false,
      prestito: { fantasquadraId: ZARRO, dataInizio: OGGI, dataFine: '2027-06-30' },
    });
    expect(fm(dopo, ZARRO)).toBe(1);
    expect(fm(dopo, DELOREAN)).toBe(106);
  });

  it('un prestito non va oltre la scadenza del contratto e un giocatore in prestito non si svincola', async () => {
    const d = await dati(app);
    const oltre = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/scambio-prestiti', {
        squadraAId: DELOREAN,
        squadraBId: BAYERN,
        prestatiDaA: [{ contrattoId: contratto(d, 'Martinez L.').id, dataFine: '2031-06-30' }],
        prestatiDaB: [],
        pagamento: null,
        data: OGGI,
        clausoleDettagli: null,
      }),
      422,
    );
    expect(oltre.errori).toEqual([
      'Il prestito di Martinez L. non può finire dopo la scadenza del contratto (30/06/2030).',
    ]);

    const inPrestito = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/svincolo', {
        fantasquadraId: DELOREAN,
        contrattoIds: [contratto(d, 'Woltemade').id],
        data: OGGI,
        clausoleDettagli: null,
      }),
      422,
    );
    expect(inPrestito.errori).toEqual(['Woltemade è in prestito: non può essere svincolato.']);
  });

  it('la fine anticipata riporta il giocatore alla proprietaria, non convocato', async () => {
    const d = await dati(app);
    const prestito = contratto(d, 'Woltemade').prestito!;
    const futura = await esito(
      await scrivi(app, 'POST', `/api/admin/prestiti/${prestito.id}/termina`, { data: '2026-12-20' }),
      422,
    );
    expect(futura.errori).toEqual(["La data dell'operazione non può essere futura."]);

    const registrata = await registra(app, `/api/admin/prestiti/${prestito.id}/termina`, { data: OGGI });
    expect(contratto(await dati(app), 'Woltemade')).toMatchObject({ prestito: null, convocato: false });
    const { corpo } = await pubbliche(app);
    expect(corpo.operazioni.find((o) => o.id === registrata.operazioneId)).toMatchObject({
      tipo: 'fine_prestito',
      fantasquadraAId: DELOREAN,
      fantasquadraBId: ZARRO,
      righe: [
        { nome: 'Woltemade', daFantasquadraId: ZARRO, aFantasquadraId: DELOREAN, dettagli: { motivo: 'anticipata' } },
      ],
    });

    const ancora = await esito(
      await scrivi(app, 'POST', `/api/admin/prestiti/${prestito.id}/termina`, { data: OGGI }),
      422,
    );
    expect(ancora.errori).toEqual(['Prestito non trovato o già finito.']);
  });

  it('lo svincolo chiude il contratto e accredita il valore', async () => {
    const prima = await dati(app);
    await registra(app, '/api/admin/operazioni/svincolo', {
      fantasquadraId: ZARRO,
      contrattoIds: [contratto(prima, 'Raimondo').id],
      data: OGGI,
      clausoleDettagli: null,
    });
    const dopo = await dati(app);
    expect(dopo.contratti.some((c) => c.giocatore.nome === 'Raimondo')).toBe(false);
    expect(fm(dopo, ZARRO)).toBe(fm(prima, ZARRO) + 63);
  });

  it('il prolungamento costa il 35% per gli acquisti estivi e vale una volta sola', async () => {
    const prima = await dati(app);
    const vicario = contratto(prima, 'Vicario');
    const a = await anteprima(app, `/api/admin/contratti/${vicario.id}/prolunga`, { data: OGGI });
    // 35% di 56 = 19,6 → 20.
    expect(a.operazione.righe![0]!.dopo!.scadenza).toBe('2031-06-30');
    expect(a.operazione.righe![0]!.dettagli).toEqual({ costo: 20, percentuale: 35 });
    expect(a.fm).toEqual([{ fantasquadraId: DELOREAN, prima: fm(prima, DELOREAN), dopo: fm(prima, DELOREAN) - 20 }]);

    await registra(app, `/api/admin/contratti/${vicario.id}/prolunga`, { data: OGGI });
    expect(contratto(await dati(app), 'Vicario')).toMatchObject({ scadenza: '2031-06-30', prolungato: true });

    const ancora = await esito(
      await scrivi(app, 'POST', `/api/admin/contratti/${vicario.id}/prolunga`, { data: OGGI }),
      422,
    );
    expect(ancora.errori).toEqual(['Il contratto di Vicario è già stato prolungato: si può fare una sola volta.']);

    const povera = await esito(
      await scrivi(app, 'POST', `/api/admin/contratti/${contratto(prima, 'Baturina').id}/prolunga`, { data: OGGI }),
      422,
    );
    expect(povera.errori).toEqual(['FM insufficienti per Bayern Muten: ha 0 FM e il prolungamento costa 67.']);
  });

  it('chiudere il mercato chiude per sempre i prolungamenti, con la parola di conferma', async () => {
    await apriMercato(app);
    const d = await dati(app);
    const daChiudere = d.contratti.filter((c) => c.prolungabile && !c.prolungato).length;
    expect(daChiudere).toBeGreaterThan(0);

    const senza = await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false }), 422);
    expect(senza.errore).toBe("Per confermare scrivi CONFERMO nell'apposito campo.");
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'si' }), 422);
    expect((await dati(app)).periodo?.tipo).toBe('mercato');

    const chiuso: EsitoMercatoApi = await esito(
      await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'CONFERMO' }),
    );
    expect(chiuso.prolungamentiChiusi).toBe(daChiudere);
    expect((await dati(app)).contratti.every((c) => !c.prolungabile)).toBe(true);
    const rifiutato = await esito(
      await scrivi(app, 'POST', `/api/admin/contratti/${contratto(d, 'Martinez L.').id}/prolunga`, { data: OGGI }),
      422,
    );
    expect(rifiutato.errori).toEqual(['I prolungamenti per il contratto di Martinez L. sono chiusi.']);

    // Riaprire il mercato non riapre i prolungamenti; i contratti acquistati dopo nascono prolungabili.
    await apriMercato(app);
    expect((await dati(app)).contratti.every((c) => !c.prolungabile)).toBe(true);
    await registra(app, '/api/admin/operazioni/scambio-definitivo', scambioDiProva(await dati(app)));
    const dopoScambio = await dati(app);
    expect(dopoScambio.contratti.filter((c) => c.prolungabile).map((c) => c.giocatore.nome)).toEqual(
      expect.arrayContaining(['Thuram', 'Paz N.', 'Vicario']),
    );

    // Alla chiusura successiva si chiudono i loro; senza contratti prolungabili la conferma non serve.
    const ancora: EsitoMercatoApi = await esito(
      await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'CONFERMO' }),
    );
    expect(ancora.prolungamentiChiusi).toBe(3);
    await apriMercato(app);
    const senzaConferma: EsitoMercatoApi = await esito(
      await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false }),
    );
    expect(senzaConferma.prolungamentiChiusi).toBe(0);
  });
});

describe('operazioni: annullamento', () => {
  let db: Db;
  let app: App;

  beforeAll(async () => {
    db = await dbConDatiReali();
    app = creaAppProva(db);
  });

  it('annulla le operazioni una alla volta, dalla più recente, riportando tutto com’era', async () => {
    const stati = [istantanea(await dati(app))];
    const registrate: number[] = [];
    const passo = async (percorso: string, corpo: (d: DatiAdminApi) => Record<string, unknown>) => {
      const r = await registra(app, percorso, corpo(await dati(app)));
      registrate.push(r.operazioneId);
      stati.push(istantanea(await dati(app)));
    };

    await passo('/api/admin/operazioni/scambio-definitivo', (d) =>
      scambioDiProva(d, { conguaglio: { importo: 10, pagatoDa: DELOREAN } }),
    );
    await passo('/api/admin/operazioni/scambio-prestiti', (d) => ({
      squadraAId: DELOREAN,
      squadraBId: BAYERN,
      prestatiDaA: [{ contrattoId: contratto(d, 'Woltemade').id, dataFine: '2027-01-31' }],
      prestatiDaB: [{ contrattoId: contratto(d, 'McTominay').id, dataFine: '2027-01-31' }],
      pagamento: { importo: 3, pagatoDa: DELOREAN },
      data: OGGI,
      clausoleDettagli: null,
    }));
    await passo(`/api/admin/contratti/${contratto(await dati(app), 'Martinez L.').id}/prolunga`, () => ({
      data: OGGI,
    }));
    await passo('/api/admin/operazioni/svincolo', (d) => ({
      fantasquadraId: ZARRO,
      contrattoIds: [contratto(d, 'Vicario').id, contratto(d, 'Raimondo').id],
      data: OGGI,
      clausoleDettagli: null,
    }));
    await passo('/api/admin/operazioni/movimento-fm', () => ({
      fantasquadraId: BAYERN,
      importo: -20,
      etichetta: 'Multa',
      data: OGGI,
    }));
    await passo(`/api/admin/prestiti/${contratto(await dati(app), 'Woltemade').prestito!.id}/termina`, () => ({
      data: OGGI,
    }));

    for (let i = registrate.length - 1; i >= 0; i--) {
      expect(await annullaUltima(app)).toBe(registrate[i]);
      expect(istantanea(await dati(app))).toEqual(stati[i]);
    }

    // Restano le due operazioni della migrazione; quelle annullate spariscono dall'elenco pubblico.
    const { corpo } = await pubbliche(app);
    expect(corpo.operazioni.map((o) => o.tipo)).toEqual(['scambio_definitivo', 'scambio_definitivo']);
    expect(registrate.some((id) => corpo.operazioni.some((o) => o.id === id))).toBe(false);
    await esito(await chiama(app, 'GET', `/api/operazioni/${registrate[0]}`), 404);
  });

  it('i cambi dei convocati fatti dopo uno scambio restano contati', async () => {
    const prima = await dati(app);
    await registra(app, '/api/admin/operazioni/scambio-definitivo', scambioDiProva(prima));
    const thuram = contratto(await dati(app), 'Thuram');
    expect(thuram.convocato).toBe(false);
    await esito(
      await scrivi(app, 'POST', '/api/admin/rose', { modifiche: [{ contrattoId: thuram.id, convocato: true }] }),
    );
    const cambi = (d: DatiAdminApi) =>
      d.cambiConvocati.filter((c) => c.fantasquadraId === DELOREAN && c.conteggiato).length;
    expect(cambi(await dati(app))).toBe(1);

    await annullaUltima(app);
    const dopo = await dati(app);
    expect(contratto(dopo, 'Thuram')).toEqual(contratto(prima, 'Thuram'));
    expect(cambi(dopo)).toBe(1);
  });

  it("rifiuta un'operazione che non è più l'ultima", async () => {
    const d = await dati(app);
    const prima = await registra(app, '/api/admin/operazioni/movimento-fm', {
      fantasquadraId: ZARRO,
      importo: 1,
      etichetta: 'Premio',
      data: OGGI,
    });
    await registra(app, '/api/admin/operazioni/movimento-fm', {
      fantasquadraId: ZARRO,
      importo: 2,
      etichetta: 'Premio',
      data: OGGI,
    });
    const rifiutato = await esito(
      await scrivi(app, 'POST', '/api/admin/operazioni/ultima/annulla', { operazioneId: prima.operazioneId }),
      409,
    );
    expect(rifiutato.errore).toContain("L'ultima operazione è cambiata");
    await annullaUltima(app);
    await annullaUltima(app);
    expect(fm(await dati(app), ZARRO)).toBe(fm(d, ZARRO));
  });

  it('non annulla uno scambio di prestiti già finito; la fine automatica non conta come ultima', async () => {
    const d = await dati(app);
    const prestito = await registra(app, '/api/admin/operazioni/scambio-prestiti', {
      squadraAId: DELOREAN,
      squadraBId: ZARRO,
      prestatiDaA: [{ contrattoId: contratto(d, 'Woltemade').id, dataFine: '2026-12-20' }],
      prestatiDaB: [],
      pagamento: null,
      data: OGGI,
      clausoleDettagli: null,
    });

    // Dieci giorni dopo il prestito è finito per data.
    const dopo = creaApp({
      db,
      admin: {
        config: CONFIG,
        adesso: () => new Date('2026-12-25T10:00:00Z'),
        attendi: async () => {},
        limite: new LimiteTentativi(),
      },
    });
    const { annullabile } = await operazioniAdmin(dopo);
    expect(annullabile).toEqual({
      operazioneId: prestito.operazioneId,
      errori: ['Il prestito di Woltemade è già finito il 20/12/2026: lo scambio non si può più annullare.'],
    });
    const rifiutato = await esito(
      await scrivi(dopo, 'POST', '/api/admin/operazioni/ultima/annulla', { operazioneId: prestito.operazioneId }),
      422,
    );
    expect(rifiutato.errori).toHaveLength(1);

    // La scrittura successiva chiude il prestito con una fine automatica, che non si annulla.
    await esito(await scrivi(dopo, 'POST', '/api/admin/mercato', { aperto: true }));
    const { operazioni, annullabile: ancora } = await operazioniAdmin(dopo);
    expect(operazioni[0]).toMatchObject({ tipo: 'fine_prestito', righe: [{ dettagli: { motivo: 'scadenza' } }] });
    expect(ancora?.operazioneId).toBe(prestito.operazioneId);
  });

  it("un contratto riaperto annullando un'operazione non torna prolungabile se il mercato è stato chiuso dopo", async () => {
    await apriMercato(app);
    const prima = await dati(app);
    const scelto = prima.contratti.find((c) => c.prolungabile && !c.prolungato && c.prestito === null)!;
    const { operazioneId } = await registra(app, '/api/admin/operazioni/svincolo', {
      fantasquadraId: scelto.fantasquadraId,
      contrattoIds: [scelto.id],
      data: OGGI,
      clausoleDettagli: null,
    });
    await esito(await scrivi(app, 'POST', '/api/admin/mercato', { aperto: false, conferma: 'CONFERMO' }));

    expect(await annullaUltima(app)).toBe(operazioneId);
    expect(contratto(await dati(app), scelto.giocatore.nome)).toMatchObject({ id: scelto.id, prolungabile: false });
  });
});

describe('operazioni pubbliche', () => {
  let app: App;

  beforeAll(async () => {
    app = creaAppProva(await dbConDatiReali());
  });

  it('senza stagione mostrano la più recente; con una stagione senza operazioni, un elenco vuoto', async () => {
    const { corpo } = await pubbliche(app);
    expect(corpo).toMatchObject({ stagione: '2026-27', stagioni: ['2026-27'] });
    expect(corpo.operazioni.map((o) => o.data)).toEqual(['2026-09-29', '2026-09-17']);

    const vuota = await pubbliche(app, '?stagione=2025-26');
    expect(vuota.corpo).toEqual({ stagione: '2025-26', stagioni: ['2026-27'], operazioni: [] });

    for (const stagione of ['2026', '2026-28', 'abc']) {
      await esito(await chiama(app, 'GET', `/api/operazioni?stagione=${stagione}`), 400);
    }
    await esito(await chiama(app, 'GET', '/api/operazioni/999'), 404);
  });

  it("un'operazione con molte righe riporta nell'elenco solo i giocatori; il dettaglio le ha tutte", async () => {
    const d = await dati(app);
    const ids = d.contratti
      .filter((c) => c.fantasquadraId === ZARRO)
      .slice(0, 21)
      .map((c) => c.id);
    const { operazioneId } = await registra(app, '/api/admin/operazioni/svincolo', {
      fantasquadraId: ZARRO,
      contrattoIds: ids,
      data: OGGI,
      clausoleDettagli: null,
    });
    const { corpo } = await pubbliche(app);
    const nellElenco = corpo.operazioni.find((o) => o.id === operazioneId)!;
    expect(nellElenco.righe).toBeNull();
    expect(nellElenco.numeroRighe).toBe(21);
    expect(nellElenco.giocatoreIds).toHaveLength(21);
    expect(nellElenco.movimentiFm).toHaveLength(21);

    const dettaglio: OperazioneApi = await esito(await chiama(app, 'GET', `/api/operazioni/${operazioneId}`));
    expect(dettaglio.righe).toHaveLength(21);
  });
});

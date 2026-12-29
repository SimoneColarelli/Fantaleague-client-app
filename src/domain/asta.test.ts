import { describe, expect, it } from 'vitest';
import { calcolaAggiornamento, type ContrattoAggiornabile, type GiocatoreNoto } from './aggiornamenti';
import { calcolaAsta, proponiAssociazioni, type InputAsta } from './asta';
import { FASCE_PREDEFINITE } from './fasce';
import { chiaveSquadra, leggiFileLeghe, type RigaLeghe } from './fileLeghe';
import { leggiListone, type GiocatoreListone } from './listone';
import { leggiFoglio, leggiTesto, SQUADRE_REALI } from './test/datiReali';
import type { Esito } from './tipi';

function valore<T>(esito: Esito<T>): T {
  if (!esito.ok) throw new Error(`Atteso un esito positivo, errori: ${esito.errori.join(' | ')}`);
  return esito.valore;
}

function errori<T>(esito: Esito<T>): string[] {
  if (esito.ok) throw new Error('Atteso un esito negativo');
  return esito.errori;
}

describe('asta: dati reali del 07/09/2026', () => {
  it('ricostruisce le rose e gli FM dopo l\'asta partendo da 1000 FM', async () => {
    const { righe } = leggiFileLeghe(leggiTesto('file rose inizio stagione post asta 26-27.csv'));
    // Al momento dell'asta erano in Serie A anche i giocatori ora nel foglio «Ceduti».
    const listone = [
      ...leggiListone(await leggiFoglio('listone.xlsx', 'Tutti')).giocatori,
      ...leggiListone(await leggiFoglio('listone.xlsx', 'Ceduti')).giocatori,
    ];
    const associazioni = proponiAssociazioni(
      [...new Set(righe.map((r) => r.squadra))],
      SQUADRE_REALI.map((s) => ({ ...s })),
    );
    expect(Object.keys(associazioni)).toHaveLength(8);

    const r = valore(
      calcolaAsta({
        righe,
        associazioni,
        squadre: SQUADRE_REALI.map((s) => ({ id: s.id, nome: s.nome, fm: 1000 })),
        contrattiAperti: [],
        giocatoriNoti: [],
        listone,
        data: '2026-09-07',
        oggi: '2026-12-14',
        fasce: FASCE_PREDEFINITE,
      }),
    );

    expect(r.acquisti).toHaveLength(280);
    expect(r.giaInRosa).toBe(0);
    // FM residui del data.json attuale (i due scambi di settembre non avevano conguaglio).
    expect(Object.fromEntries(r.spese.map((s) => [s.fantasquadraId, s.fmDopo]))).toEqual({
      1: 6,
      2: 0,
      3: 101,
      4: 0,
      5: 17,
      6: 55,
      7: 1,
      8: 16,
    });
    expect(r.acquisti.every((a) => a.scadenza === '2030-06-30' && a.giocatoreId === null)).toBe(true);
    expect(r.movimentiFm).toHaveLength(280);
  });
});

describe('asta: regole', () => {
  const listone: GiocatoreListone[] = [1, 2, 3, 4, 5, 6].map((id) => ({
    idFantacalcio: id,
    nome: `G${id}`,
    ruolo: 'C',
    ruoli: ['C'],
    squadraSerieA: 'Inter',
    quotazione: id * 2,
  }));
  const squadre = [
    { id: 1, nome: 'Zarro Team', fm: 30 },
    { id: 2, nome: 'Bayern Muten', fm: 30 },
  ];
  const associazioni = { [chiaveSquadra('Zarro Team')]: 1, [chiaveSquadra('Bayern')]: 2 };

  function riga(r: number, squadra: string, id: number, valore: number): RigaLeghe {
    return { riga: r, squadra, idFantacalcio: id, valore };
  }

  function input(extra: Partial<InputAsta>): InputAsta {
    return {
      righe: [],
      associazioni,
      squadre,
      contrattiAperti: [
        { contrattoId: 11, giocatoreId: 101, idFantacalcio: 1, nome: 'G1', fantasquadraId: 1 },
        { contrattoId: 12, giocatoreId: 102, idFantacalcio: 2, nome: 'G2', fantasquadraId: 2 },
        // Fuori dalla Serie A: può mancare dal file.
        { contrattoId: 19, giocatoreId: 109, idFantacalcio: 99, nome: 'Ceduto', fantasquadraId: 2 },
      ],
      giocatoriNoti: [{ giocatoreId: 105, idFantacalcio: 5 }],
      listone,
      data: '2027-02-10',
      oggi: '2027-02-10',
      fasce: FASCE_PREDEFINITE,
      ...extra,
    };
  }

  it('acquista i giocatori nuovi e ignora quelli già della squadra', () => {
    const r = valore(
      calcolaAsta(
        input({
          righe: [riga(2, 'Zarro Team', 1, 9), riga(3, 'Zarro Team', 5, 12), riga(5, 'Bayern', 2, 4), riga(6, 'Bayern', 3, 30)],
        }),
      ),
    );
    expect(r.giaInRosa).toBe(2);
    expect(r.acquisti).toEqual([
      {
        fantasquadraId: 1,
        idFantacalcio: 5,
        giocatoreId: 105,
        nome: 'G5',
        ruolo: 'C',
        ruoli: ['C'],
        squadraSerieA: 'Inter',
        prezzo: 12,
        fascia: 1,
        quotazione: 10,
        dataAcquisto: '2027-02-10',
        scadenza: '2030-06-30',
      },
      expect.objectContaining({ fantasquadraId: 2, idFantacalcio: 3, giocatoreId: null, prezzo: 30 }),
    ]);
    expect(r.spese).toEqual([
      { fantasquadraId: 1, acquisti: 1, spesa: 12, fmPrima: 30, fmDopo: 18 },
      { fantasquadraId: 2, acquisti: 1, spesa: 30, fmPrima: 30, fmDopo: 0 },
    ]);
  });

  it('elenca tutti gli errori e blocca l\'import', () => {
    expect(
      errori(
        calcolaAsta(
          input({
            righe: [
              riga(2, 'Zarro Team', 2, 5), // G2 è del Bayern
              riga(3, 'Zarro Team', 3, 0), // valore 0
              riga(4, 'Zarro Team', 77, 3), // non è nel listone
              riga(5, 'Zarro Team', 4, 31), // troppi FM
              riga(7, 'Bayern', 4, 1), // id ripetuto
              riga(9, 'Squadra X', 6, 1), // squadra non associata
            ],
          }),
        ),
      ),
    ).toEqual([
      'La squadra «Squadra X» del file non è associata a nessuna fantasquadra attiva.',
      'Riga 2: G2 è di Bayern Muten, ma nel file è nel blocco di Zarro Team.',
      'Riga 3: G3 ha valore 0, ma ogni giocatore deve valere almeno 1.',
      "Riga 4: l'id 77 non è nel foglio «Tutti» del listone.",
      "L'id 4 compare più volte nel file (righe 5 e 7).",
      'G1 è di Zarro Team, ma manca dal suo blocco nel file.',
      'FM insufficienti per Zarro Team: ha 30 FM e all\'asta spende 31.',
    ]);
  });

  it('segnala le squadre senza blocco e le associazioni doppie', () => {
    expect(
      errori(
        calcolaAsta(
          input({
            righe: [riga(2, 'Zarro Team', 1, 9), riga(4, 'zarro  team ', 5, 2)],
            associazioni: { [chiaveSquadra('Zarro Team')]: 1 },
          }),
        ),
      ),
    ).toEqual(['Nel file manca il blocco di Bayern Muten.']);
    expect(
      errori(
        calcolaAsta(
          input({
            righe: [riga(2, 'Zarro Team', 1, 9), riga(4, 'Bayern', 2, 2)],
            associazioni: { [chiaveSquadra('Zarro Team')]: 1, [chiaveSquadra('Bayern')]: 1 },
          }),
        ),
      ),
    ).toEqual([
      'Le squadre «Zarro Team» e «Bayern» del file sono associate entrambe a Zarro Team.',
      'Nel file manca il blocco di Bayern Muten.',
    ]);
  });

  it('propone le associazioni per nome su Leghe o per nome', () => {
    expect(
      proponiAssociazioni(['curatta', 'Zarro Team ', 'Sconosciuta'], [
        { id: 1, nome: 'Zarro Team', nomeLeghe: null },
        { id: 8, nome: 'U.S. Cremonegre', nomeLeghe: 'Curatta' },
      ]),
    ).toEqual({ curatta: 8, 'zarro team': 1 });
  });
});

describe('aggiornamenti dal listone', () => {
  const giocatori: GiocatoreNoto[] = [
    { giocatoreId: 1, idFantacalcio: 10, nome: 'Presente', ruolo: 'C', ruoli: ['M'], squadraSerieA: 'Inter', inSerieA: true },
    { giocatoreId: 2, idFantacalcio: 20, nome: 'In prestito', ruolo: 'D', ruoli: ['Dc'], squadraSerieA: 'Roma', inSerieA: true },
    { giocatoreId: 3, idFantacalcio: 30, nome: 'Assente', ruolo: 'A', ruoli: ['Pc'], squadraSerieA: 'Lazio', inSerieA: true },
  ];
  const contratti: ContrattoAggiornabile[] = [
    { contrattoId: 1, giocatoreId: 1, idFantacalcio: 10, nome: 'Presente', prezzo: 40, dq: 0, quotazione: 10, valoreSvincolo: 40, inPrestito: false },
    { contrattoId: 2, giocatoreId: 2, idFantacalcio: 20, nome: 'In prestito', prezzo: 40, dq: 0, quotazione: 10, valoreSvincolo: 40, inPrestito: true },
    { contrattoId: 3, giocatoreId: 3, idFantacalcio: 30, nome: 'Assente', prezzo: 40, dq: 0, quotazione: 10, valoreSvincolo: 40, inPrestito: false },
  ];
  const listone: GiocatoreListone[] = [
    { idFantacalcio: 10, nome: 'Presente', ruolo: 'C', ruoli: ['M', 'C'], squadraSerieA: 'Inter', quotazione: 12 },
    { idFantacalcio: 20, nome: 'In prestito', ruolo: 'D', ruoli: ['Dc'], squadraSerieA: 'Roma', quotazione: 12 },
    { idFantacalcio: 99, nome: 'Altro', ruolo: 'P', ruoli: ['Por'], squadraSerieA: 'Milan', quotazione: 1 },
  ];
  const base = { giocatori, contratti, listone, fasce: FASCE_PREDEFINITE };

  it('totale: Serie A, quotazioni e, per chi non è in prestito, dq e valore', () => {
    const r = valore(calcolaAggiornamento({ ...base, tipo: 'totale' }));
    expect(r.contratti).toEqual([
      {
        contrattoId: 1,
        giocatoreId: 1,
        nome: 'Presente',
        prima: { quotazione: 10, dq: 0, valoreSvincolo: 40 },
        dopo: { quotazione: 12, dq: 2, valoreSvincolo: 79 },
      },
      {
        contrattoId: 2,
        giocatoreId: 2,
        nome: 'In prestito',
        prima: { quotazione: 10, dq: 0, valoreSvincolo: 40 },
        dopo: { quotazione: 12, dq: 0, valoreSvincolo: 40 },
      },
    ]);
    expect(r.giocatori.map((g) => [g.giocatoreId, g.dopo.inSerieA, g.dopo.ruoli])).toEqual([
      [1, true, ['M', 'C']],
      [3, false, ['Pc']],
    ]);
    expect(r.nonTrovati).toEqual([3]);
  });

  it('quotazioni e Serie A: dq e valore restano fermi', () => {
    const r = valore(calcolaAggiornamento({ ...base, tipo: 'quotazioni' }));
    expect(r.contratti.map((c) => c.dopo)).toEqual([
      { quotazione: 12, dq: 0, valoreSvincolo: 40 },
      { quotazione: 12, dq: 0, valoreSvincolo: 40 },
    ]);
  });

  it('solo Serie A: nessun contratto cambia', () => {
    const r = valore(calcolaAggiornamento({ ...base, tipo: 'serie_a' }));
    expect(r.contratti).toEqual([]);
    expect(r.giocatori).toHaveLength(2);
  });

  it('tra i non trovati c’è anche chi era già fuori dalla Serie A, che non cambia', () => {
    const giaFuori = giocatori.map((g) => (g.giocatoreId === 3 ? { ...g, inSerieA: false } : g));
    for (const tipo of ['totale', 'quotazioni', 'serie_a'] as const) {
      const r = valore(calcolaAggiornamento({ ...base, giocatori: giaFuori, tipo }));
      expect(r.nonTrovati).toEqual([3]);
      expect(r.giocatori.map((g) => g.giocatoreId)).toEqual([1]);
    }
  });

  it('tutti i tipi aggiornano ruolo e ruoli Mantra e segnalano i cambi di chi ha un contratto', () => {
    const cambiati: GiocatoreListone[] = [
      { ...listone[0]!, ruolo: 'A', ruoli: ['Pc'] },
      { ...listone[1]!, ruolo: 'C', ruoli: ['Dc'] },
      listone[2]!,
    ];
    // L'ultimo non ha contratto: si aggiorna, ma non si segnala.
    const senzaContratto: GiocatoreNoto = {
      ...giocatori[2]!,
      giocatoreId: 4,
      idFantacalcio: 99,
      ruolo: 'D',
      nome: 'Altro',
    };
    for (const tipo of ['totale', 'quotazioni', 'serie_a'] as const) {
      const esito = calcolaAggiornamento({
        ...base,
        tipo,
        listone: cambiati,
        giocatori: [...giocatori, senzaContratto],
      });
      expect(esito.ok && esito.valore.giocatori.map((g) => [g.giocatoreId, g.dopo.ruolo, g.dopo.ruoli])).toEqual([
        [1, 'A', ['Pc']],
        [2, 'C', ['Dc']],
        [3, 'A', ['Pc']],
        [4, 'P', ['Por']],
      ]);
      expect(esito.ok && esito.avvisi.slice(1)).toEqual([
        'Cambia il ruolo di 2 giocatori: In prestito D → C, Presente C → A.',
        'Cambiano i ruoli Mantra di 1 giocatore: Presente M → Pc.',
      ]);
    }
  });

  it('avvisa se troppi giocatori escono dalla Serie A e rifiuta un listone vuoto', () => {
    const esito = calcolaAggiornamento({ ...base, tipo: 'serie_a' });
    expect(esito.ok && esito.avvisi).toEqual([
      '1 giocatori con contratto risultano fuori dalla Serie A: controlla di aver caricato il listone giusto (foglio «Tutti»).',
      'Cambiano i ruoli Mantra di 1 giocatore: Presente M → M/C.',
    ]);
    expect(errori(calcolaAggiornamento({ ...base, tipo: 'totale', listone: [] }))).toEqual([
      'Il listone non contiene giocatori.',
    ]);
  });
});

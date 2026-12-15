import { describe, expect, it } from 'vitest';
import { FASCE_PREDEFINITE } from './fasce';
import { calcolaMovimentoFm } from './movimenti';
import { calcolaScambioPrestiti, prestitiScaduti } from './prestiti';
import { calcolaProlungamento, costoProlungamento } from './prolungamento';
import { contrattiScaduti } from './scadenze';
import { calcolaScambioDefinitivo, ripartisciTotale, type InputScambioDefinitivo } from './scambio';
import { calcolaSvincolo } from './svincolo';
import { contratto, OGGI, squadra } from './test/fixture';
import type { Esito } from './tipi';

function valore<T>(esito: Esito<T>): T {
  if (!esito.ok) throw new Error(`Atteso un esito positivo, errori: ${esito.errori.join(' | ')}`);
  return esito.valore;
}

function errori<T>(esito: Esito<T>): string[] {
  if (esito.ok) throw new Error('Atteso un esito negativo');
  return esito.errori;
}

describe('scambio definitivo: dati reali', () => {
  it('17/09/2026, Bayern Muten ↔ U.S. Cremonegre', () => {
    const bayern = squadra(2, 'Bayern Muten', 0);
    const cremonegre = squadra(8, 'U.S. Cremonegre', 16);
    const kessie = contratto({ nome: 'Kessié', fantasquadraId: 2, prezzo: 16, quotazione: 11 });
    const mina = contratto({ nome: 'Mina', fantasquadraId: 2, prezzo: 3, quotazione: 7 });
    const lauriente = contratto({ nome: 'Laurienté', fantasquadraId: 8, prezzo: 56, quotazione: 16 });
    const vitinha = contratto({ nome: 'Vitinha O.', fantasquadraId: 8, prezzo: 2, quotazione: 8 });

    const r = valore(
      calcolaScambioDefinitivo({
        squadraA: bayern,
        squadraB: cremonegre,
        cedutiDaA: [kessie, mina].map((c) => ({ contratto: c, quotazione: c.quotazione })),
        cedutiDaB: [lauriente, vitinha].map((c) => ({ contratto: c, quotazione: c.quotazione })),
        conguaglio: null,
        data: '2026-09-17',
        oggi: '2026-09-17',
        fasce: FASCE_PREDEFINITE,
      }),
    );

    expect(r.totali).toEqual([
      { fantasquadraId: 2, totale: 19 },
      { fantasquadraId: 8, totale: 58 },
    ]);
    expect(r.acquisti.map((a) => [a.nome, a.aFantasquadraId, a.prezzo, a.fascia])).toEqual([
      ['Laurienté', 2, 13, 1],
      ['Vitinha O.', 2, 6, 1],
      ['Kessié', 8, 35, 1],
      ['Mina', 8, 23, 1],
    ]);
    expect(r.acquisti[0]).toMatchObject({
      quotazione: 16,
      dataAcquisto: '2026-09-17',
      scadenza: '2030-06-30',
      convocato: false,
      riscatto: false,
      daFantasquadraId: 8,
      contrattoCedutoId: lauriente.contrattoId,
    });
    expect(r.movimentiFm).toEqual([]);
  });

  it('29/09/2026, Zarro Team ↔ DeLorean FC', () => {
    const zarro = squadra(1, 'Zarro Team', 6);
    const delorean = squadra(3, 'DeLorean FC', 101);
    const stankovic = contratto({ nome: 'Stankovic F.', fantasquadraId: 1, prezzo: 2 });
    const santos = contratto({ nome: 'Santos A.', fantasquadraId: 3, prezzo: 1 });

    const r = valore(
      calcolaScambioDefinitivo({
        squadraA: zarro,
        squadraB: delorean,
        cedutiDaA: [{ contratto: stankovic, quotazione: 1 }],
        cedutiDaB: [{ contratto: santos, quotazione: 1 }],
        conguaglio: null,
        data: '2026-09-29',
        oggi: OGGI,
        fasce: FASCE_PREDEFINITE,
      }),
    );
    expect(r.acquisti.map((a) => [a.nome, a.aFantasquadraId, a.prezzo])).toEqual([
      ['Santos A.', 1, 2],
      ['Stankovic F.', 3, 1],
    ]);
  });
});

describe('scambio definitivo: regole', () => {
  const a = squadra(1, 'Zarro Team', 50);
  const b = squadra(2, 'Bayern Muten', 30);

  function input(extra: Partial<InputScambioDefinitivo>): InputScambioDefinitivo {
    return {
      squadraA: a,
      squadraB: b,
      cedutiDaA: [],
      cedutiDaB: [],
      conguaglio: null,
      data: OGGI,
      oggi: OGGI,
      fasce: FASCE_PREDEFINITE,
      ...extra,
    };
  }

  it('con il conguaglio il totale di chi paga cresce', () => {
    const x = contratto({ nome: 'X', fantasquadraId: 1, prezzo: 20 });
    const y = contratto({ nome: 'Y', fantasquadraId: 2, prezzo: 10 });
    const r = valore(
      calcolaScambioDefinitivo(
        input({
          cedutiDaA: [{ contratto: x, quotazione: 5 }],
          cedutiDaB: [{ contratto: y, quotazione: 5 }],
          conguaglio: { importo: 15, pagatoDa: 2 },
        }),
      ),
    );
    // A riceve Y pagando con X (20); B riceve X pagando con Y (10) + conguaglio (15).
    expect(r.totali).toEqual([
      { fantasquadraId: 1, totale: 20 },
      { fantasquadraId: 2, totale: 25 },
    ]);
    expect(r.movimentiFm).toEqual([
      { fantasquadraId: 2, importo: -15, causale: 'Conguaglio dello scambio' },
      { fantasquadraId: 1, importo: 15, causale: 'Conguaglio dello scambio' },
    ]);
  });

  it('se cede solo una squadra, l\'altra paga più della somma dei valori che riceve', () => {
    const x = contratto({ nome: 'X', fantasquadraId: 1, prezzo: 20 });
    const ceduti = [{ contratto: x, quotazione: 5 }];

    expect(errori(calcolaScambioDefinitivo(input({ cedutiDaA: ceduti })))).toEqual([
      'Cede giocatori solo Zarro Team: Bayern Muten deve pagare un conguaglio maggiore di 20 FM, la somma dei valori di svincolo dei giocatori che riceve.',
    ]);
    expect(
      calcolaScambioDefinitivo(input({ cedutiDaA: ceduti, conguaglio: { importo: 20, pagatoDa: 2 } })).ok,
    ).toBe(false);
    // Il conguaglio pagato da chi cede non conta.
    expect(
      calcolaScambioDefinitivo(input({ cedutiDaA: ceduti, conguaglio: { importo: 25, pagatoDa: 1 } })).ok,
    ).toBe(false);

    const r = valore(calcolaScambioDefinitivo(input({ cedutiDaA: ceduti, conguaglio: { importo: 21, pagatoDa: 2 } })));
    expect(r.acquisti.map((x) => [x.nome, x.aFantasquadraId, x.prezzo])).toEqual([['X', 2, 21]]);
  });

  it('blocca il conguaglio che porta gli FM sotto zero', () => {
    const x = contratto({ nome: 'X', fantasquadraId: 1, prezzo: 20 });
    expect(
      errori(
        calcolaScambioDefinitivo(
          input({ cedutiDaA: [{ contratto: x, quotazione: 5 }], conguaglio: { importo: 31, pagatoDa: 2 } }),
        ),
      ),
    ).toEqual(['FM insufficienti per Bayern Muten: ha 30 FM e il conguaglio è di 31.']);
  });

  it('ogni prezzo vale almeno 1', () => {
    const x = contratto({ nome: 'X', fantasquadraId: 1, prezzo: 1 });
    const ricevuti = [1, 1, 30].map((q, i) => ({
      contratto: contratto({ nome: `R${i}`, fantasquadraId: 2, prezzo: 5 }),
      quotazione: q,
    }));
    const r = valore(calcolaScambioDefinitivo(input({ cedutiDaA: [{ contratto: x, quotazione: 1 }], cedutiDaB: ricevuti })));
    expect(r.acquisti.filter((x) => x.aFantasquadraId === 1).map((x) => x.prezzo)).toEqual([1, 1, 1]);
    expect(ripartisciTotale(1, [1, 1, 30])).toEqual([1, 1, 1]);
  });

  it('controlla squadre, giocatori, proprietà, quotazioni e data', () => {
    const x = contratto({ nome: 'X', fantasquadraId: 2 });
    expect(errori(calcolaScambioDefinitivo(input({ squadraB: a })))).toEqual([
      'Le due squadre devono essere diverse.',
      'Seleziona almeno un giocatore.',
    ]);
    expect(
      errori(
        calcolaScambioDefinitivo(
          input({
            cedutiDaA: [{ contratto: x, quotazione: 0 }],
            cedutiDaB: [{ contratto: x, quotazione: 3 }],
            data: '2027-01-01',
          }),
        ),
      ),
    ).toEqual([
      "La data dell'operazione non può essere futura.",
      'X è selezionato più di una volta.',
      'X non è di Zarro Team.',
      'La quotazione di X deve essere un numero intero maggiore di zero.',
    ]);
  });

  it('non si cede un giocatore in prestito a un\'altra squadra', () => {
    const x = contratto({
      nome: 'X',
      fantasquadraId: 1,
      prestito: { fantasquadraId: 3, dataInizio: '2026-10-01', dataFine: '2027-06-30' },
    });
    const y = contratto({ nome: 'Y', fantasquadraId: 2 });
    expect(
      errori(
        calcolaScambioDefinitivo(
          input({ cedutiDaA: [{ contratto: x, quotazione: 5 }], cedutiDaB: [{ contratto: y, quotazione: 5 }] }),
        ),
      ),
    ).toEqual(['X è in prestito: può essere ceduto solo alla squadra che lo ha in prestito, con il riscatto.']);
  });

  it('riscatto: il giocatore in prestito alla squadra che lo acquista resta convocato', () => {
    const x = contratto({
      nome: 'X',
      fantasquadraId: 1,
      prezzo: 30,
      convocato: true,
      prestito: { fantasquadraId: 2, dataInizio: '2026-10-01', dataFine: '2027-06-30' },
    });
    const r = valore(
      calcolaScambioDefinitivo(
        input({ cedutiDaA: [{ contratto: x, quotazione: 5 }], conguaglio: { importo: 31, pagatoDa: 2 }, squadraB: squadra(2, 'Bayern Muten', 40) }),
      ),
    );
    expect(r.acquisti).toEqual([
      expect.objectContaining({ nome: 'X', aFantasquadraId: 2, prezzo: 31, riscatto: true, convocato: true }),
    ]);
  });

  it('un prestito già finito non blocca la cessione', () => {
    const x = contratto({
      nome: 'X',
      fantasquadraId: 1,
      convocato: true,
      prestito: { fantasquadraId: 3, dataInizio: '2026-09-10', dataFine: '2026-12-01' },
    });
    const y = contratto({ nome: 'Y', fantasquadraId: 2 });
    const r = valore(
      calcolaScambioDefinitivo(
        input({ cedutiDaA: [{ contratto: x, quotazione: 5 }], cedutiDaB: [{ contratto: y, quotazione: 5 }] }),
      ),
    );
    expect(r.acquisti.find((a) => a.nome === 'X')).toMatchObject({ riscatto: false, convocato: false });
  });
});

describe('scambio di prestiti', () => {
  const a = squadra(1, 'Zarro Team', 50);
  const b = squadra(2, 'Bayern Muten', 3);
  const x = contratto({ nome: 'X', fantasquadraId: 1, scadenza: '2030-06-30' });

  it('apre il prestito dalla data dell\'operazione alla data di fine', () => {
    const r = valore(
      calcolaScambioPrestiti({
        squadraA: a,
        squadraB: b,
        prestatiDaA: [{ contratto: x, dataFine: '2027-06-30' }],
        prestatiDaB: [],
        pagamento: { importo: 3, pagatoDa: 2 },
        data: OGGI,
        oggi: OGGI,
      }),
    );
    expect(r.prestiti).toEqual([
      {
        contrattoId: x.contrattoId,
        giocatoreId: x.giocatoreId,
        nome: 'X',
        daFantasquadraId: 1,
        aFantasquadraId: 2,
        dataInizio: OGGI,
        dataFine: '2027-06-30',
      },
    ]);
    expect(r.movimentiFm).toEqual([
      { fantasquadraId: 2, importo: -3, causale: 'Pagamento per i prestiti' },
      { fantasquadraId: 1, importo: 3, causale: 'Pagamento per i prestiti' },
    ]);
  });

  it('controlla date, prestiti in corso, proprietà e FM', () => {
    const giaInPrestito = contratto({
      nome: 'Y',
      fantasquadraId: 1,
      prestito: { fantasquadraId: 3, dataInizio: '2026-10-01', dataFine: '2027-06-30' },
    });
    const altrui = contratto({ nome: 'Z', fantasquadraId: 3 });
    expect(
      errori(
        calcolaScambioPrestiti({
          squadraA: a,
          squadraB: b,
          prestatiDaA: [
            { contratto: x, dataFine: OGGI },
            { contratto: giaInPrestito, dataFine: '2031-06-30' },
            { contratto: altrui, dataFine: '2027-02-30' },
          ],
          prestatiDaB: [],
          pagamento: { importo: 4, pagatoDa: 2 },
          data: OGGI,
          oggi: OGGI,
        }),
      ),
    ).toEqual([
      "Il prestito di X deve finire dopo la data dell'operazione.",
      'Y è già in prestito.',
      'Il prestito di Y non può finire dopo la scadenza del contratto (30/06/2030).',
      'Z non è di Zarro Team.',
      'La data di fine del prestito di Z non è valida.',
      'FM insufficienti per Bayern Muten: ha 3 FM e il pagamento è di 4.',
    ]);
  });

  it('trova i prestiti da chiudere', () => {
    const prestiti = [
      { id: 1, dataFine: '2026-12-13' },
      { id: 2, dataFine: OGGI },
    ];
    expect(prestitiScaduti(prestiti, OGGI)).toEqual([{ id: 1, dataFine: '2026-12-13' }]);
  });
});

describe('svincolo', () => {
  const s = squadra(1, 'Zarro Team', 6);

  it('accredita il valore di svincolo', () => {
    const x = contratto({ nome: 'X', fantasquadraId: 1, prezzo: 40, valoreSvincolo: 79 });
    const r = valore(calcolaSvincolo({ squadra: s, contratti: [x], data: OGGI, oggi: OGGI }));
    expect(r.svincolati).toEqual([{ contrattoId: x.contrattoId, giocatoreId: x.giocatoreId, nome: 'X', valoreSvincolo: 79 }]);
    expect(r.movimentiFm).toEqual([{ fantasquadraId: 1, importo: 79, causale: 'Svincolo di X' }]);
  });

  it('blocca i giocatori in prestito e quelli di altre squadre', () => {
    const inPrestito = contratto({
      nome: 'X',
      fantasquadraId: 1,
      prestito: { fantasquadraId: 2, dataInizio: '2026-10-01', dataFine: '2027-06-30' },
    });
    const altrui = contratto({ nome: 'Y', fantasquadraId: 2 });
    expect(errori(calcolaSvincolo({ squadra: s, contratti: [inPrestito, altrui], data: OGGI, oggi: OGGI }))).toEqual([
      'X è in prestito: non può essere svincolato.',
      'Y non è di Zarro Team.',
    ]);
    expect(errori(calcolaSvincolo({ squadra: s, contratti: [], data: OGGI, oggi: OGGI }))).toEqual([
      'Seleziona almeno un giocatore.',
    ]);
  });
});

describe('prolungamento', () => {
  it('costa il 35% per gli acquisti estivi e il 30% per gli invernali', () => {
    expect(costoProlungamento(56, '2026-09-07')).toEqual({ percentuale: 35, costo: 20 });
    expect(costoProlungamento(13, '2027-01-20')).toEqual({ percentuale: 30, costo: 4 });
    expect(costoProlungamento(30, '2026-09-07')).toEqual({ percentuale: 35, costo: 11 });
  });

  const contrattoBase = {
    contrattoId: 1,
    nome: 'Laurienté',
    fantasquadraId: 2,
    prezzo: 56,
    dataAcquisto: '2026-09-07',
    scadenza: '2030-06-30',
    prolungato: false,
    prolungabile: true,
  };

  it('sposta la scadenza di un anno e scala gli FM', () => {
    const r = valore(calcolaProlungamento(squadra(2, 'Bayern Muten', 20), contrattoBase));
    expect(r).toEqual({
      percentuale: 35,
      costo: 20,
      nuovaScadenza: '2031-06-30',
      movimentiFm: [{ fantasquadraId: 2, importo: -20, causale: 'Prolungamento di Laurienté' }],
    });
  });

  it('una sola volta, solo se prolungabile e con FM sufficienti', () => {
    const s = squadra(2, 'Bayern Muten', 19);
    expect(errori(calcolaProlungamento(s, { ...contrattoBase, prolungato: true }))).toEqual([
      'Il contratto di Laurienté è già stato prolungato: si può fare una sola volta.',
      'FM insufficienti per Bayern Muten: ha 19 FM e il prolungamento costa 20.',
    ]);
    expect(errori(calcolaProlungamento(squadra(2, 'Bayern Muten', 50), { ...contrattoBase, prolungabile: false }))).toEqual([
      'I prolungamenti per il contratto di Laurienté sono chiusi.',
    ]);
  });
});

describe('movimenti FM manuali e scadenze', () => {
  it('possono portare gli FM sotto zero, con un avviso', () => {
    const esito = calcolaMovimentoFm({
      squadra: squadra(1, 'Zarro Team', 6),
      importo: -10,
      etichetta: ' Multa ritardo formazione ',
      data: OGGI,
      oggi: OGGI,
    });
    expect(esito).toEqual({
      ok: true,
      valore: {
        movimentiFm: [{ fantasquadraId: 1, importo: -10, causale: 'Multa ritardo formazione' }],
        fmDopo: -4,
      },
      avvisi: ['Gli FM di Zarro Team diventano negativi: -4.'],
    });
  });

  it('richiedono importo ed etichetta', () => {
    expect(
      errori(calcolaMovimentoFm({ squadra: squadra(1, 'Zarro Team'), importo: 0, etichetta: ' ', data: OGGI, oggi: OGGI })),
    ).toEqual(["L'importo deve essere un numero intero diverso da zero.", "L'etichetta è obbligatoria."]);
  });

  it('trova i contratti scaduti: il 30/06 il contratto è ancora valido', () => {
    const contratti = [
      { id: 1, scadenza: '2030-06-30' },
      { id: 2, scadenza: '2026-06-30' },
    ];
    expect(contrattiScaduti(contratti, OGGI)).toEqual([{ id: 2, scadenza: '2026-06-30' }]);
    expect(contrattiScaduti(contratti, '2030-06-30')).toEqual([{ id: 2, scadenza: '2026-06-30' }]);
    expect(contrattiScaduti(contratti, '2030-07-01')).toEqual(contratti);
  });
});

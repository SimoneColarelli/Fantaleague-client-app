import { describe, expect, it } from 'vitest';
import { descriviCambi, verificaCambioConvocato } from './convocazioni';
import { scostamento, statisticheLega } from './lega';
import {
  avvisiRosa,
  isConvocato,
  isPrestitoAttivo,
  riepilogoRosa,
  squadraDellaLista,
  squadraInRosa,
  type ContrattoRosa,
} from './rosa';
import { PARAMETRI_PREDEFINITI, type Ruolo } from './tipi';

const OGGI = '2026-12-14';

function c(
  fantasquadraId: number,
  ruolo: Ruolo,
  extra: Partial<ContrattoRosa> = {},
): ContrattoRosa {
  return {
    giocatoreId: Math.floor(Math.random() * 1e9),
    fantasquadraId,
    ruolo,
    inSerieA: true,
    convocato: true,
    valoreSvincolo: 10,
    prestito: null,
    ...extra,
  };
}

describe('prestito attivo', () => {
  const prestito = { fantasquadraId: 2, dataInizio: '2026-10-01', dataFine: '2027-06-30' };

  it('vale da data_inizio a data_fine, estremi compresi', () => {
    expect(isPrestitoAttivo(prestito, '2026-10-01')).toBe(true);
    expect(isPrestitoAttivo(prestito, '2027-06-30')).toBe(true);
    expect(isPrestitoAttivo(prestito, '2026-09-30')).toBe(false);
    expect(isPrestitoAttivo(prestito, '2027-07-01')).toBe(false);
    expect(isPrestitoAttivo(null, OGGI)).toBe(false);
  });

  it('sposta il giocatore nella lista della squadra che lo riceve', () => {
    const inPrestito = c(1, 'C', { prestito });
    expect(squadraDellaLista(inPrestito, OGGI)).toBe(2);
    expect(squadraInRosa(inPrestito, OGGI)).toBe(2);
    // A prestito finito torna nella lista della proprietaria.
    expect(squadraDellaLista(inPrestito, '2027-07-01')).toBe(1);
  });

  it('a prestito finito per data il giocatore torna non convocato, anche se il database non l\'ha ancora chiuso', () => {
    const convocatoInPrestito = c(1, 'C', { prestito, convocato: true });
    expect(isConvocato(convocatoInPrestito, '2027-06-30')).toBe(true);
    expect(isConvocato(convocatoInPrestito, '2027-07-01')).toBe(false);
    expect(riepilogoRosa(2, [convocatoInPrestito], '2027-06-30')).toMatchObject({ rosa: 1, convocati: 1 });
    expect(riepilogoRosa(1, [convocatoInPrestito], '2027-07-01')).toMatchObject({ rosa: 1, convocati: 0 });
  });

  it('fuori dalla Serie A il giocatore non è in nessuna rosa, ma resta nella lista', () => {
    const fuori = c(1, 'C', { inSerieA: false });
    expect(squadraInRosa(fuori, OGGI)).toBeNull();
    expect(squadraDellaLista(fuori, OGGI)).toBe(1);
  });
});

describe('riepilogo della rosa', () => {
  const prestitoVerso2 = { fantasquadraId: 2, dataInizio: '2026-10-01', dataFine: '2027-06-30' };
  const prestitoVerso1 = { fantasquadraId: 1, dataInizio: '2026-10-01', dataFine: '2027-06-30' };
  const contratti = [
    c(1, 'P'),
    c(1, 'P', { convocato: false }),
    c(1, 'D', { valoreSvincolo: 50 }),
    c(1, 'C', { valoreSvincolo: 30, prestito: prestitoVerso2 }), // in prestito alla squadra 2
    c(1, 'A', { valoreSvincolo: 7, inSerieA: false }), // fuori Serie A
    c(2, 'A', { valoreSvincolo: 99, prestito: prestitoVerso1 }), // della squadra 2, in prestito alla 1
    c(2, 'D'),
  ];

  it('conta rosa, convocati, portieri e valore', () => {
    expect(riepilogoRosa(1, contratti, OGGI)).toEqual({
      rosa: 4, // P, P, D e l'attaccante preso in prestito
      convocati: 3,
      portieriRosa: 2,
      portieriConvocati: 1,
      valoreRosa: 10 + 10 + 50 + 30 + 7, // compresi prestito altrove e fuori Serie A
      inPrestitoAltrove: 1,
      inPrestitoDaAltri: 1,
      fuoriSerieA: 1,
    });
    expect(riepilogoRosa(2, contratti, OGGI)).toMatchObject({ rosa: 2, valoreRosa: 109 });
  });

  it('dà gli avvisi solo a mercato chiuso', () => {
    const r = riepilogoRosa(1, contratti, OGGI);
    expect(avvisiRosa(r, PARAMETRI_PREDEFINITI, true)).toEqual([]);
    expect(avvisiRosa(r, PARAMETRI_PREDEFINITI, false)).toEqual([
      'Rosa sotto il minimo: 4 giocatori su 23.',
      'Convocati sotto il minimo: 3 su 23.',
      'Portieri convocati sotto il minimo: 1 su 2.',
    ]);
  });

  it('avvisa anche quando si supera il massimo', () => {
    const r = { rosa: 36, convocati: 31, portieriRosa: 3, portieriConvocati: 2, valoreRosa: 0, inPrestitoAltrove: 0, inPrestitoDaAltri: 0, fuoriSerieA: 0 };
    expect(avvisiRosa(r, PARAMETRI_PREDEFINITI, false)).toEqual([
      'Rosa sopra il massimo: 36 giocatori su 35.',
      'Convocati sopra il massimo: 31 su 30.',
    ]);
  });
});

describe('cambi dei convocati', () => {
  const base = {
    nomeGiocatore: 'Kessié',
    convocabile: true,
    mercatoAperto: false,
    cambiUsati: 0,
    maxCambi: 2,
  };

  it('a mercato chiuso ogni ingresso conta, fino al massimo', () => {
    expect(verificaCambioConvocato({ ...base, azione: 'entrata' })).toEqual({
      ok: true,
      valore: { conteggiato: true },
      avvisi: [],
    });
    expect(verificaCambioConvocato({ ...base, azione: 'entrata', cambiUsati: 2 })).toEqual({
      ok: false,
      errori: ['Limite di cambi raggiunto: 2 su 2 in questo periodo.'],
    });
  });

  it('le uscite sono sempre libere', () => {
    expect(verificaCambioConvocato({ ...base, azione: 'uscita', cambiUsati: 2 })).toMatchObject({
      ok: true,
      valore: { conteggiato: false },
    });
  });

  it('a mercato aperto i cambi sono liberi', () => {
    expect(verificaCambioConvocato({ ...base, azione: 'entrata', mercatoAperto: true, cambiUsati: 9 })).toMatchObject({
      ok: true,
      valore: { conteggiato: false },
    });
  });

  it('si convoca solo chi è in rosa', () => {
    expect(verificaCambioConvocato({ ...base, azione: 'entrata', convocabile: false })).toEqual({
      ok: false,
      errori: ['Kessié non è in rosa: non può essere convocato.'],
    });
  });

  it('descrive il contatore', () => {
    expect(descriviCambi(false, 1, 2)).toBe('Cambi convocati 1 / 2');
    expect(descriviCambi(true, 1, 2)).toBe('Mercato aperto: cambi liberi');
  });
});

describe('medie di lega', () => {
  it('calcola patrimonio, medie (compresa la squadra stessa) e scostamenti', () => {
    const s = statisticheLega([
      { id: 1, fm: 100, valoreRosa: 900 },
      { id: 2, fm: 0, valoreRosa: 1100 },
    ]);
    expect(s.medie).toEqual({ fm: 50, valoreRosa: 1000, patrimonio: 1050 });
    expect(s.squadre[0]).toEqual({
      id: 1,
      valori: { fm: 100, valoreRosa: 900, patrimonio: 1000 },
      scostamenti: { fm: 100, valoreRosa: -10, patrimonio: (-50 / 1050) * 100 },
    });
  });

  it('con media zero lo scostamento è zero', () => {
    expect(scostamento(5, 0)).toBe(0);
  });
});

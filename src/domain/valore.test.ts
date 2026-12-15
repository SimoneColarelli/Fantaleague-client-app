import { describe, expect, it } from 'vitest';
import { FASCE_PREDEFINITE, fasciaDi, numeroFascia, validaFasce } from './fasce';
import { dividiArrotondando, percentualeArrotondata } from './numeri';
import type { Fascia } from './tipi';
import { normalizzaQuotazione, ricalcolaValore, simulaValore, valoreSvincolo } from './valore';

describe('valoreSvincolo (port della funzione Java)', () => {
  it.each([
    [40, 2, 79],
    [190, 5, 234],
    [1, 1, 22],
    [520, 5, 535],
    [520, -1, 498],
    [520, -2, 477],
    [45, -20, 1],
  ])('prezzo %i con dq %i vale %i', (prezzo, dq, atteso) => {
    expect(valoreSvincolo(prezzo, dq, FASCE_PREDEFINITE)).toBe(atteso);
  });

  it('con dq 0 il valore è il prezzo', () => {
    expect(valoreSvincolo(73, 0, FASCE_PREDEFINITE)).toBe(73);
  });

  it('con dq positivo usa la fascia del valore corrente a ogni passo', () => {
    // 45 (f1, +21,5) → 66 (f2, +18) → 84 (f2, +18) → 102.
    expect(valoreSvincolo(45, 3, FASCE_PREDEFINITE)).toBe(102);
  });

  it('con dq negativo usa una sola volta la fascia del prezzo', () => {
    // 105 è in fascia 3 (−12): 105 − 12 × 2 = 81, anche se 93 è già in fascia 2.
    expect(valoreSvincolo(105, -2, FASCE_PREDEFINITE)).toBe(81);
  });

  it('tronca verso lo zero come il cast (int) di Java', () => {
    // 400 − 21,5 × 3 = 335,5 → 335.
    expect(valoreSvincolo(400, -3, FASCE_PREDEFINITE)).toBe(335);
  });

  it('resta esatto con dq decimali che in virgola mobile sbaglierebbero', () => {
    const fasce: Fascia[] = [{ numero: 1, valoreMin: 1, valoreMax: null, dqPiu: 0.7, dqMeno: -1.1 }];
    // In virgola mobile 1,1 × 10 = 11,000000000000002 e 100 − 11,000…2 → 88.
    expect(valoreSvincolo(100, -10, fasce)).toBe(89);
    // 0,7 × 3 passi: 100,7 → 100; il valore non cresce mai oltre la parte intera.
    expect(valoreSvincolo(100, 3, fasce)).toBe(100);
  });

  it('rifiuta prezzi o dq non interi', () => {
    expect(() => valoreSvincolo(10.5, 1, FASCE_PREDEFINITE)).toThrow();
    expect(() => valoreSvincolo(10, 0.5, FASCE_PREDEFINITE)).toThrow();
  });
});

describe('ricalcolo con una nuova quotazione', () => {
  it('somma la variazione di quotazione al dq e ricalcola dal prezzo', () => {
    // Esempio del regolamento (David): prezzo 520, dq +5 → 535, poi dq −2 → 477.
    const conDqPiu5 = ricalcolaValore({ prezzo: 520, dq: 0, quotazione: 20 }, 25, FASCE_PREDEFINITE);
    expect(conDqPiu5).toEqual({ dq: 5, valoreSvincolo: 535 });
    const conDqMeno2 = ricalcolaValore({ prezzo: 520, dq: 5, quotazione: 25 }, 18, FASCE_PREDEFINITE);
    expect(conDqMeno2).toEqual({ dq: -2, valoreSvincolo: 477 });
  });

  it('il simulatore lascia fermo il valore dei giocatori in prestito', () => {
    const c = { prezzo: 40, dq: 0, quotazione: 10, valoreSvincolo: 40 };
    expect(simulaValore({ ...c, inPrestito: false }, 12, FASCE_PREDEFINITE)).toEqual({
      dq: 2,
      valoreSvincolo: 79,
      bloccatoDalPrestito: false,
    });
    expect(simulaValore({ ...c, inPrestito: true }, 12, FASCE_PREDEFINITE)).toEqual({
      dq: 0,
      valoreSvincolo: 40,
      bloccatoDalPrestito: true,
    });
  });

  it('una quotazione vuota o pari a 0 vale 1', () => {
    expect(normalizzaQuotazione(null)).toBe(1);
    expect(normalizzaQuotazione('')).toBe(1);
    expect(normalizzaQuotazione(0)).toBe(1);
    expect(normalizzaQuotazione(-3)).toBe(1);
    expect(normalizzaQuotazione('12')).toBe(12);
    expect(normalizzaQuotazione(7)).toBe(7);
  });
});

describe('fasce', () => {
  it('trova la fascia di un valore, estremi compresi', () => {
    expect(fasciaDi(1, FASCE_PREDEFINITE)?.numero).toBe(1);
    expect(fasciaDi(49, FASCE_PREDEFINITE)?.numero).toBe(1);
    expect(fasciaDi(50, FASCE_PREDEFINITE)?.numero).toBe(2);
    expect(fasciaDi(599, FASCE_PREDEFINITE)?.numero).toBe(5);
    expect(fasciaDi(600, FASCE_PREDEFINITE)?.numero).toBe(6);
    expect(fasciaDi(150000, FASCE_PREDEFINITE)?.numero).toBe(6);
    expect(fasciaDi(0, FASCE_PREDEFINITE)).toBeUndefined();
    expect(numeroFascia(56, FASCE_PREDEFINITE)).toBe(2);
  });

  it('la tabella predefinita è valida', () => {
    expect(validaFasce(FASCE_PREDEFINITE)).toEqual([]);
  });

  it('segnala buchi, sovrapposizioni, limiti e dq fuori regola', () => {
    const conBuco = FASCE_PREDEFINITE.map((f) => (f.numero === 3 ? { ...f, valoreMin: 101 } : f));
    expect(validaFasce(conBuco)).toEqual(['Fascia 3: deve partire da 100, subito dopo la fascia precedente.']);

    const conSovrapposizione = FASCE_PREDEFINITE.map((f) => (f.numero === 2 ? { ...f, valoreMin: 40 } : f));
    expect(validaFasce(conSovrapposizione)).toContain(
      'Fascia 2: deve partire da 50, subito dopo la fascia precedente.',
    );

    const ultimaLimitata = FASCE_PREDEFINITE.map((f) => (f.numero === 6 ? { ...f, valoreMax: 999 } : f));
    expect(validaFasce(ultimaLimitata)).toEqual(["Fascia 6: l'ultima fascia deve essere senza limite."]);

    const dqSbagliati = FASCE_PREDEFINITE.map((f) => (f.numero === 1 ? { ...f, dqPiu: -1, dqMeno: 2.125 } : f));
    expect(validaFasce(dqSbagliati)).toEqual([
      'Fascia 1: dq+ deve essere un numero ≥ 0 con al più due decimali.',
      'Fascia 1: dq− deve essere un numero ≤ 0 con al più due decimali.',
    ]);

    expect(validaFasce([])).toEqual(['Serve almeno una fascia.']);
  });
});

describe('arrotondamenti', () => {
  it('arrotonda a / b all\'intero più vicino con ,5 per eccesso', () => {
    expect(dividiArrotondando(304, 24)).toBe(13); // 12,67
    expect(dividiArrotondando(152, 24)).toBe(6); // 6,33
    expect(dividiArrotondando(15, 2)).toBe(8); // 7,5
    expect(dividiArrotondando(754, 10)).toBe(75); // 75,4
    expect(dividiArrotondando(756, 10)).toBe(76); // 75,6
  });

  it('calcola le percentuali senza errori di virgola mobile', () => {
    // 0,35 × 30 in virgola mobile fa 10,499999999999998.
    expect(percentualeArrotondata(30, 35)).toBe(11);
    expect(percentualeArrotondata(56, 35)).toBe(20);
    expect(percentualeArrotondata(13, 30)).toBe(4);
  });
});

/**
 * Arrotonda all'intero più vicino, con ,5 per eccesso (per valori ≥ 0).
 * Esempi: 12,5 → 13; 12,49 → 12.
 */
export function arrotonda(x: number): number {
  return Math.floor(x + 0.5);
}

/**
 * Arrotonda a / b come `arrotonda`, ma con soli interi: niente errori di
 * virgola mobile sui casi ,5. Richiede a ≥ 0 e b > 0 interi.
 */
export function dividiArrotondando(a: number, b: number): number {
  return Math.floor((2 * a + b) / (2 * b));
}

/** Percentuale arrotondata: per esempio il 35% di 30 = 10,5 → 11. */
export function percentualeArrotondata(valore: number, percentuale: number): number {
  return dividiArrotondando(valore * percentuale, 100);
}

export function isInteroPositivo(x: unknown): x is number {
  return typeof x === 'number' && Number.isInteger(x) && x > 0;
}

export function somma(valori: readonly number[]): number {
  return valori.reduce((totale, v) => totale + v, 0);
}

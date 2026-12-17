import type { Parametri } from './tipi';

/** Nomi dei parametri come compaiono nei messaggi e nei moduli. */
export const NOMI_PARAMETRI: Record<keyof Parametri, string> = {
  maxRosa: 'Massimo in rosa',
  minRosa: 'Minimo in rosa',
  maxConvocati: 'Massimo convocati',
  minConvocati: 'Minimo convocati',
  minPortieri: 'Minimo portieri',
  maxCambiNonMercato: 'Cambi fuori mercato',
};

/**
 * Controlla i parametri della lega: interi non negativi, minimi non sopra i
 * massimi, convocati non più della rosa, portieri non più dei convocati minimi.
 */
export function validaParametri(p: Parametri): string[] {
  const errori: string[] = [];
  for (const [chiave, nome] of Object.entries(NOMI_PARAMETRI) as [keyof Parametri, string][]) {
    const valore = p[chiave];
    if (!Number.isInteger(valore) || valore < 0) errori.push(`${nome}: serve un numero intero non negativo.`);
  }
  if (errori.length > 0) return errori;

  if (p.maxRosa < 1) errori.push('Il massimo in rosa deve essere almeno 1.');
  if (p.minRosa > p.maxRosa) errori.push('Il minimo in rosa non può superare il massimo.');
  if (p.minConvocati > p.maxConvocati) errori.push('Il minimo dei convocati non può superare il massimo.');
  if (p.maxConvocati > p.maxRosa) errori.push('I convocati non possono essere più della rosa.');
  if (p.minPortieri > p.minConvocati) errori.push('I portieri minimi non possono superare i convocati minimi.');
  return errori;
}

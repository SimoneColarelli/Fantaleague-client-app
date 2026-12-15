import type { DataIso } from '../domain/tipi';

const intero = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 0 });
const unDecimale = new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const MENO = '−';

/** 1000 → "1000", 10000 → "10.000" (uso italiano). */
export function numero(n: number): string {
  return intero.format(n);
}

/** Una cifra decimale: 24,5. */
export function decimale(n: number): string {
  return unDecimale.format(n);
}

/** Con il segno: "+3", "−2", "0". */
export function conSegno(n: number): string {
  if (n === 0) return '0';
  return n > 0 ? `+${intero.format(n)}` : `${MENO}${intero.format(-n)}`;
}

/** Percentuale con segno e una cifra decimale: "+312,2%", "−100,0%", "0,0%". */
export function percentualeConSegno(p: number): string {
  const arrotondata = Math.round(p * 10) / 10;
  if (arrotondata === 0) return '0,0%';
  const testo = unDecimale.format(Math.abs(arrotondata));
  return arrotondata > 0 ? `+${testo}%` : `${MENO}${testo}%`;
}

/** 2026-09-07 → "07/09/2026". */
export function data(d: DataIso): string {
  const [anno, mese, giorno] = d.split('-');
  return `${giorno}/${mese}/${anno}`;
}

/** Testo per un conteggio: 1 → "1 giocatore", 3 → "3 giocatori". */
export function plurale(n: number, singolare: string, plurale: string): string {
  return `${numero(n)} ${n === 1 ? singolare : plurale}`;
}

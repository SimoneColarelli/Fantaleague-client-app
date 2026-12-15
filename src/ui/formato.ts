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

const ora = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
const giornoMese = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit' });
const giornoRoma = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' });

/** Istante relativo a oggi: "oggi alle 21:08", "ieri alle 9:15", "12/12 alle 21:08". */
export function istante(ms: number, adesso = Date.now()): string {
  const giorno = giornoRoma.format(ms);
  const oggi = giornoRoma.format(adesso);
  const ieri = giornoRoma.format(adesso - 24 * 60 * 60 * 1000);
  const alle = `alle ${ora.format(ms)}`;
  if (giorno === oggi) return `oggi ${alle}`;
  if (giorno === ieri) return `ieri ${alle}`;
  return `il ${giornoMese.format(ms)} ${alle}`;
}

/** Testo per un conteggio: 1 → "1 giocatore", 3 → "3 giocatori". */
export function plurale(n: number, singolare: string, plurale: string): string {
  return `${numero(n)} ${n === 1 ? singolare : plurale}`;
}

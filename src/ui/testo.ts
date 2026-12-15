/** Testo confrontabile senza maiuscole né accenti. */
export function semplice(testo: string): string {
  return testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Come `semplice`, ma carattere per carattere: la stringa risultante ha la
 * stessa lunghezza dell'originale, così le posizioni trovate valgono anche
 * nel testo originale.
 */
export function sempliceAllineato(testo: string): string {
  let risultato = '';
  for (const carattere of testo) {
    const s = semplice(carattere);
    // Un carattere astrale occupa due unità: si tiene la stessa lunghezza.
    risultato += (s[0] ?? carattere).padEnd(carattere.length, ' ');
  }
  return risultato;
}

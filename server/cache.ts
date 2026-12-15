// Intestazioni di cache delle API (docs/progettazione-v2.md §3.5).

/** Tag di cache della CDN: si svuotano con `purgeCache({ tags })` dopo ogni modifica. */
export type TagCache = 'dati' | 'regolamento';

/**
 * Risposta pubblica riuscita: la CDN la tiene finché non viene svuotata
 * (a ogni modifica e a ogni deploy); il browser chiede sempre alla CDN.
 * Si usa solo per le risposte 200, mai per gli errori.
 */
export function intestazioniCachePubblica(tag: TagCache): Record<string, string> {
  return {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=31536000',
    'Netlify-Cache-Tag': tag,
  };
}

/** Tutto il resto (errori, admin, salute) non va in nessuna cache. */
export const NESSUNA_CACHE = 'no-store';

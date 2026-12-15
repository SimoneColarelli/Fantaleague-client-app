import type { DataIso } from './tipi';

/**
 * Contratti con la scadenza passata (§5.13): "Processa scadenze" li chiude
 * con motivo "scaduto", senza FM, insieme ai loro prestiti.
 */
export function contrattiScaduti<T extends { scadenza: DataIso }>(contratti: readonly T[], oggi: DataIso): T[] {
  return contratti.filter((c) => c.scadenza < oggi);
}

/** Avviso per le operazioni registrate a mercato chiuso (§5.11). */
export const AVVISO_MERCATO_CHIUSO = 'Il mercato è chiuso: l\'operazione viene registrata lo stesso.';

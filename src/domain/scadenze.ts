import { annoFineStagione } from './date';
import type { DataIso } from './tipi';

/**
 * Contratti con la scadenza passata (§5.13): "Processa scadenze" li chiude
 * con motivo "scaduto", senza FM, insieme ai loro prestiti.
 */
export function contrattiScaduti<T extends { scadenza: DataIso }>(contratti: readonly T[], oggi: DataIso): T[] {
  return contratti.filter((c) => c.scadenza < oggi);
}

/**
 * Contratto in scadenza nella stagione di `oggi`: scade entro il 30 giugno
 * con cui la stagione finisce (nella 2026-27, chi scade nel 2027).
 */
export function scadeNellaStagione(scadenza: DataIso, oggi: DataIso): boolean {
  return scadenza <= `${annoFineStagione(oggi)}-06-30`;
}

/** Avviso per le operazioni registrate a mercato chiuso (§5.11). */
export const AVVISO_MERCATO_CHIUSO = 'Il mercato è chiuso: l\'operazione viene registrata lo stesso.';

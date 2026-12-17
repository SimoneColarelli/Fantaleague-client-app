/**
 * Segnaposto del regolamento: nel punto in cui compare, da solo su una riga,
 * il client mostra la tabella fasce generata dai parametri della lega.
 */
export const SEGNAPOSTO_TABELLA_FASCE = '{{tabella-fasce}}';

/** Link all'immagine della tabella fasce nel regolamento v1. */
const IMMAGINE_TABELLA_V1 = /!?\[[^\]\n]*\]\([^)\n]*screenshot\.png\)/g;

/**
 * Sostituisce l'immagine della tabella fasce del regolamento v1 con il
 * segnaposto (§10.5). `sostituita` è falso se l'immagine non c'era.
 */
export function sostituisciImmagineTabellaFasce(markdown: string): { markdown: string; sostituita: boolean } {
  let sostituita = false;
  const risultato = markdown.replace(IMMAGINE_TABELLA_V1, () => {
    sostituita = true;
    return SEGNAPOSTO_TABELLA_FASCE;
  });
  return { markdown: risultato, sostituita };
}

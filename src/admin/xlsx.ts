// Lettura del file 1 nel browser. Sta in un modulo a sé, caricato solo quando
// si sceglie il file: la libreria per gli xlsx resta fuori dal resto
// dell'area admin, e il nome del pezzo ha comunque il prefisso "admin-".

import { readSheet } from 'read-excel-file/browser';
import { leggiListone, type ListoneLetto } from '../domain/listone';

/** Foglio «Tutti» del listone di Fantacalcio.it (§6). */
export async function leggiFileListone(file: File): Promise<ListoneLetto> {
  let righe: unknown[][];
  try {
    righe = (await readSheet(file, 'Tutti')) as unknown[][];
  } catch {
    return {
      giocatori: [],
      errori: ['Non riesco a leggere il foglio «Tutti»: serve il listone in formato xlsx scaricato da Fantacalcio.it.'],
    };
  }
  return leggiListone(righe);
}

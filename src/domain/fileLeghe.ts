/** Riga che apre ogni blocco squadra nei file di Leghe Fantacalcio (file 2). */
export const SEPARATORE_BLOCCO = '$,$,$';

/** Una riga del file di Leghe: squadra, id Fantacalcio, valore. */
export interface RigaLeghe {
  /** Numero di riga nel file, per i messaggi. */
  riga: number;
  /** Nome della squadra nel file, normalizzato. */
  squadra: string;
  idFantacalcio: number;
  valore: number;
}

export interface FileLegheLetto {
  righe: RigaLeghe[];
  errori: string[];
}

/** Toglie gli spazi all'inizio e alla fine e riduce quelli interni a uno. */
export function normalizzaNomeSquadra(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ');
}

/** Chiave per confrontare i nomi delle squadre senza badare a maiuscole e spazi. */
export function chiaveSquadra(nome: string): string {
  return normalizzaNomeSquadra(nome).toLocaleLowerCase('it');
}

/**
 * Legge il csv esportato da Leghe: la riga `$,$,$` separa i blocchi delle
 * squadre (può esserci anche alla fine), poi righe `squadra,id,valore`.
 * Accetta fine riga Windows o Unix.
 */
export function leggiFileLeghe(contenuto: string): FileLegheLetto {
  const righe: RigaLeghe[] = [];
  const errori: string[] = [];

  contenuto
    .replace(/^﻿/, '')
    .split(/\r\n|\n|\r/)
    .forEach((testo, i) => {
      const riga = i + 1;
      const linea = testo.trim();
      if (linea === '' || linea === SEPARATORE_BLOCCO) return;

      const campi = linea.split(',');
      if (campi.length < 3) {
        errori.push(`Riga ${riga}: servono tre valori separati da virgola (squadra, id, valore).`);
        return;
      }
      // Il nome squadra potrebbe contenere virgole: id e valore sono gli ultimi due campi.
      const valoreTesto = campi.pop()!.trim();
      const idTesto = campi.pop()!.trim();
      const squadra = normalizzaNomeSquadra(campi.join(','));
      const id = Number(idTesto);
      const valore = Number(valoreTesto);

      if (squadra === '') errori.push(`Riga ${riga}: nome della squadra mancante.`);
      if (!/^\d+$/.test(idTesto) || id <= 0) errori.push(`Riga ${riga}: id non valido «${idTesto}».`);
      if (!/^\d+$/.test(valoreTesto)) errori.push(`Riga ${riga}: valore non valido «${valoreTesto}».`);
      if (squadra !== '' && /^\d+$/.test(idTesto) && id > 0 && /^\d+$/.test(valoreTesto)) {
        righe.push({ riga, squadra, idFantacalcio: id, valore });
      }
    });

  if (righe.length === 0 && errori.length === 0) errori.push('Il file non contiene giocatori.');
  return { righe, errori };
}

export interface SquadraExport {
  id: number;
  nome: string;
  nomeLeghe: string | null;
}

export interface ContrattoExport {
  fantasquadraId: number;
  idFantacalcio: number;
  nome: string;
  prezzo: number;
  inSerieA: boolean;
}

export interface ExportLeghe {
  /** Contenuto del csv, con fine riga Windows come i file di Leghe. */
  contenuto: string;
  /** Giocatori fuori Serie A, esclusi dal file. */
  esclusi: ContrattoExport[];
}

/**
 * Export per Leghe (§5.17): un blocco per squadra con tutti i contratti
 * aperti (i giocatori in prestito restano nella rosa del proprietario) e il
 * prezzo d'acquisto nella terza colonna. Esclude chi è fuori Serie A.
 */
export function generaExportLeghe(
  squadre: readonly SquadraExport[],
  contratti: readonly ContrattoExport[],
): ExportLeghe {
  const linee: string[] = [];
  const esclusi: ContrattoExport[] = [];

  for (const s of squadre) {
    const nome = normalizzaNomeSquadra(s.nomeLeghe ?? s.nome);
    linee.push(SEPARATORE_BLOCCO);
    for (const c of contratti) {
      if (c.fantasquadraId !== s.id) continue;
      if (!c.inSerieA) {
        esclusi.push(c);
        continue;
      }
      linee.push(`${nome},${c.idFantacalcio},${c.prezzo}`);
    }
  }

  return { contenuto: linee.map((l) => `${l}\r\n`).join(''), esclusi };
}

import { normalizzaQuotazione } from './valore';
import { RUOLI, type Ruolo } from './tipi';

/** Una riga del foglio "Tutti" del listone di Fantacalcio.it (file 1). */
export interface GiocatoreListone {
  idFantacalcio: number;
  nome: string;
  ruolo: Ruolo;
  /** Ruoli Mantra (colonna RM), per esempio ["E", "W"]. */
  ruoli: string[];
  squadraSerieA: string;
  /** Colonna Qt.A M; vuota o 0 vale 1. */
  quotazione: number;
}

export interface ListoneLetto {
  giocatori: GiocatoreListone[];
  errori: string[];
}

const COLONNE = {
  id: 'Id',
  ruolo: 'R',
  ruoli: 'RM',
  nome: 'Nome',
  squadra: 'Squadra',
  quotazione: 'Qt.A M',
} as const;

function testo(cella: unknown): string {
  if (cella === null || cella === undefined) return '';
  return String(cella).trim();
}

/**
 * Legge le righe di un foglio del listone (di solito "Tutti"): le
 * intestazioni stanno in una delle prime righe (nel file attuale la
 * seconda, sotto il titolo), le colonne si trovano per nome.
 */
export function leggiListone(righe: readonly (readonly unknown[])[]): ListoneLetto {
  const indiceIntestazioni = righe
    .slice(0, 10)
    .findIndex((r) => r.some((c) => testo(c) === COLONNE.id) && r.some((c) => testo(c) === COLONNE.quotazione));
  if (indiceIntestazioni < 0) {
    return {
      giocatori: [],
      errori: ['Intestazioni non trovate: servono le colonne Id, R, RM, Nome, Squadra e Qt.A M.'],
    };
  }

  const intestazioni = righe[indiceIntestazioni]!.map(testo);
  const colonna = Object.fromEntries(
    Object.entries(COLONNE).map(([chiave, titolo]) => [chiave, intestazioni.indexOf(titolo)]),
  ) as Record<keyof typeof COLONNE, number>;
  const mancanti = Object.entries(colonna)
    .filter(([, indice]) => indice < 0)
    .map(([chiave]) => COLONNE[chiave as keyof typeof COLONNE]);
  if (mancanti.length > 0) {
    return { giocatori: [], errori: [`Colonne mancanti nel listone: ${mancanti.join(', ')}.`] };
  }

  const giocatori: GiocatoreListone[] = [];
  const errori: string[] = [];
  const righePerId = new Map<number, number>();

  righe.slice(indiceIntestazioni + 1).forEach((r, i) => {
    const numeroRiga = indiceIntestazioni + i + 2;
    const idTesto = testo(r[colonna.id]);
    if (idTesto === '') return; // riga vuota
    const id = Number(idTesto);
    if (!Number.isInteger(id) || id <= 0) {
      errori.push(`Riga ${numeroRiga}: id non valido «${idTesto}».`);
      return;
    }
    const ruolo = testo(r[colonna.ruolo]).toUpperCase();
    if (!RUOLI.includes(ruolo as Ruolo)) {
      errori.push(`Riga ${numeroRiga}: ruolo non valido «${ruolo}».`);
      return;
    }
    const nome = testo(r[colonna.nome]);
    if (nome === '') {
      errori.push(`Riga ${numeroRiga}: nome mancante.`);
      return;
    }
    const rigaPrecedente = righePerId.get(id);
    if (rigaPrecedente !== undefined) {
      errori.push(`L'id ${id} compare due volte (righe ${rigaPrecedente} e ${numeroRiga}).`);
      return;
    }
    righePerId.set(id, numeroRiga);
    giocatori.push({
      idFantacalcio: id,
      nome,
      ruolo: ruolo as Ruolo,
      ruoli: testo(r[colonna.ruoli])
        .split(';')
        .map((s) => s.trim())
        .filter((s) => s !== ''),
      squadraSerieA: testo(r[colonna.squadra]),
      quotazione: normalizzaQuotazione(r[colonna.quotazione]),
    });
  });

  return { giocatori, errori };
}

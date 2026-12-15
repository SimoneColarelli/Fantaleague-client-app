/** Data in formato ISO `AAAA-MM-GG`. */
export type DataIso = string;

/** Ruolo classico del listone (colonna R). */
export type Ruolo = 'P' | 'D' | 'C' | 'A';

export const RUOLI: readonly Ruolo[] = ['P', 'D', 'C', 'A'];

export interface Fascia {
  numero: number;
  valoreMin: number;
  /** `null` = senza limite superiore: vale solo per l'ultima fascia. */
  valoreMax: number | null;
  dqPiu: number;
  dqMeno: number;
}

export interface Parametri {
  maxRosa: number;
  minRosa: number;
  maxConvocati: number;
  minConvocati: number;
  minPortieri: number;
  maxCambiNonMercato: number;
}

export const PARAMETRI_PREDEFINITI: Parametri = {
  maxRosa: 35,
  minRosa: 23,
  maxConvocati: 30,
  minConvocati: 23,
  minPortieri: 2,
  maxCambiNonMercato: 2,
};

/** Fantasquadra con il suo saldo FM corrente. */
export interface Squadra {
  id: number;
  nome: string;
  fm: number;
}

/** Prestito aperto di un contratto, verso la squadra che riceve il giocatore. */
export interface PrestitoAperto {
  fantasquadraId: number;
  dataInizio: DataIso;
  dataFine: DataIso;
}

/** Contratto aperto, con i dati che servono alle operazioni di mercato. */
export interface ContrattoOperazione {
  contrattoId: number;
  giocatoreId: number;
  nome: string;
  /** Squadra proprietaria. */
  fantasquadraId: number;
  prezzo: number;
  valoreSvincolo: number;
  quotazione: number;
  dataAcquisto: DataIso;
  scadenza: DataIso;
  convocato: boolean;
  prestito: PrestitoAperto | null;
}

export interface MovimentoFm {
  fantasquadraId: number;
  importo: number;
  causale: string;
}

/**
 * Esito di una verifica. Se va bene porta il risultato e gli eventuali avvisi
 * (che non bloccano); altrimenti porta l'elenco completo degli errori.
 */
export type Esito<T> =
  | { ok: true; valore: T; avvisi: string[] }
  | { ok: false; errori: string[] };

export function riuscito<T>(valore: T, avvisi: string[] = []): Esito<T> {
  return { ok: true, valore, avvisi };
}

export function fallito<T = never>(errori: string[]): Esito<T> {
  return { ok: false, errori };
}

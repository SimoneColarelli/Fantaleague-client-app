// Forma delle risposte delle API pubbliche, condivisa tra server e client.
// Specifica: docs/progettazione-v2.md §7. Le API restituiscono dati grezzi:
// i valori che dipendono dalla data di oggi li calcola il client (§3.5).

import type { DataIso, Fascia, Parametri, Ruolo } from '../domain/tipi';

/**
 * Formato dei dati salvati nell'app. Va aumentato quando la forma delle
 * risposte cambia in modo incompatibile: la copia locale vecchia si scarta.
 */
export const FORMATO_DATI = '2';

export interface VersioneApi {
  versione: number;
}

export interface GiocatoreApi {
  id: number;
  idFantacalcio: number;
  nome: string;
  /** Ruoli Mantra, per esempio ["E", "W"]. */
  ruoli: string[];
  ruolo: Ruolo;
  squadraSerieA: string;
  inSerieA: boolean;
}

export interface PrestitoApi {
  id: number;
  /** Squadra che ha il giocatore in prestito. */
  fantasquadraId: number;
  dataInizio: DataIso;
  dataFine: DataIso;
}

export interface ContrattoApi {
  id: number;
  giocatore: GiocatoreApi;
  /** Squadra proprietaria. */
  fantasquadraId: number;
  dataAcquisto: DataIso;
  prezzoAcquisto: number;
  fascia: number;
  quotazione: number;
  dq: number;
  valoreSvincolo: number;
  scadenza: DataIso;
  prolungato: boolean;
  prolungabile: boolean;
  /** Riferito alla lista della squadra in cui il giocatore è in rosa. */
  convocato: boolean;
  prestito: PrestitoApi | null;
}

export interface FantasquadraApi {
  id: number;
  nome: string;
  /** Somma dei movimenti FM. */
  fm: number;
  campionati: number;
  coppe: number;
  supercoppe: number;
  attiva: boolean;
}

export type TipoPeriodo = 'mercato' | 'non_mercato';

export interface PeriodoApi {
  id: number;
  tipo: TipoPeriodo;
  /** Istante ISO di apertura del periodo. */
  inizio: string;
}

/** Un giocatore entrato tra i convocati o uscito, nel periodo corrente. */
export interface CambioConvocatoApi {
  id: number;
  /** La squadra nella cui lista sta il giocatore (per un prestito, quella che lo ha preso). */
  fantasquadraId: number;
  giocatoreId: number;
  nome: string;
  ruolo: Ruolo;
  ruoli: string[];
  azione: 'entrata' | 'uscita';
  /** Vero se conta per il limite di cambi del periodo. */
  conteggiato: boolean;
  /** Istante ISO del salvataggio: i cambi salvati insieme hanno lo stesso. */
  il: string;
}

export interface DatiApi {
  versione: number;
  /** Periodo corrente; `null` solo in un database appena creato. */
  periodo: PeriodoApi | null;
  parametri: Parametri;
  fasce: Fascia[];
  fantasquadre: FantasquadraApi[];
  /** Contratti aperti, con l'anagrafica e l'eventuale prestito aperto. */
  contratti: ContrattoApi[];
  /** Cambi dei convocati del periodo corrente, dal più recente. */
  cambiConvocati: CambioConvocatoApi[];
}

export interface RegolamentoApi {
  /** Markdown dell'ultima versione caricata; vuoto se non ce n'è nessuna. */
  markdown: string;
  caricatoIl: string | null;
}

export type TipoOperazione =
  | 'asta'
  | 'scambio_definitivo'
  | 'scambio_prestiti'
  | 'svincolo'
  | 'prolungamento'
  | 'fine_prestito'
  | 'movimento_fm'
  | 'scadenze_contratti'
  | 'aggiornamento_totale'
  | 'aggiornamento_quotazioni'
  | 'aggiornamento_serie_a';

/** Anagrafica di un giocatore che un aggiornamento dal file 1 può cambiare. */
export interface AnagraficaApi {
  nome: string;
  ruolo: Ruolo;
  ruoli: string[];
  squadraSerieA: string;
}

/**
 * `dettagli` di una riga di aggiornamento dal file 1 (§5.4): servono allo
 * storico e all'annullamento. Ci sono solo i campi cambiati.
 */
export interface DettagliAggiornamento {
  inSerieAPrima?: boolean;
  inSerieADopo?: boolean;
  anagraficaPrima?: AnagraficaApi;
  anagraficaDopo?: AnagraficaApi;
}

/** Valori di un contratto prima o dopo un'operazione (`righe_operazione`). */
export interface StatoContratto {
  fantasquadraId: number;
  prezzoAcquisto: number;
  valoreSvincolo: number;
  quotazione: number;
  dq: number;
  fascia: number;
  scadenza: DataIso;
  convocato: boolean;
}

export interface VoceStoricoApi {
  operazioneId: number;
  tipo: TipoOperazione;
  data: DataIso;
  stagione: string;
  fantasquadraAId: number | null;
  fantasquadraBId: number | null;
  daFantasquadraId: number | null;
  aFantasquadraId: number | null;
  prima: StatoContratto | null;
  dopo: StatoContratto | null;
  dettagli: Record<string, unknown> | null;
  clausoleDettagli: string | null;
}

export interface StoricoGiocatoreApi {
  giocatoreId: number;
  voci: VoceStoricoApi[];
}

/** Riga di un'operazione: un giocatore, da quale squadra a quale, i valori prima e dopo. */
export interface RigaOperazioneApi {
  giocatoreId: number | null;
  /** Nome e ruolo dall'anagrafica: il giocatore può non avere più un contratto aperto. */
  nome: string | null;
  ruolo: Ruolo | null;
  /** Ruoli Mantra dall'anagrafica; se mancano, la pagina ricava il ruolo da quello classico. */
  ruoli?: string[];
  daFantasquadraId: number | null;
  aFantasquadraId: number | null;
  /** `null` se il contratto nasce con l'operazione (asta). */
  prima: StatoContratto | null;
  /** `null` se il contratto si chiude con l'operazione (svincolo, scadenza). */
  dopo: StatoContratto | null;
  /** Per esempio la quotazione usata, il totale T, le date del prestito, il costo del prolungamento. */
  dettagli: Record<string, unknown> | null;
}

export interface MovimentoFmApi {
  fantasquadraId: number;
  importo: number;
  causale: string;
}

/** Oltre questo numero di righe (aggiornamenti, asta) l'elenco ne riporta solo il conteggio. */
export const MAX_RIGHE_RIASSUNTO = 20;

export interface OperazioneApi {
  id: number;
  tipo: TipoOperazione;
  data: DataIso;
  stagione: string;
  fantasquadraAId: number | null;
  fantasquadraBId: number | null;
  /** FM pagati tra le due squadre (conguaglio, pagamento dei prestiti) o costo del prolungamento. */
  fmImporto: number | null;
  fmPagatoDa: number | null;
  clausoleDettagli: string | null;
  /** Etichetta dei movimenti FM manuali. */
  etichetta: string | null;
  /** Righe complete; `null` nell'elenco se sono più di MAX_RIGHE_RIASSUNTO: si leggono dal dettaglio. */
  righe: RigaOperazioneApi[] | null;
  numeroRighe: number;
  /** Giocatori coinvolti, per il filtro per giocatore anche quando le righe non ci sono. */
  giocatoreIds: number[];
  movimentiFm: MovimentoFmApi[];
}

export interface OperazioniApi {
  /** Stagione mostrata: quella chiesta, oppure la più recente con operazioni. */
  stagione: string | null;
  /** Stagioni con almeno un'operazione, dalla più recente. */
  stagioni: string[];
  /** Dalla più recente per data. */
  operazioni: OperazioneApi[];
}

// Richieste e risposte delle API admin, condivise tra server e client.
// Specifica: docs/progettazione-v2.md §7 e §9. Il server valida ogni corpo
// con gli schemi di server/admin/schemi.ts, che corrispondono a questi tipi.
// Niente zod qui: il client non deve scaricarlo.

import type { TipoAggiornamento } from '../domain/aggiornamenti';
import type { GiocatoreListone } from '../domain/listone';
import type { DatiApi, OperazioneApi, RigaOperazioneApi } from './api';

/** Parola da digitare per confermare parametri e fasce (doppia conferma, §9). */
export const PAROLA_CONFERMA = 'CONFERMO';
/** Parola da digitare per il ripristino di un backup. */
export const PAROLA_RIPRISTINO = 'RIPRISTINA';

/** Il regolamento è un file .md di qualche decina di KB: il limite è largo. */
export const MAX_CARATTERI_REGOLAMENTO = 300_000;

// ——— Richieste ———
// Ogni scrittura porta la versione dei dati vista dall'admin: se nel
// frattempo è cambiata, il server la rifiuta.

export interface ModificheRose {
  versione: number;
  modifiche: { contrattoId: number; convocato?: boolean; inSerieA?: boolean }[];
}

export interface RichiestaMovimentoFm {
  versione: number;
  fantasquadraId: number;
  /** Intero diverso da zero: negativo per un addebito. */
  importo: number;
  etichetta: string;
  data: string;
}

/** FM che una squadra paga all'altra (conguaglio dello scambio, pagamento dei prestiti). */
export interface PagamentoRichiesta {
  importo: number;
  pagatoDa: number;
}

export interface GiocatoreDaScambiareRichiesta {
  contrattoId: number;
  /** Quotazione usata per ripartire il totale; se manca, quella del contratto. */
  quotazione?: number;
  /** In Serie A dopo lo scambio; se manca, vero. */
  inSerieA?: boolean;
}

export interface RichiestaScambioDefinitivo {
  versione: number;
  squadraAId: number;
  squadraBId: number;
  /** Giocatori che A cede a B. */
  cedutiDaA: GiocatoreDaScambiareRichiesta[];
  /** Giocatori che B cede ad A. */
  cedutiDaB: GiocatoreDaScambiareRichiesta[];
  conguaglio: PagamentoRichiesta | null;
  data: string;
  clausoleDettagli: string | null;
}

export interface GiocatoreDaPrestareRichiesta {
  contrattoId: number;
  dataFine: string;
}

export interface RichiestaScambioPrestiti {
  versione: number;
  squadraAId: number;
  squadraBId: number;
  /** Giocatori che A presta a B. */
  prestatiDaA: GiocatoreDaPrestareRichiesta[];
  /** Giocatori che B presta ad A. */
  prestatiDaB: GiocatoreDaPrestareRichiesta[];
  pagamento: PagamentoRichiesta | null;
  data: string;
  clausoleDettagli: string | null;
}

export interface RichiestaSvincolo {
  versione: number;
  fantasquadraId: number;
  contrattoIds: number[];
  data: string;
  clausoleDettagli: string | null;
}

export interface RichiestaProlungamento {
  versione: number;
  contrattoId: number;
  data: string;
}

export interface RichiestaFinePrestito {
  versione: number;
  prestitoId: number;
  data: string;
}

/**
 * Aggiornamento dal file 1 (§5.4): il client legge il foglio «Tutti» del
 * listone e manda le sue righe a /api/admin/import/<percorso>.
 */
export interface RichiestaAggiornamento {
  versione: number;
  data: string;
  listone: GiocatoreListone[];
}

export const PERCORSI_AGGIORNAMENTO: Record<TipoAggiornamento, string> = {
  totale: 'aggiornamento-totale',
  quotazioni: 'aggiornamento-quotazioni',
  serie_a: 'aggiornamento-serie-a',
};

export interface RichiestaAnnullamento {
  versione: number;
  /** L'operazione che l'admin ha visto come ultima: se nel frattempo è cambiata, si rifiuta. */
  operazioneId: number;
}

export interface RichiestaFantasquadra {
  versione: number;
  nome: string;
  /** Nome nei file di Leghe; `null` se coincide con il nome. */
  nomeLeghe: string | null;
  campionati: number;
  coppe: number;
  supercoppe: number;
}

// ——— Risposte ———

/** Dati per l'area admin: quelli pubblici, letti sempre dal database, più i nomi nei file di Leghe. */
export interface DatiAdminApi extends DatiApi {
  nomiLeghe: Record<number, string | null>;
}

export interface SessioneApi {
  autenticato: boolean;
}

/** Esito di ogni scrittura riuscita. */
export interface EsitoScritturaApi {
  /** Nuova versione dei dati. */
  versione: number;
  /** `false` se la cache pubblica non si è svuotata: l'admin può riprovare a mano. */
  cacheSvuotata: boolean;
  avvisi: string[];
}

export interface AnteprimaMovimentoFmApi {
  squadra: string;
  fmPrima: number;
  fmDopo: number;
  avvisi: string[];
}

/** Saldo FM di una squadra coinvolta, prima e dopo l'operazione. */
export interface SaldoFmApi {
  fantasquadraId: number;
  prima: number;
  dopo: number;
}

/** Anteprima di un'operazione: come comparirà nello storico, senza essere ancora registrata. */
export interface AnteprimaOperazioneApi {
  /** Con `id` 0: non è ancora salvata. */
  operazione: OperazioneApi;
  fm: SaldoFmApi[];
  avvisi: string[];
}

/**
 * Anteprima di un aggiornamento dal file 1: `operazione` ha solo le righe che
 * cambiano, quelle da registrare; il confronto ha tutti i giocatori della
 * lega, anche quelli che restano uguali. Chi ha un contratto ha sempre i
 * valori prima e dopo.
 */
export interface AnteprimaAggiornamentoApi extends AnteprimaOperazioneApi {
  confronto: {
    trovati: RigaOperazioneApi[];
    /** Assenti dal listone: chi esce ora dalla Serie A lo dice nei `dettagli`, gli altri erano già fuori. */
    nonTrovati: RigaOperazioneApi[];
  };
}

/** Esito di apertura o chiusura del mercato. */
export interface EsitoMercatoApi extends EsitoScritturaApi {
  /** Contratti che con la chiusura non si possono più prolungare; 0 aprendo il mercato. */
  prolungamentiChiusi: number;
}

export interface EsitoOperazioneApi extends EsitoScritturaApi {
  operazioneId: number;
}

/** Ultime operazioni registrate, dalla più recente, e quella che si può annullare. */
export interface OperazioniAdminApi {
  operazioni: OperazioneApi[];
  /** `null` se non c'è niente da annullare; `errori` spiega perché, se l'annullamento è bloccato. */
  annullabile: { operazioneId: number; errori: string[] } | null;
}

export interface BackupSalvatoApi {
  id: number;
  motivo: string;
  creatoIl: string;
}

/** Corpo delle risposte di errore: `errori` elenca tutte le regole violate. */
export interface ErroreApiCorpo {
  errore: string;
  errori?: string[];
}

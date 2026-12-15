// Richieste e risposte delle API admin, condivise tra server e client.
// Specifica: docs/progettazione-v2.md §7 e §9. Il server valida ogni corpo
// con gli schemi di server/admin/schemi.ts, che corrispondono a questi tipi.
// Niente zod qui: il client non deve scaricarlo.

import type { DatiApi } from './api';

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

// Validazione dei corpi delle richieste admin (docs/progettazione-v2.md §9).
// Solo lato server: i tipi condivisi con il client sono in src/shared/admin.ts.

import { z } from 'zod';
import {
  MAX_CARATTERI_REGOLAMENTO,
  type ModificheRose,
  type RichiestaAggiornamento,
  type RichiestaAnnullamento,
  type RichiestaFantasquadra,
  type RichiestaFinePrestito,
  type RichiestaMovimentoFm,
  type RichiestaProlungamento,
  type RichiestaScambioDefinitivo,
  type RichiestaScambioPrestiti,
  type RichiestaSvincolo,
} from '../../src/shared/admin';

/** Versione dei dati vista dall'admin: se nel frattempo è cambiata, la scrittura è rifiutata. */
const versione = z.number().int().nonnegative();
const interoParametro = z.number().int().min(0).max(1000);
const conteggio = z.number().int().min(0).max(100);

export const schemaLogin = z.object({ password: z.string().min(1).max(500) });

export const schemaModificheRose = z.object({
  versione,
  modifiche: z
    .array(
      z.object({
        contrattoId: z.number().int().positive(),
        convocato: z.boolean().optional(),
        inSerieA: z.boolean().optional(),
      }),
    )
    .min(1)
    .max(1000),
});

/** `conferma` serve per chiudere il mercato quando ci sono contratti ancora prolungabili. */
export const schemaMercato = z.object({ versione, aperto: z.boolean(), conferma: z.string().optional() });

export const schemaMovimentoFm = z.object({
  versione,
  fantasquadraId: z.number().int().positive(),
  importo: z.number().int().min(-100_000).max(100_000),
  etichetta: z.string().max(200),
  data: z.string(),
});

// Le regole di gioco (importi positivi, quotazioni intere, date) le controlla
// il dominio, con messaggi chiari: qui si fissano solo forma e limiti larghi.
const id = z.number().int().positive();
const numeroLargo = z.number().min(-1_000_000).max(1_000_000);
const data = z.string().max(10);
const clausole = z.string().max(2000).nullable();
const pagamento = z.object({ importo: numeroLargo, pagatoDa: id }).nullable();
const giocatoriDaScambiare = z
  .array(z.object({ contrattoId: id, quotazione: numeroLargo.optional(), inSerieA: z.boolean().optional() }))
  .max(50);
const giocatoriDaPrestare = z.array(z.object({ contrattoId: id, dataFine: data })).max(50);

export const schemaScambioDefinitivo = z.object({
  versione,
  squadraAId: id,
  squadraBId: id,
  cedutiDaA: giocatoriDaScambiare,
  cedutiDaB: giocatoriDaScambiare,
  conguaglio: pagamento,
  data,
  clausoleDettagli: clausole,
});

export const schemaScambioPrestiti = z.object({
  versione,
  squadraAId: id,
  squadraBId: id,
  prestatiDaA: giocatoriDaPrestare,
  prestatiDaB: giocatoriDaPrestare,
  pagamento,
  data,
  clausoleDettagli: clausole,
});

export const schemaSvincolo = z.object({
  versione,
  fantasquadraId: id,
  contrattoIds: z.array(id).max(50),
  data,
  clausoleDettagli: clausole,
});

/** Prolungamento e fine anticipata di un prestito: l'id è nel percorso. */
export const schemaSoloData = z.object({ versione, data });

export const schemaAnnullamento = z.object({ versione, operazioneId: id });

export const schemaParametri = z.object({
  versione,
  conferma: z.string(),
  parametri: z.object({
    maxRosa: interoParametro,
    minRosa: interoParametro,
    maxConvocati: interoParametro,
    minConvocati: interoParametro,
    minPortieri: interoParametro,
    maxCambiNonMercato: interoParametro,
  }),
});

export const schemaFasce = z.object({
  versione,
  conferma: z.string(),
  fasce: z
    .array(
      z.object({
        numero: z.number().int(),
        valoreMin: z.number().int(),
        valoreMax: z.number().int().nullable(),
        dqPiu: z.number(),
        dqMeno: z.number(),
      }),
    )
    .min(1)
    .max(20),
});

export const schemaFantasquadra = z.object({
  versione,
  nome: z.string().trim().min(1, 'Il nome è obbligatorio.').max(60),
  /** Nome nei file di Leghe; vuoto o `null` se coincide con il nome. */
  nomeLeghe: z.string().trim().max(60).nullable(),
  campionati: conteggio,
  coppe: conteggio,
  supercoppe: conteggio,
});

/** Righe del foglio «Tutti» già lette dal client: al massimo qualche migliaio di giocatori. */
export const schemaAggiornamento = z.object({
  versione,
  data,
  listone: z
    .array(
      z.object({
        idFantacalcio: id,
        nome: z.string().trim().min(1).max(100),
        ruolo: z.enum(['P', 'D', 'C', 'A']),
        ruoli: z.array(z.string().trim().min(1).max(10)).max(10),
        squadraSerieA: z.string().trim().max(60),
        quotazione: z.number().int().min(1).max(100000),
      }),
    )
    .min(1)
    .max(5000),
});

export const schemaRegolamento = z.object({
  versione,
  markdown: z.string().max(MAX_CARATTERI_REGOLAMENTO),
});

export const schemaRipristino = z.object({
  versione,
  conferma: z.string(),
  backup: z.unknown(),
});

// I tipi condivisi devono corrispondere agli schemi.
const _rose: z.ZodType<ModificheRose> = schemaModificheRose;
const _movimento: z.ZodType<RichiestaMovimentoFm> = schemaMovimentoFm;
const _fantasquadra: z.ZodType<RichiestaFantasquadra> = schemaFantasquadra;
const _scambio: z.ZodType<RichiestaScambioDefinitivo> = schemaScambioDefinitivo;
const _prestiti: z.ZodType<RichiestaScambioPrestiti> = schemaScambioPrestiti;
const _svincolo: z.ZodType<RichiestaSvincolo> = schemaSvincolo;
const _soloData: z.ZodType<Omit<RichiestaProlungamento, 'contrattoId'> & Omit<RichiestaFinePrestito, 'prestitoId'>> =
  schemaSoloData;
const _annullamento: z.ZodType<RichiestaAnnullamento> = schemaAnnullamento;
const _aggiornamento: z.ZodType<RichiestaAggiornamento> = schemaAggiornamento;
void [_rose, _movimento, _fantasquadra, _scambio, _prestiti, _svincolo, _soloData, _annullamento, _aggiornamento];

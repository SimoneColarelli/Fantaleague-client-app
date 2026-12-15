// Validazione dei corpi delle richieste admin (docs/progettazione-v2.md §9).
// Solo lato server: i tipi condivisi con il client sono in src/shared/admin.ts.

import { z } from 'zod';
import {
  MAX_CARATTERI_REGOLAMENTO,
  type ModificheRose,
  type RichiestaFantasquadra,
  type RichiestaMovimentoFm,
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

export const schemaMercato = z.object({ versione, aperto: z.boolean() });

export const schemaMovimentoFm = z.object({
  versione,
  fantasquadraId: z.number().int().positive(),
  importo: z.number().int().min(-100_000).max(100_000),
  etichetta: z.string().max(200),
  data: z.string(),
});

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
void [_rose, _movimento, _fantasquadra];

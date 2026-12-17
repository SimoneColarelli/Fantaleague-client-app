// Schema del database (Neon Postgres). Specifica: docs/progettazione-v2.md §4.
// Dopo ogni modifica: `npm run db:generate` crea la migrazione in db/migrations.

import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const id = () => integer().primaryKey().generatedByDefaultAsIdentity();
const giorno = (nome: string) => date(nome, { mode: 'string' });
const istante = (nome: string) => timestamp(nome, { withTimezone: true, mode: 'string' });

export const ruoloEnum = pgEnum('ruolo', ['P', 'D', 'C', 'A']);
export const motivoChiusuraContrattoEnum = pgEnum('motivo_chiusura_contratto', [
  'ceduto',
  'svincolato',
  'scaduto',
]);
export const motivoChiusuraPrestitoEnum = pgEnum('motivo_chiusura_prestito', [
  'scadenza',
  'anticipata',
  'riscatto',
]);
export const tipoOperazioneEnum = pgEnum('tipo_operazione', [
  'asta',
  'scambio_definitivo',
  'scambio_prestiti',
  'svincolo',
  'prolungamento',
  'fine_prestito',
  'movimento_fm',
  'scadenze_contratti',
  'aggiornamento_totale',
  'aggiornamento_quotazioni',
  'aggiornamento_serie_a',
]);
export const tipoPeriodoEnum = pgEnum('tipo_periodo', ['mercato', 'non_mercato']);
export const azioneConvocatoEnum = pgEnum('azione_convocato', ['entrata', 'uscita']);

/** Riga unica con i parametri della lega e la versione dei dati. */
export const parametri = pgTable(
  'parametri',
  {
    id: integer().primaryKey().default(1),
    maxRosa: integer('max_rosa').notNull().default(35),
    minRosa: integer('min_rosa').notNull().default(23),
    maxConvocati: integer('max_convocati').notNull().default(30),
    minConvocati: integer('min_convocati').notNull().default(23),
    minPortieri: integer('min_portieri').notNull().default(2),
    maxCambiNonMercato: integer('max_cambi_non_mercato').notNull().default(2),
    /** Cresce a ogni modifica dei dati: le conferme la confrontano con quella vista in anteprima. */
    versione: integer().notNull().default(0),
  },
  (t) => [check('parametri_riga_unica', sql`${t.id} = 1`)],
);

export const fasce = pgTable(
  'fasce',
  {
    numero: integer().primaryKey(),
    valoreMin: integer('valore_min').notNull(),
    /** Vuoto = senza limite superiore (ultima fascia). */
    valoreMax: integer('valore_max'),
    dqPiu: numeric('dq_piu', { precision: 6, scale: 2, mode: 'number' }).notNull(),
    dqMeno: numeric('dq_meno', { precision: 6, scale: 2, mode: 'number' }).notNull(),
  },
  (t) => [check('fasce_dq', sql`${t.dqPiu} >= 0 and ${t.dqMeno} <= 0`)],
);

export const fantasquadre = pgTable('fantasquadre', {
  id: id(),
  nome: text().notNull().unique(),
  /** Nome della squadra nei file di Leghe Fantacalcio, se diverso. */
  nomeLeghe: text('nome_leghe').unique(),
  campionati: integer().notNull().default(0),
  coppe: integer().notNull().default(0),
  supercoppe: integer().notNull().default(0),
  attiva: boolean().notNull().default(true),
});

/** Anagrafica dei giocatori, aggiornata dal listone. */
export const giocatori = pgTable('giocatori', {
  id: id(),
  idFantacalcio: integer('id_fantacalcio').notNull().unique(),
  nome: text().notNull(),
  /** Ruoli Mantra, per esempio {E,W}. */
  ruoli: text().array().notNull().default(sql`'{}'::text[]`),
  ruolo: ruoloEnum().notNull(),
  squadraSerieA: text('squadra_serie_a').notNull().default(''),
  inSerieA: boolean('in_serie_a').notNull().default(true),
});

export const periodi = pgTable(
  'periodi',
  {
    id: id(),
    tipo: tipoPeriodoEnum().notNull(),
    inizio: istante('inizio').notNull().defaultNow(),
    /** Vuota per il periodo corrente. */
    fine: istante('fine'),
  },
  (t) => [uniqueIndex('periodi_un_solo_corrente').on(sql`(${t.fine} is null)`).where(sql`${t.fine} is null`)],
);

export const operazioni = pgTable(
  'operazioni',
  {
    id: id(),
    tipo: tipoOperazioneEnum().notNull(),
    data: giorno('data').notNull(),
    /** Per esempio `2026-27`. */
    stagione: text().notNull(),
    periodoId: integer('periodo_id').references(() => periodi.id),
    fantasquadraAId: integer('fantasquadra_a_id').references(() => fantasquadre.id),
    fantasquadraBId: integer('fantasquadra_b_id').references(() => fantasquadre.id),
    fmImporto: integer('fm_importo'),
    fmPagatoDa: integer('fm_pagato_da').references(() => fantasquadre.id),
    clausoleDettagli: text('clausole_dettagli'),
    /** Etichetta dei movimenti FM manuali. */
    etichetta: text(),
    creataIl: istante('creata_il').notNull().defaultNow(),
    annullataIl: istante('annullata_il'),
  },
  (t) => [index('operazioni_data').on(t.data), index('operazioni_stagione').on(t.stagione)],
);

/** Proprietà di un giocatore da parte di una fantasquadra. */
export const contratti = pgTable(
  'contratti',
  {
    id: id(),
    giocatoreId: integer('giocatore_id')
      .notNull()
      .references(() => giocatori.id),
    fantasquadraId: integer('fantasquadra_id')
      .notNull()
      .references(() => fantasquadre.id),
    /** Vuota per i contratti del seed iniziale. */
    operazioneAcquistoId: integer('operazione_acquisto_id').references(() => operazioni.id),
    dataAcquisto: giorno('data_acquisto').notNull(),
    prezzoAcquisto: integer('prezzo_acquisto').notNull(),
    /** Assegnata all'acquisto, non si ricalcola. */
    fascia: integer().notNull(),
    quotazione: integer().notNull(),
    dq: integer().notNull().default(0),
    valoreSvincolo: integer('valore_svincolo').notNull(),
    scadenza: giorno('scadenza').notNull(),
    prolungato: boolean().notNull().default(false),
    prolungabile: boolean().notNull().default(true),
    /** Riferito alla lista della squadra in cui il giocatore è in rosa. */
    convocato: boolean().notNull().default(false),
    chiusoIl: giorno('chiuso_il'),
    motivoChiusura: motivoChiusuraContrattoEnum('motivo_chiusura'),
    operazioneChiusuraId: integer('operazione_chiusura_id').references(() => operazioni.id),
  },
  (t) => [
    uniqueIndex('contratti_un_aperto_per_giocatore').on(t.giocatoreId).where(sql`${t.chiusoIl} is null`),
    index('contratti_fantasquadra').on(t.fantasquadraId),
    check('contratti_valori_positivi', sql`${t.prezzoAcquisto} >= 1 and ${t.valoreSvincolo} >= 1 and ${t.quotazione} >= 1`),
    check('contratti_chiusura_coerente', sql`(${t.chiusoIl} is null) = (${t.motivoChiusura} is null)`),
  ],
);

export const prestiti = pgTable(
  'prestiti',
  {
    id: id(),
    contrattoId: integer('contratto_id')
      .notNull()
      .references(() => contratti.id),
    /** Squadra che riceve il giocatore. */
    fantasquadraId: integer('fantasquadra_id')
      .notNull()
      .references(() => fantasquadre.id),
    operazioneId: integer('operazione_id').references(() => operazioni.id),
    dataInizio: giorno('data_inizio').notNull(),
    dataFine: giorno('data_fine').notNull(),
    chiusoIl: giorno('chiuso_il'),
    motivoChiusura: motivoChiusuraPrestitoEnum('motivo_chiusura'),
    operazioneChiusuraId: integer('operazione_chiusura_id').references(() => operazioni.id),
  },
  (t) => [
    uniqueIndex('prestiti_un_aperto_per_contratto').on(t.contrattoId).where(sql`${t.chiusoIl} is null`),
    index('prestiti_fantasquadra').on(t.fantasquadraId),
    check('prestiti_date', sql`${t.dataFine} > ${t.dataInizio}`),
    check('prestiti_chiusura_coerente', sql`(${t.chiusoIl} is null) = (${t.motivoChiusura} is null)`),
  ],
);

/** Dettaglio di un'operazione per giocatore: storico, filtro per giocatore e annullamento. */
export const righeOperazione = pgTable(
  'righe_operazione',
  {
    id: id(),
    operazioneId: integer('operazione_id')
      .notNull()
      .references(() => operazioni.id, { onDelete: 'cascade' }),
    giocatoreId: integer('giocatore_id').references(() => giocatori.id),
    daFantasquadraId: integer('da_fantasquadra_id').references(() => fantasquadre.id),
    aFantasquadraId: integer('a_fantasquadra_id').references(() => fantasquadre.id),
    contrattoPrimaId: integer('contratto_prima_id').references(() => contratti.id),
    contrattoDopoId: integer('contratto_dopo_id').references(() => contratti.id),
    prestitoId: integer('prestito_id').references(() => prestiti.id),
    prima: jsonb(),
    dopo: jsonb(),
    /** Per esempio la quotazione usata e il totale T. */
    dettagli: jsonb(),
  },
  (t) => [index('righe_operazione_operazione').on(t.operazioneId), index('righe_operazione_giocatore').on(t.giocatoreId)],
);

/** Gli FM di una squadra sono la somma dei suoi movimenti. */
export const movimentiFm = pgTable(
  'movimenti_fm',
  {
    id: id(),
    fantasquadraId: integer('fantasquadra_id')
      .notNull()
      .references(() => fantasquadre.id),
    /** Vuota per il saldo iniziale del seed. */
    operazioneId: integer('operazione_id').references(() => operazioni.id, { onDelete: 'cascade' }),
    importo: integer().notNull(),
    causale: text().notNull(),
    data: giorno('data').notNull(),
  },
  (t) => [index('movimenti_fm_fantasquadra').on(t.fantasquadraId), index('movimenti_fm_operazione').on(t.operazioneId)],
);

export const cambiConvocati = pgTable(
  'cambi_convocati',
  {
    id: id(),
    contrattoId: integer('contratto_id')
      .notNull()
      .references(() => contratti.id),
    fantasquadraId: integer('fantasquadra_id')
      .notNull()
      .references(() => fantasquadre.id),
    periodoId: integer('periodo_id')
      .notNull()
      .references(() => periodi.id),
    azione: azioneConvocatoEnum().notNull(),
    /** Vero se conta per il limite di cambi del periodo. */
    conteggiato: boolean().notNull(),
    creatoIl: istante('creato_il').notNull().defaultNow(),
  },
  (t) => [index('cambi_convocati_squadra_periodo').on(t.fantasquadraId, t.periodoId)],
);

/** Tutte le versioni caricate del regolamento: vale l'ultima. */
export const regolamento = pgTable('regolamento', {
  id: id(),
  markdown: text().notNull(),
  caricatoIl: istante('caricato_il').notNull().defaultNow(),
});

/** Copie complete dei dati, create prima di ripristini e import massivi; si tengono le ultime 10. */
export const backup = pgTable('backup', {
  id: id(),
  motivo: text().notNull(),
  dati: jsonb().notNull(),
  creatoIl: istante('creato_il').notNull().defaultNow(),
});

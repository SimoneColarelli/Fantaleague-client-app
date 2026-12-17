// Migrazione dei dati dell'app v1 nel database v2 (docs/progettazione-v2.md §10).
//
// Seed = stato dopo l'asta del 07/09/2026 (non è un'operazione); poi i due
// scambi di settembre registrati con il motore delle operazioni; infine i
// convocati live. La verifica confronta il risultato con l'app v1.

import { and, count, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import * as s from '../../db/schema';
import { proponiAssociazioni } from '../../src/domain/asta';
import { scadenzaContratto } from '../../src/domain/date';
import { FASCE_PREDEFINITE, numeroFascia } from '../../src/domain/fasce';
import { chiaveSquadra, leggiFileLeghe } from '../../src/domain/fileLeghe';
import type { GiocatoreListone } from '../../src/domain/listone';
import { PARAMETRI_PREDEFINITI, type DataIso } from '../../src/domain/tipi';
import { normalizzaQuotazione } from '../../src/domain/valore';
import type { DatiApi } from '../../src/shared/api';
import { vistaLega } from '../../src/shared/lega';
import { sostituisciImmagineTabellaFasce } from '../../src/shared/regolamento';
import type { Db } from '../db';
import { leggiDati } from '../letture';
import { periodoCorrente } from '../operazioni/comuni';
import { registraScambioDefinitivo } from '../operazioni/scambioDefinitivo';

/** Data dell'asta da cui parte il seed. */
export const DATA_ASTA_V1 = '2026-09-07';

/**
 * Nomi delle squadre su Leghe diversi dai nomi nell'app, indicati dall'utente il 17/12/2026.
 * Si salvano in `nome_leghe`: servono per leggere i file di Leghe e per l'export (§5.9, §5.17).
 */
export const NOMI_LEGHE: Readonly<Record<string, string>> = {
  'DeLorean FC': 'Delorian FC',
  'U.S. Cremonegre': 'curatta',
};

/** Nomi del data.json v1 scritti diversamente nel listone (§10.2). */
export const ALIAS_NOMI_V1: Readonly<Record<string, string>> = { Tornquist: 'Tornqvist' };

const schemaDatiV1 = z.object({
  fantasquadre: z.array(
    z.object({
      id: z.number().int(),
      nome: z.string(),
      fm: z.number().int(),
      campionati: z.number().int(),
      coppe: z.number().int(),
      supercoppe: z.number().int(),
      deleted: z.boolean(),
    }),
  ),
  giocatori: z.array(
    z.object({
      id: z.number().int(),
      nome: z.string(),
      fantasquadra_id: z.number().int(),
      spesa: z.number().int(),
      data_acquisto: z.string(),
      fascia: z.union([z.string(), z.number()]),
      quotazione: z.number(),
      dq: z.number(),
      valore_svincolo: z.number().int(),
      scadenza_contratto: z.string(),
      in_prestito_a: z.string().nullable(),
      prestito_a_fantasquadra_id: z.number().int().nullable(),
      inizio_prestito: z.string().nullable(),
      fine_prestito: z.string().nullable(),
      convocato: z.boolean(),
      in_serie_a: z.boolean(),
      deleted: z.boolean(),
    }),
  ),
});

export type DatiV1 = z.infer<typeof schemaDatiV1>;
export type GiocatoreV1 = DatiV1['giocatori'][number];

/** Controlla la forma dei dati v1 (da `/api/players` o da `data.json`). */
export function leggiDatiV1(json: unknown): DatiV1 {
  const esito = schemaDatiV1.safeParse(json);
  if (!esito.success) {
    throw new ErroreMigrazione(esito.error.issues.map((i) => `Dati v1 non validi in ${i.path.join('.')}: ${i.message}`));
  }
  return esito.data;
}

export interface InputMigrazioneV1 {
  datiV1: DatiV1;
  /** Fogli "Tutti" e "Ceduti" del listone. */
  listone: { tutti: readonly GiocatoreListone[]; ceduti: readonly GiocatoreListone[] };
  /** Csv di Leghe con le rose dopo l'asta del 07/09/2026. */
  fileAsta: string;
  /** Regolamento v1 in markdown. */
  regolamento: string;
  oggi: DataIso;
}

export interface ScambioMigrato {
  data: DataIso;
  operazioneId: number;
  acquisti: { nome: string; daFantasquadraId: number; aFantasquadraId: number; prezzo: number }[];
}

export interface RiepilogoMigrazione {
  fantasquadre: number;
  giocatori: number;
  scambi: ScambioMigrato[];
  convocati: number;
  avvisi: string[];
}

export class ErroreMigrazione extends Error {
  constructor(readonly problemi: string[]) {
    super(problemi.join('\n'));
    this.name = 'ErroreMigrazione';
  }
}

/** Toglie accenti, spazi ai bordi e maiuscole, per confrontare i nomi. */
function chiaveNome(nome: string): string {
  return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLocaleLowerCase('it');
}

function nomeNelListone(nomeV1: string): string {
  return ALIAS_NOMI_V1[nomeV1.trim()] ?? nomeV1.trim();
}

/** Cerca un giocatore v1 nel listone: prima in "Tutti", poi in "Ceduti". */
function trovaNelListone(
  nomeV1: string,
  listone: InputMigrazioneV1['listone'],
): { giocatore: GiocatoreListone | null; problema: string | null } {
  const nome = nomeNelListone(nomeV1);
  for (const foglio of [listone.tutti, listone.ceduti]) {
    let trovati = foglio.filter((g) => g.nome === nome);
    if (trovati.length === 0) trovati = foglio.filter((g) => chiaveNome(g.nome) === chiaveNome(nome));
    if (trovati.length === 1) return { giocatore: trovati[0]!, problema: null };
    if (trovati.length > 1) {
      return { giocatore: null, problema: `${nomeV1}: più giocatori con questo nome nel listone.` };
    }
  }
  return { giocatore: null, problema: `${nomeV1}: non trovato nel listone.` };
}

/** Situazioni che la migrazione non sa ricostruire: meglio fermarsi che sbagliare. */
function controllaDatiV1(dati: DatiV1): string[] {
  const problemi: string[] = [];
  if (dati.fantasquadre.length === 0) problemi.push('Nessuna fantasquadra nei dati v1.');
  const idSquadre = new Set(dati.fantasquadre.map((q) => q.id));
  const nomi = new Set<string>();
  for (const g of dati.giocatori) {
    const chi = `${g.nome} (id v1 ${g.id})`;
    if (g.deleted) problemi.push(`${chi}: giocatore eliminato, non gestito dalla migrazione.`);
    if (g.in_prestito_a || g.prestito_a_fantasquadra_id !== null) {
      problemi.push(`${chi}: è in prestito, caso non gestito dalla migrazione.`);
    }
    if (g.dq !== 0) problemi.push(`${chi}: dq ${g.dq} diverso da 0, la migrazione parte dall'asta e non lo ricostruisce.`);
    if (!idSquadre.has(g.fantasquadra_id)) problemi.push(`${chi}: fantasquadra ${g.fantasquadra_id} inesistente.`);
    if (nomi.has(g.nome)) problemi.push(`${chi}: nome ripetuto.`);
    nomi.add(g.nome);
  }
  return problemi;
}

/** Svuota tutte le tabelle, solo se dopo la migrazione non è cambiato niente. */
export async function azzeraDatabase(tx: Db): Promise<void> {
  const [parametri] = await tx.select({ versione: s.parametri.versione }).from(s.parametri);
  if (parametri && parametri.versione > 1) {
    throw new ErroreMigrazione([
      `Il database è stato modificato dopo la migrazione (versione dei dati ${parametri.versione}): non lo azzero.`,
    ]);
  }
  await tx.execute(sql`truncate table
    ${s.righeOperazione}, ${s.cambiConvocati}, ${s.movimentiFm}, ${s.prestiti}, ${s.contratti},
    ${s.operazioni}, ${s.periodi}, ${s.giocatori}, ${s.fantasquadre}, ${s.fasce}, ${s.parametri},
    ${s.regolamento}, ${s.backup}
    restart identity cascade`);
}

export async function databaseVuoto(db: Db): Promise<boolean> {
  const [{ squadre }] = (await db.select({ squadre: count() }).from(s.fantasquadre)) as [{ squadre: number }];
  return Number(squadre) === 0;
}

/**
 * Esegue la migrazione. Va chiamata dentro una transazione, su un database
 * vuoto: se qualcosa non torna lancia `ErroreMigrazione` con l'elenco completo.
 */
export async function migraDatiV1(tx: Db, input: InputMigrazioneV1): Promise<RiepilogoMigrazione> {
  const { datiV1, oggi } = input;
  const problemi = controllaDatiV1(datiV1);
  if (problemi.length > 0) throw new ErroreMigrazione(problemi);
  if (!(await databaseVuoto(tx))) throw new ErroreMigrazione(['Il database non è vuoto.']);

  const avvisi: string[] = [];

  // Fantasquadre, nell'ordine degli id v1.
  const squadreV1 = [...datiV1.fantasquadre].sort((a, b) => a.id - b.id);
  const squadreInserite = await tx
    .insert(s.fantasquadre)
    .values(
      squadreV1.map((q) => ({
        nome: q.nome.trim(),
        nomeLeghe: NOMI_LEGHE[q.nome.trim()] ?? null,
        campionati: q.campionati,
        coppe: q.coppe,
        supercoppe: q.supercoppe,
        attiva: !q.deleted,
      })),
    )
    .returning({ id: s.fantasquadre.id, nome: s.fantasquadre.nome });
  const idPerNome = new Map(squadreInserite.map((q) => [q.nome, q.id]));
  const idSquadra = new Map(squadreV1.map((q) => [q.id, idPerNome.get(q.nome.trim())!]));

  // Rose dopo l'asta, dal file di Leghe.
  const fileAsta = leggiFileLeghe(input.fileAsta);
  if (fileAsta.errori.length > 0) throw new ErroreMigrazione(fileAsta.errori.map((e) => `File post asta: ${e}`));
  const associazioni = proponiAssociazioni(
    [...new Set(fileAsta.righe.map((r) => r.squadra))],
    squadreV1.map((q) => ({
      id: idSquadra.get(q.id)!,
      nome: q.nome.trim(),
      nomeLeghe: NOMI_LEGHE[q.nome.trim()] ?? null,
    })),
  );
  const asta = new Map<number, { fantasquadraId: number; prezzo: number }>();
  for (const r of fileAsta.righe) {
    const fantasquadraId = associazioni[chiaveSquadra(r.squadra)];
    if (fantasquadraId === undefined) problemi.push(`File post asta: squadra «${r.squadra}» non riconosciuta.`);
    else if (asta.has(r.idFantacalcio)) problemi.push(`File post asta: id ${r.idFantacalcio} ripetuto.`);
    else asta.set(r.idFantacalcio, { fantasquadraId, prezzo: r.valore });
  }

  // Anagrafica dal listone e acquisto all'asta di ogni giocatore v1.
  interface Abbinato {
    v1: GiocatoreV1;
    listone: GiocatoreListone;
    astaFantasquadraId: number;
    prezzoAsta: number;
  }
  const abbinati: Abbinato[] = [];
  const idAbbinati = new Set<number>();
  for (const g of [...datiV1.giocatori].sort((a, b) => a.id - b.id)) {
    const { giocatore, problema } = trovaNelListone(g.nome, input.listone);
    if (!giocatore) {
      problemi.push(problema!);
      continue;
    }
    if (idAbbinati.has(giocatore.idFantacalcio)) {
      problemi.push(`${g.nome}: l'id ${giocatore.idFantacalcio} è già stato abbinato a un altro giocatore.`);
      continue;
    }
    idAbbinati.add(giocatore.idFantacalcio);
    const acquisto = asta.get(giocatore.idFantacalcio);
    if (!acquisto) {
      problemi.push(`${g.nome} (id ${giocatore.idFantacalcio}): non compare nel file post asta.`);
      continue;
    }
    const squadraAttuale = idSquadra.get(g.fantasquadra_id)!;
    if (g.data_acquisto === DATA_ASTA_V1) {
      if (acquisto.fantasquadraId !== squadraAttuale || acquisto.prezzo !== g.spesa) {
        problemi.push(`${g.nome}: acquisto all'asta diverso tra file post asta e dati v1.`);
      }
    } else if (acquisto.fantasquadraId === squadraAttuale) {
      problemi.push(`${g.nome}: risulta acquistato il ${g.data_acquisto} ma era già della squadra dall'asta.`);
    }
    abbinati.push({ v1: g, listone: giocatore, astaFantasquadraId: acquisto.fantasquadraId, prezzoAsta: acquisto.prezzo });
  }
  for (const idFantacalcio of asta.keys()) {
    if (!idAbbinati.has(idFantacalcio)) {
      problemi.push(`File post asta: l'id ${idFantacalcio} non corrisponde a nessun giocatore dei dati v1.`);
    }
  }
  if (problemi.length > 0) throw new ErroreMigrazione(problemi);

  // Parametri, fasce e periodo corrente (non mercato).
  await tx.insert(s.parametri).values({ id: 1, ...PARAMETRI_PREDEFINITI, versione: 0 });
  await tx.insert(s.fasce).values([...FASCE_PREDEFINITE]);
  await tx.insert(s.periodi).values({ tipo: 'non_mercato' });

  // Giocatori e contratti del seed (dopo l'asta).
  // Inserimenti in blocco: verso Neon ogni query è un viaggio di andata e ritorno.
  const giocatoriInseriti = await tx
    .insert(s.giocatori)
    .values(
      abbinati.map((a) => ({
        idFantacalcio: a.listone.idFantacalcio,
        nome: a.listone.nome,
        ruoli: a.listone.ruoli,
        ruolo: a.listone.ruolo,
        squadraSerieA: a.listone.squadraSerieA,
        inSerieA: a.v1.in_serie_a,
      })),
    )
    .returning({ id: s.giocatori.id, idFantacalcio: s.giocatori.idFantacalcio });
  const idPerFantacalcio = new Map(giocatoriInseriti.map((g) => [g.idFantacalcio, g.id]));
  const idGiocatore = new Map(abbinati.map((a) => [a.v1.id, idPerFantacalcio.get(a.listone.idFantacalcio)!]));

  const contrattiInseriti = await tx
    .insert(s.contratti)
    .values(
      abbinati.map((a) => ({
        giocatoreId: idGiocatore.get(a.v1.id)!,
        fantasquadraId: a.astaFantasquadraId,
        operazioneAcquistoId: null,
        dataAcquisto: DATA_ASTA_V1,
        prezzoAcquisto: a.prezzoAsta,
        fascia: numeroFascia(a.prezzoAsta, FASCE_PREDEFINITE),
        // Per i giocatori scambiati è la quotazione usata nello scambio, l'unica nota.
        quotazione: normalizzaQuotazione(a.v1.quotazione),
        dq: 0,
        valoreSvincolo: a.prezzoAsta,
        scadenza: scadenzaContratto(DATA_ASTA_V1),
        convocato: false,
      })),
    )
    .returning({ id: s.contratti.id, giocatoreId: s.contratti.giocatoreId });
  const idContrattoPerGiocatore = new Map(contrattiInseriti.map((c) => [c.giocatoreId, c.id]));
  const idContrattoSeed = new Map(abbinati.map((a) => [a.v1.id, idContrattoPerGiocatore.get(idGiocatore.get(a.v1.id)!)!]));

  // FM: un saldo iniziale per squadra (gli scambi di settembre non avevano conguaglio).
  await tx.insert(s.movimentiFm).values(
    squadreV1.map((q) => ({
      fantasquadraId: idSquadra.get(q.id)!,
      operazioneId: null,
      importo: q.fm,
      causale: 'Saldo iniziale',
      data: DATA_ASTA_V1,
    })),
  );

  // Scambi successivi all'asta, uno per data, con il motore delle operazioni.
  const scambiati = abbinati.filter((a) => a.v1.data_acquisto !== DATA_ASTA_V1);
  const date = [...new Set(scambiati.map((a) => a.v1.data_acquisto))].sort();
  const scambi: ScambioMigrato[] = [];
  for (const data of date) {
    const giocatori = scambiati.filter((a) => a.v1.data_acquisto === data);
    const squadre = [
      ...new Set(giocatori.flatMap((a) => [a.astaFantasquadraId, idSquadra.get(a.v1.fantasquadra_id)!])),
    ].sort((x, y) => x - y);
    if (squadre.length !== 2) {
      throw new ErroreMigrazione([`Scambio del ${data}: coinvolge ${squadre.length} squadre invece di 2.`]);
    }
    const [squadraAId, squadraBId] = squadre as [number, number];
    const daCedere = (cedente: number) =>
      giocatori
        .filter((a) => a.astaFantasquadraId === cedente)
        .map((a) => ({
          contrattoId: idContrattoSeed.get(a.v1.id)!,
          quotazione: normalizzaQuotazione(a.v1.quotazione),
          inSerieA: a.v1.in_serie_a,
        }));
    const esito = await registraScambioDefinitivo(
      { tx, oggi, periodo: await periodoCorrente(tx) },
      {
        squadraAId,
        squadraBId,
        cedutiDaA: daCedere(squadraAId),
        cedutiDaB: daCedere(squadraBId),
        conguaglio: null,
        data,
      },
    );
    if (!esito.ok) throw new ErroreMigrazione(esito.errori.map((e) => `Scambio del ${data}: ${e}`));
    scambi.push({
      data,
      operazioneId: esito.valore.operazioneId,
      acquisti: esito.valore.acquisti.map((a) => ({
        nome: a.nome,
        daFantasquadraId: a.daFantasquadraId,
        aFantasquadraId: a.aFantasquadraId,
        prezzo: a.prezzo,
      })),
    });
  }

  // Convocati live, sui contratti aperti.
  const convocati = abbinati.filter((a) => a.v1.convocato).map((a) => idGiocatore.get(a.v1.id)!);
  if (convocati.length > 0) {
    await tx
      .update(s.contratti)
      .set({ convocato: true })
      .where(and(isNull(s.contratti.chiusoIl), inArray(s.contratti.giocatoreId, convocati)));
    await tx
      .update(s.contratti)
      .set({ convocato: false })
      .where(and(isNull(s.contratti.chiusoIl), notInArray(s.contratti.giocatoreId, convocati)));
  }

  // Regolamento, con il segnaposto al posto dell'immagine della tabella fasce.
  const regolamento = sostituisciImmagineTabellaFasce(input.regolamento);
  if (!regolamento.sostituita) avvisi.push('Nel regolamento non c\'era l\'immagine della tabella fasce da sostituire.');
  await tx.insert(s.regolamento).values({ markdown: regolamento.markdown });

  // Versione 1: il punto di partenza. Ogni modifica successiva la fa crescere.
  await tx.update(s.parametri).set({ versione: 1 }).where(eq(s.parametri.id, 1));

  return {
    fantasquadre: squadreV1.length,
    giocatori: abbinati.length,
    scambi,
    convocati: convocati.length,
    avvisi,
  };
}

export interface ConfrontoSquadra {
  nome: string;
  fm: number;
  valoreRosa: number;
  patrimonio: number;
  rosa: number;
  convocati: number;
}

/** Valori di ogni squadra secondo l'app v1 (§10.6). */
export function valoriSquadreV1(dati: DatiV1): ConfrontoSquadra[] {
  return dati.fantasquadre
    .filter((q) => !q.deleted)
    .map((q) => {
      const proprietari = dati.giocatori.filter((g) => !g.deleted && g.fantasquadra_id === q.id);
      const inRosa = dati.giocatori.filter(
        (g) =>
          !g.deleted &&
          g.in_serie_a &&
          ((g.fantasquadra_id === q.id && !g.prestito_a_fantasquadra_id) || g.prestito_a_fantasquadra_id === q.id),
      );
      const valoreRosa = proprietari.reduce((t, g) => t + g.valore_svincolo, 0);
      return {
        nome: q.nome.trim(),
        fm: q.fm,
        valoreRosa,
        patrimonio: q.fm + valoreRosa,
        rosa: inRosa.length,
        convocati: inRosa.filter((g) => g.convocato).length,
      };
    });
}

/** Valori di ogni squadra calcolati dai dati v2, con le regole del dominio. */
export function valoriSquadreV2(dati: DatiApi, oggi: DataIso): ConfrontoSquadra[] {
  return vistaLega(dati, oggi).squadre.map((q) => ({
    nome: q.squadra.nome,
    fm: q.valori.fm,
    valoreRosa: q.valori.valoreRosa,
    patrimonio: q.valori.patrimonio,
    rosa: q.riepilogo.rosa,
    convocati: q.riepilogo.convocati,
  }));
}

/**
 * Confronta il database con i dati v1 (§10.6): per ogni squadra FM, valore
 * rosa, patrimonio, rosa e convocati; per ogni giocatore il contratto aperto.
 * Restituisce l'elenco delle differenze, vuoto se tutto coincide.
 */
export async function verificaMigrazioneV1(db: Db, datiV1: DatiV1, oggi: DataIso): Promise<string[]> {
  const dati = await leggiDati(db);
  const differenze: string[] = [];

  const v2PerNome = new Map(valoriSquadreV2(dati, oggi).map((q) => [q.nome, q]));
  for (const v1 of valoriSquadreV1(datiV1)) {
    const v2 = v2PerNome.get(v1.nome);
    if (!v2) {
      differenze.push(`${v1.nome}: squadra mancante.`);
      continue;
    }
    for (const campo of ['fm', 'valoreRosa', 'patrimonio', 'rosa', 'convocati'] as const) {
      if (v1[campo] !== v2[campo]) differenze.push(`${v1.nome}: ${campo} ${v2[campo]} invece di ${v1[campo]}.`);
    }
  }

  const nomeSquadraV1 = new Map(datiV1.fantasquadre.map((q) => [q.id, q.nome.trim()]));
  const nomeSquadraV2 = new Map(dati.fantasquadre.map((q) => [q.id, q.nome]));
  const contrattiPerNome = new Map(dati.contratti.map((c) => [c.giocatore.nome, c]));
  if (dati.contratti.length !== datiV1.giocatori.length) {
    differenze.push(`Contratti aperti: ${dati.contratti.length} invece di ${datiV1.giocatori.length}.`);
  }
  for (const g of datiV1.giocatori) {
    const c = contrattiPerNome.get(nomeNelListone(g.nome));
    if (!c) {
      differenze.push(`${g.nome}: contratto aperto mancante.`);
      continue;
    }
    const attesi: [string, unknown, unknown][] = [
      ['fantasquadra', nomeSquadraV2.get(c.fantasquadraId), nomeSquadraV1.get(g.fantasquadra_id)],
      ['prezzo', c.prezzoAcquisto, g.spesa],
      ['valore', c.valoreSvincolo, g.valore_svincolo],
      ['quotazione', c.quotazione, normalizzaQuotazione(g.quotazione)],
      ['dq', c.dq, g.dq],
      ['fascia', c.fascia, Number(g.fascia)],
      ['data di acquisto', c.dataAcquisto, g.data_acquisto],
      ['scadenza', c.scadenza, g.scadenza_contratto],
      ['convocato', c.convocato, g.convocato],
      ['in Serie A', c.giocatore.inSerieA, g.in_serie_a],
    ];
    for (const [campo, v2, v1] of attesi) {
      if (v2 !== v1) differenze.push(`${g.nome}: ${campo} ${String(v2)} invece di ${String(v1)}.`);
    }
  }
  return differenze;
}

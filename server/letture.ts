// Letture per le API pubbliche (§7). Restituiscono dati grezzi, senza valori
// che dipendono dalla data di oggi: così una risposta in cache resta giusta.

import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import * as s from '../db/schema';
import { FASCE_PREDEFINITE } from '../src/domain/fasce';
import { PARAMETRI_PREDEFINITI } from '../src/domain/tipi';
import {
  MAX_RIGHE_RIASSUNTO,
  type DatiApi,
  type MovimentoFmApi,
  type OperazioneApi,
  type OperazioniApi,
  type RegolamentoApi,
  type RigaOperazioneApi,
  type StatoContratto,
  type StoricoGiocatoreApi,
  type TipoOperazione,
} from '../src/shared/api';
import type { Db } from './db';

/** Istante in formato ISO (UTC), uguale con tutti i driver. */
function istanteIso(colonna: PgColumn): SQL<string> {
  return sql<string>`to_char(${colonna} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
}

/** Versione dei dati: cresce a ogni modifica. */
export async function leggiVersione(db: Db): Promise<number> {
  const [riga] = await db
    .select({ versione: s.parametri.versione })
    .from(s.parametri)
    .where(eq(s.parametri.id, 1));
  return riga?.versione ?? 0;
}

export async function leggiDati(db: Db): Promise<DatiApi> {
  const periodoCorrente = db.select({ id: s.periodi.id }).from(s.periodi).where(isNull(s.periodi.fine));

  const [righeParametri, righeFasce, squadre, saldi, periodi, contratti, cambi] = await Promise.all([
    db.select().from(s.parametri).where(eq(s.parametri.id, 1)),
    db.select().from(s.fasce).orderBy(asc(s.fasce.numero)),
    db.select().from(s.fantasquadre).orderBy(asc(s.fantasquadre.id)),
    db
      .select({
        fantasquadraId: s.movimentiFm.fantasquadraId,
        fm: sql<number>`coalesce(sum(${s.movimentiFm.importo}), 0)`.mapWith(Number),
      })
      .from(s.movimentiFm)
      .groupBy(s.movimentiFm.fantasquadraId),
    db
      .select({ id: s.periodi.id, tipo: s.periodi.tipo, inizio: istanteIso(s.periodi.inizio) })
      .from(s.periodi)
      .where(isNull(s.periodi.fine)),
    db
      .select({ contratto: s.contratti, giocatore: s.giocatori, prestito: s.prestiti })
      .from(s.contratti)
      .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
      .leftJoin(s.prestiti, and(eq(s.prestiti.contrattoId, s.contratti.id), isNull(s.prestiti.chiusoIl)))
      .where(isNull(s.contratti.chiusoIl))
      .orderBy(asc(s.contratti.id)),
    db
      .select({
        id: s.cambiConvocati.id,
        fantasquadraId: s.cambiConvocati.fantasquadraId,
        giocatoreId: s.giocatori.id,
        nome: s.giocatori.nome,
        ruolo: s.giocatori.ruolo,
        ruoli: s.giocatori.ruoli,
        azione: s.cambiConvocati.azione,
        conteggiato: s.cambiConvocati.conteggiato,
        il: istanteIso(s.cambiConvocati.creatoIl),
      })
      .from(s.cambiConvocati)
      .innerJoin(s.contratti, eq(s.contratti.id, s.cambiConvocati.contrattoId))
      .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
      .where(inArray(s.cambiConvocati.periodoId, periodoCorrente))
      .orderBy(desc(s.cambiConvocati.creatoIl), asc(s.cambiConvocati.id)),
  ]);

  const parametri = righeParametri[0];
  const fmPerSquadra = new Map(saldi.map((r) => [r.fantasquadraId, r.fm]));
  const periodo = periodi[0];

  return {
    versione: parametri?.versione ?? 0,
    periodo: periodo ? { id: periodo.id, tipo: periodo.tipo, inizio: periodo.inizio } : null,
    parametri: parametri
      ? {
          maxRosa: parametri.maxRosa,
          minRosa: parametri.minRosa,
          maxConvocati: parametri.maxConvocati,
          minConvocati: parametri.minConvocati,
          minPortieri: parametri.minPortieri,
          maxCambiNonMercato: parametri.maxCambiNonMercato,
        }
      : { ...PARAMETRI_PREDEFINITI },
    fasce: righeFasce.length > 0 ? righeFasce : [...FASCE_PREDEFINITE],
    fantasquadre: squadre.map((q) => ({
      id: q.id,
      nome: q.nome,
      fm: fmPerSquadra.get(q.id) ?? 0,
      campionati: q.campionati,
      coppe: q.coppe,
      supercoppe: q.supercoppe,
      attiva: q.attiva,
    })),
    contratti: contratti.map(({ contratto: c, giocatore: g, prestito: p }) => ({
      id: c.id,
      giocatore: {
        id: g.id,
        idFantacalcio: g.idFantacalcio,
        nome: g.nome,
        ruoli: g.ruoli,
        ruolo: g.ruolo,
        squadraSerieA: g.squadraSerieA,
        inSerieA: g.inSerieA,
      },
      fantasquadraId: c.fantasquadraId,
      dataAcquisto: c.dataAcquisto,
      prezzoAcquisto: c.prezzoAcquisto,
      fascia: c.fascia,
      quotazione: c.quotazione,
      dq: c.dq,
      valoreSvincolo: c.valoreSvincolo,
      scadenza: c.scadenza,
      prolungato: c.prolungato,
      prolungabile: c.prolungabile,
      convocato: c.convocato,
      prestito: p ? { id: p.id, fantasquadraId: p.fantasquadraId, dataInizio: p.dataInizio, dataFine: p.dataFine } : null,
    })),
    cambiConvocati: cambi,
  };
}

export async function leggiRegolamento(db: Db): Promise<RegolamentoApi> {
  const [riga] = await db
    .select({ markdown: s.regolamento.markdown, caricatoIl: istanteIso(s.regolamento.caricatoIl) })
    .from(s.regolamento)
    .orderBy(desc(s.regolamento.id))
    .limit(1);
  return riga ?? { markdown: '', caricatoIl: null };
}

/** Operazioni non annullate che hanno coinvolto un giocatore, dalla più vecchia. */
export async function leggiStorico(db: Db, giocatoreId: number): Promise<StoricoGiocatoreApi | null> {
  const [giocatore] = await db
    .select({ id: s.giocatori.id })
    .from(s.giocatori)
    .where(eq(s.giocatori.id, giocatoreId));
  if (!giocatore) return null;

  const righe = await db
    .select({ riga: s.righeOperazione, operazione: s.operazioni })
    .from(s.righeOperazione)
    .innerJoin(s.operazioni, eq(s.operazioni.id, s.righeOperazione.operazioneId))
    .where(and(eq(s.righeOperazione.giocatoreId, giocatoreId), isNull(s.operazioni.annullataIl)))
    .orderBy(asc(s.operazioni.data), asc(s.operazioni.id), asc(s.righeOperazione.id));

  return {
    giocatoreId,
    voci: righe.map(({ riga: r, operazione: o }) => ({
      operazioneId: o.id,
      tipo: o.tipo as TipoOperazione,
      data: o.data,
      stagione: o.stagione,
      fantasquadraAId: o.fantasquadraAId,
      fantasquadraBId: o.fantasquadraBId,
      daFantasquadraId: r.daFantasquadraId,
      aFantasquadraId: r.aFantasquadraId,
      prima: (r.prima as StatoContratto | null) ?? null,
      dopo: (r.dopo as StatoContratto | null) ?? null,
      dettagli: (r.dettagli as Record<string, unknown> | null) ?? null,
      clausoleDettagli: o.clausoleDettagli,
    })),
  };
}

type RigaOperazioneDb = typeof s.operazioni.$inferSelect;

/**
 * Operazioni con righe e movimenti FM. Senza `complete`, le operazioni con
 * più di MAX_RIGHE_RIASSUNTO righe (aggiornamenti, asta) ne riportano solo
 * il conteggio e i giocatori: le righe si leggono dal dettaglio.
 */
export async function costruisciOperazioni(
  db: Db,
  operazioni: RigaOperazioneDb[],
  complete: boolean,
): Promise<OperazioneApi[]> {
  if (operazioni.length === 0) return [];
  const ids = operazioni.map((o) => o.id);
  const [righe, movimenti] = await Promise.all([
    db
      .select({ riga: s.righeOperazione, nome: s.giocatori.nome, ruolo: s.giocatori.ruolo, ruoli: s.giocatori.ruoli })
      .from(s.righeOperazione)
      .leftJoin(s.giocatori, eq(s.giocatori.id, s.righeOperazione.giocatoreId))
      .where(inArray(s.righeOperazione.operazioneId, ids))
      .orderBy(asc(s.righeOperazione.id)),
    db
      .select({
        operazioneId: s.movimentiFm.operazioneId,
        fantasquadraId: s.movimentiFm.fantasquadraId,
        importo: s.movimentiFm.importo,
        causale: s.movimentiFm.causale,
      })
      .from(s.movimentiFm)
      .where(inArray(s.movimentiFm.operazioneId, ids))
      .orderBy(asc(s.movimentiFm.id)),
  ]);

  const righePerOperazione = new Map<number, RigaOperazioneApi[]>();
  for (const { riga: r, nome, ruolo, ruoli } of righe) {
    const elenco = righePerOperazione.get(r.operazioneId) ?? [];
    elenco.push({
      giocatoreId: r.giocatoreId,
      nome,
      ruolo,
      ruoli: ruoli ?? [],
      daFantasquadraId: r.daFantasquadraId,
      aFantasquadraId: r.aFantasquadraId,
      prima: (r.prima as StatoContratto | null) ?? null,
      dopo: (r.dopo as StatoContratto | null) ?? null,
      dettagli: (r.dettagli as Record<string, unknown> | null) ?? null,
    });
    righePerOperazione.set(r.operazioneId, elenco);
  }
  const movimentiPerOperazione = new Map<number, MovimentoFmApi[]>();
  for (const { operazioneId, ...m } of movimenti) {
    if (operazioneId === null) continue;
    const elenco = movimentiPerOperazione.get(operazioneId) ?? [];
    elenco.push(m);
    movimentiPerOperazione.set(operazioneId, elenco);
  }

  return operazioni.map((o) => {
    const righeOp = righePerOperazione.get(o.id) ?? [];
    return {
      id: o.id,
      tipo: o.tipo as TipoOperazione,
      data: o.data,
      stagione: o.stagione,
      fantasquadraAId: o.fantasquadraAId,
      fantasquadraBId: o.fantasquadraBId,
      fmImporto: o.fmImporto,
      fmPagatoDa: o.fmPagatoDa,
      clausoleDettagli: o.clausoleDettagli,
      etichetta: o.etichetta,
      righe: complete || righeOp.length <= MAX_RIGHE_RIASSUNTO ? righeOp : null,
      numeroRighe: righeOp.length,
      giocatoreIds: [...new Set(righeOp.flatMap((r) => (r.giocatoreId === null ? [] : [r.giocatoreId])))],
      movimentiFm: movimentiPerOperazione.get(o.id) ?? [],
    };
  });
}

/** Stagione nel formato `2026-27`. */
export function isStagioneValida(stagione: string): boolean {
  const m = /^(\d{4})-(\d{2})$/.exec(stagione);
  return !!m && (Number(m[1]) + 1) % 100 === Number(m[2]);
}

/**
 * Operazioni di una stagione, dalla più recente per data. Senza stagione
 * vale la più recente con operazioni: dipende dai dati, non dalla data di
 * oggi, così la risposta in cache resta giusta.
 */
export async function leggiOperazioni(db: Db, stagione?: string): Promise<OperazioniApi> {
  const stagioni = (
    await db
      .selectDistinct({ stagione: s.operazioni.stagione })
      .from(s.operazioni)
      .where(isNull(s.operazioni.annullataIl))
      .orderBy(desc(s.operazioni.stagione))
  ).map((r) => r.stagione);
  const scelta = stagione ?? stagioni[0] ?? null;
  const operazioni = scelta
    ? await db
        .select()
        .from(s.operazioni)
        .where(and(eq(s.operazioni.stagione, scelta), isNull(s.operazioni.annullataIl)))
        .orderBy(desc(s.operazioni.data), desc(s.operazioni.id))
    : [];
  return { stagione: scelta, stagioni, operazioni: await costruisciOperazioni(db, operazioni, false) };
}

/** Dettaglio di un'operazione non annullata, con tutte le righe. */
export async function leggiOperazione(db: Db, id: number): Promise<OperazioneApi | null> {
  const operazioni = await db
    .select()
    .from(s.operazioni)
    .where(and(eq(s.operazioni.id, id), isNull(s.operazioni.annullataIl)));
  return (await costruisciOperazioni(db, operazioni, true))[0] ?? null;
}

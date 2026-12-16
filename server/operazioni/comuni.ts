// Letture e scritture comuni al motore delle operazioni.

import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import { stagioneDi } from '../../src/domain/date';
import { FASCE_PREDEFINITE } from '../../src/domain/fasce';
import { somma } from '../../src/domain/numeri';
import { AVVISO_MERCATO_CHIUSO } from '../../src/domain/scadenze';
import type { ContrattoOperazione, DataIso, Fascia, MovimentoFm, Ruolo, Squadra } from '../../src/domain/tipi';
import type { AnteprimaOperazioneApi } from '../../src/shared/admin';
import type { RigaOperazioneApi, StatoContratto, TipoOperazione, TipoPeriodo } from '../../src/shared/api';
import type { Db } from '../db';

/** Contratto aperto con quanto serve alle operazioni e ai controlli. */
export interface ContrattoCaricato extends ContrattoOperazione {
  ruolo: Ruolo;
  ruoli: string[];
  fascia: number;
  dq: number;
  inSerieA: boolean;
  prolungato: boolean;
  prolungabile: boolean;
  prestitoId: number | null;
}

/** Fantasquadre con il saldo FM (somma dei movimenti). */
export async function caricaSquadre(db: Db, ids?: readonly number[]): Promise<Squadra[]> {
  // Con il join drizzle qualifica le colonne: in una sottoquery correlata su
  // una sola tabella scriverebbe `"id"` e il confronto userebbe l'id sbagliato.
  const righe = await db
    .select({
      id: s.fantasquadre.id,
      nome: s.fantasquadre.nome,
      fm: sql<number>`coalesce(sum(${s.movimentiFm.importo}), 0)`.mapWith(Number),
    })
    .from(s.fantasquadre)
    .leftJoin(s.movimentiFm, eq(s.movimentiFm.fantasquadraId, s.fantasquadre.id))
    .where(ids ? inArray(s.fantasquadre.id, [...ids]) : undefined)
    .groupBy(s.fantasquadre.id)
    .orderBy(asc(s.fantasquadre.id));
  return righe;
}

export async function caricaFasce(db: Db): Promise<Fascia[]> {
  const righe = await db.select().from(s.fasce).orderBy(asc(s.fasce.numero));
  return righe.length > 0 ? righe : [...FASCE_PREDEFINITE];
}

/** Contratti aperti indicati, con l'eventuale prestito aperto. */
export async function caricaContratti(db: Db, contrattoIds: readonly number[]): Promise<Map<number, ContrattoCaricato>> {
  if (contrattoIds.length === 0) return new Map();
  const righe = await db
    .select({ contratto: s.contratti, giocatore: s.giocatori, prestito: s.prestiti })
    .from(s.contratti)
    .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
    .leftJoin(s.prestiti, and(eq(s.prestiti.contrattoId, s.contratti.id), isNull(s.prestiti.chiusoIl)))
    .where(and(inArray(s.contratti.id, [...contrattoIds]), isNull(s.contratti.chiusoIl)));

  return new Map(
    righe.map(({ contratto: c, giocatore: g, prestito: p }) => [
      c.id,
      {
        contrattoId: c.id,
        giocatoreId: g.id,
        nome: g.nome,
        fantasquadraId: c.fantasquadraId,
        prezzo: c.prezzoAcquisto,
        valoreSvincolo: c.valoreSvincolo,
        quotazione: c.quotazione,
        dataAcquisto: c.dataAcquisto,
        scadenza: c.scadenza,
        convocato: c.convocato,
        prestito: p ? { fantasquadraId: p.fantasquadraId, dataInizio: p.dataInizio, dataFine: p.dataFine } : null,
        ruolo: g.ruolo,
        ruoli: g.ruoli,
        fascia: c.fascia,
        dq: c.dq,
        inSerieA: g.inSerieA,
        prolungato: c.prolungato,
        prolungabile: c.prolungabile,
        prestitoId: p?.id ?? null,
      },
    ]),
  );
}

export async function periodoCorrente(db: Db): Promise<{ id: number; tipo: 'mercato' | 'non_mercato' } | null> {
  const [periodo] = await db
    .select({ id: s.periodi.id, tipo: s.periodi.tipo })
    .from(s.periodi)
    .where(isNull(s.periodi.fine));
  return periodo ?? null;
}

/** Ogni scrittura incrementa la versione dei dati (§3.5, §7 "Concorrenza"). */
export async function incrementaVersione(db: Db): Promise<number> {
  const [riga] = await db
    .update(s.parametri)
    .set({ versione: sql`${s.parametri.versione} + 1` })
    .where(eq(s.parametri.id, 1))
    .returning({ versione: s.parametri.versione });
  if (!riga) throw new Error('Parametri mancanti: il database non è stato inizializzato.');
  return riga.versione;
}

/** Valori di un contratto da salvare in `righe_operazione` (prima o dopo). */
export function statoContratto(c: {
  fantasquadraId: number;
  prezzoAcquisto: number;
  valoreSvincolo: number;
  quotazione: number;
  dq: number;
  fascia: number;
  scadenza: string;
  convocato: boolean;
}): StatoContratto {
  return {
    fantasquadraId: c.fantasquadraId,
    prezzoAcquisto: c.prezzoAcquisto,
    valoreSvincolo: c.valoreSvincolo,
    quotazione: c.quotazione,
    dq: c.dq,
    fascia: c.fascia,
    scadenza: c.scadenza,
    convocato: c.convocato,
  };
}

/** Stato di un contratto caricato, per `righe_operazione`. */
export function statoCaricato(c: ContrattoCaricato): StatoContratto {
  return {
    fantasquadraId: c.fantasquadraId,
    prezzoAcquisto: c.prezzo,
    valoreSvincolo: c.valoreSvincolo,
    quotazione: c.quotazione,
    dq: c.dq,
    fascia: c.fascia,
    scadenza: c.scadenza,
    convocato: c.convocato,
  };
}

/** Dove si legge per preparare un'operazione: il database o la transazione di scrittura. */
export interface ContestoOperazione {
  tx: Db;
  oggi: DataIso;
  periodo: { id: number; tipo: TipoPeriodo } | null;
}

/** Contesto per un'anteprima: legge dal database, senza transazione. */
export async function contestoAnteprima(db: Db, oggi: DataIso): Promise<ContestoOperazione> {
  return { tx: db, oggi, periodo: await periodoCorrente(db) };
}

/** Avviso per le operazioni di mercato registrate a mercato chiuso (§5.11). */
export function avvisiMercato(ctx: ContestoOperazione): string[] {
  return ctx.periodo?.tipo === 'mercato' ? [] : [AVVISO_MERCATO_CHIUSO];
}

/** Riga da scrivere: quella mostrata, più i riferimenti a contratti e prestiti. */
export interface RigaPiano extends RigaOperazioneApi {
  contrattoPrimaId: number | null;
  contrattoDopoId: number | null;
  prestitoId: number | null;
}

/**
 * Operazione verificata e calcolata: serve all'anteprima così com'è e alla
 * conferma, che la scrive. Le righe dei contratti o prestiti che nascono con
 * l'operazione ricevono gli id al momento della scrittura.
 */
export interface PianoOperazione {
  valori: {
    tipo: TipoOperazione;
    data: DataIso;
    fantasquadraAId?: number | null;
    fantasquadraBId?: number | null;
    fmImporto?: number | null;
    fmPagatoDa?: number | null;
    clausoleDettagli?: string | null;
    etichetta?: string | null;
  };
  righe: RigaPiano[];
  movimentiFm: MovimentoFm[];
  /** Squadre coinvolte, con gli FM di prima. */
  squadre: Squadra[];
  avvisi: string[];
}

export function rigaApi({ contrattoPrimaId: _p, contrattoDopoId: _d, prestitoId: _r, ...riga }: RigaPiano): RigaOperazioneApi {
  return riga;
}

export function anteprimaOperazione(piano: PianoOperazione): AnteprimaOperazioneApi {
  const v = piano.valori;
  return {
    operazione: {
      id: 0,
      tipo: v.tipo,
      data: v.data,
      stagione: stagioneDi(v.data),
      fantasquadraAId: v.fantasquadraAId ?? null,
      fantasquadraBId: v.fantasquadraBId ?? null,
      fmImporto: v.fmImporto ?? null,
      fmPagatoDa: v.fmPagatoDa ?? null,
      clausoleDettagli: v.clausoleDettagli ?? null,
      etichetta: v.etichetta ?? null,
      righe: piano.righe.map(rigaApi),
      numeroRighe: piano.righe.length,
      giocatoreIds: piano.righe.flatMap((r) => (r.giocatoreId === null ? [] : [r.giocatoreId])),
      movimentiFm: piano.movimentiFm,
    },
    fm: piano.squadre.map((q) => ({
      fantasquadraId: q.id,
      prima: q.fm,
      dopo: q.fm + somma(piano.movimentiFm.filter((m) => m.fantasquadraId === q.id).map((m) => m.importo)),
    })),
    avvisi: piano.avvisi,
  };
}

/** Scrive la riga dell'operazione e i movimenti FM; restituisce l'id dell'operazione. */
export async function inserisciOperazione(ctx: ContestoOperazione, piano: PianoOperazione): Promise<number> {
  const v = piano.valori;
  const [operazione] = await ctx.tx
    .insert(s.operazioni)
    .values({
      ...v,
      clausoleDettagli: v.clausoleDettagli?.trim() || null,
      stagione: stagioneDi(v.data),
      periodoId: ctx.periodo?.id ?? null,
    })
    .returning({ id: s.operazioni.id });
  const operazioneId = operazione!.id;
  if (piano.movimentiFm.length > 0) {
    await ctx.tx
      .insert(s.movimentiFm)
      .values(piano.movimentiFm.map((m) => ({ ...m, operazioneId, data: v.data })));
  }
  return operazioneId;
}

export async function inserisciRiga(tx: Db, operazioneId: number, riga: RigaPiano): Promise<void> {
  await tx.insert(s.righeOperazione).values({
    operazioneId,
    giocatoreId: riga.giocatoreId,
    daFantasquadraId: riga.daFantasquadraId,
    aFantasquadraId: riga.aFantasquadraId,
    contrattoPrimaId: riga.contrattoPrimaId,
    contrattoDopoId: riga.contrattoDopoId,
    prestitoId: riga.prestitoId,
    prima: riga.prima,
    dopo: riga.dopo,
    dettagli: riga.dettagli,
  });
}

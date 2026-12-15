// Letture e scritture comuni al motore delle operazioni.

import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import { FASCE_PREDEFINITE } from '../../src/domain/fasce';
import type { ContrattoOperazione, Fascia, Squadra } from '../../src/domain/tipi';
import type { StatoContratto } from '../../src/shared/api';
import type { Db } from '../db';

/** Contratto aperto con quanto serve alle operazioni e ai controlli. */
export interface ContrattoCaricato extends ContrattoOperazione {
  fascia: number;
  dq: number;
  inSerieA: boolean;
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
        fascia: c.fascia,
        dq: c.dq,
        inSerieA: g.inSerieA,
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

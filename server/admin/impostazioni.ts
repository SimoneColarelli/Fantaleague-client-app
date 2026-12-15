// Impostazioni della lega (§8 "Impostazioni"): parametri e fasce con doppia
// conferma, chiusura dei prolungamenti, nomi e palmarès delle fantasquadre,
// regolamento.

import { and, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import { validaFasce } from '../../src/domain/fasce';
import { validaParametri } from '../../src/domain/parametri';
import type { Fascia, Parametri } from '../../src/domain/tipi';
import { PAROLA_CONFERMA, type RichiestaFantasquadra } from '../../src/shared/admin';
import type { Db } from '../db';
import { ErroreScrittura, type ContestoScrittura } from '../scritture';

export function verificaParolaConferma(conferma: string, attesa = PAROLA_CONFERMA): void {
  if (conferma.trim() !== attesa) {
    throw new ErroreScrittura(422, `Per confermare scrivi ${attesa} nell'apposito campo.`);
  }
}

export async function salvaParametri(ctx: ContestoScrittura, parametri: Parametri, conferma: string): Promise<void> {
  verificaParolaConferma(conferma);
  const errori = validaParametri(parametri);
  if (errori.length > 0) throw new ErroreScrittura(422, 'Parametri non validi.', errori);
  await ctx.tx.update(s.parametri).set(parametri).where(eq(s.parametri.id, 1));
}

/**
 * Le fasce nuove valgono per i nuovi acquisti e per i calcoli successivi;
 * le fasce già assegnate ai contratti non cambiano (§5.3).
 */
export async function salvaFasce(ctx: ContestoScrittura, fasce: Fascia[], conferma: string): Promise<void> {
  verificaParolaConferma(conferma);
  const errori = validaFasce(fasce);
  if (errori.length > 0) throw new ErroreScrittura(422, 'Tabella delle fasce non valida.', errori);
  await ctx.tx.delete(s.fasce);
  await ctx.tx.insert(s.fasce).values(fasce);
}

/** Contratti aperti che si possono ancora prolungare (§5.6). */
export async function contrattiProlungabili(db: Db): Promise<number> {
  const [riga] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(s.contratti)
    .where(and(isNull(s.contratti.chiusoIl), eq(s.contratti.prolungabile, true), eq(s.contratti.prolungato, false)));
  return riga?.n ?? 0;
}

/**
 * "Chiudi prolungamenti" (§5.6), definitivo e con doppia conferma: nessun
 * contratto aperto si può più prolungare. I contratti acquistati dopo
 * nascono di nuovo prolungabili. Restituisce quanti contratti cambiano.
 */
export async function chiudiProlungamenti(ctx: ContestoScrittura, conferma: string): Promise<number> {
  verificaParolaConferma(conferma);
  const daChiudere = await contrattiProlungabili(ctx.tx);
  if (daChiudere === 0) throw new ErroreScrittura(422, 'Non ci sono contratti da chiudere: i prolungamenti sono già chiusi.');
  await ctx.tx
    .update(s.contratti)
    .set({ prolungabile: false })
    .where(and(isNull(s.contratti.chiusoIl), eq(s.contratti.prolungabile, true)));
  return daChiudere;
}

export async function salvaFantasquadra(
  ctx: ContestoScrittura,
  id: number,
  dati: Omit<RichiestaFantasquadra, 'versione'>,
): Promise<void> {
  const [esistente] = await ctx.tx
    .select({ id: s.fantasquadre.id })
    .from(s.fantasquadre)
    .where(eq(s.fantasquadre.id, id));
  if (!esistente) throw new ErroreScrittura(404, 'Fantasquadra non trovata.');

  const nome = dati.nome.trim();
  const nomeLeghe = dati.nomeLeghe?.trim() || null;
  const nomi = [nome, ...(nomeLeghe ? [nomeLeghe] : [])].map((n) => n.toLowerCase());
  const [doppione] = await ctx.tx
    .select({ nome: s.fantasquadre.nome })
    .from(s.fantasquadre)
    .where(
      and(
        ne(s.fantasquadre.id, id),
        or(inArray(sql`lower(${s.fantasquadre.nome})`, nomi), inArray(sql`lower(${s.fantasquadre.nomeLeghe})`, nomi)),
      ),
    );
  if (doppione) {
    throw new ErroreScrittura(
      422,
      `Il nome è già usato da ${doppione.nome}: ogni fantasquadra deve avere nomi diversi.`,
    );
  }

  await ctx.tx
    .update(s.fantasquadre)
    .set({
      nome,
      nomeLeghe,
      campionati: dati.campionati,
      coppe: dati.coppe,
      supercoppe: dati.supercoppe,
    })
    .where(eq(s.fantasquadre.id, id));
}

/** Si conservano tutte le versioni del regolamento: vale l'ultima. */
export async function caricaRegolamento(ctx: ContestoScrittura, markdown: string): Promise<void> {
  if (markdown.trim() === '') throw new ErroreScrittura(422, 'Il file del regolamento è vuoto.');
  await ctx.tx.insert(s.regolamento).values({ markdown });
}

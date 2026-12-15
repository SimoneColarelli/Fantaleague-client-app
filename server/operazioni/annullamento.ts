// Annulla ultima operazione (§5.14): vale solo per la più recente e si può
// ripetere per tornare indietro un passo alla volta. Ripristina i valori
// salvati in `righe_operazione`, riapre o elimina contratti e prestiti,
// cancella i movimenti FM. Non tocca i cambi manuali fatti nel frattempo
// (convocato, Serie A). L'operazione resta nel database, segnata come annullata.

import { and, desc, eq, gt, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import { formattaData } from '../../src/domain/date';
import type { DataIso } from '../../src/domain/tipi';
import type { StatoContratto, TipoOperazione } from '../../src/shared/api';
import type { Db } from '../db';
import { chiudiPrestitiScaduti, ErroreScrittura, type ContestoScrittura } from '../scritture';
import { ripristinaAggiornamento, TIPI_AGGIORNAMENTO } from './aggiornamento';

/** Tipi che si possono annullare; gli import arrivano con le fasi successive. */
const ANNULLABILI: ReadonlySet<TipoOperazione> = new Set<TipoOperazione>([
  'scambio_definitivo',
  'scambio_prestiti',
  'svincolo',
  'prolungamento',
  'fine_prestito',
  'movimento_fm',
  ...TIPI_AGGIORNAMENTO,
]);

const NOMI_TIPI: Partial<Record<TipoOperazione, string>> = {
  asta: "l'asta",
  scadenze_contratti: 'le scadenze dei contratti',
};

export interface OperazioneDaAnnullare {
  id: number;
  tipo: TipoOperazione;
}

/**
 * Ultima operazione registrata e non annullata. Le fine prestito automatiche
 * (prestito arrivato alla data di fine) non contano: si ripeterebbero alla
 * scrittura successiva.
 */
export async function ultimaOperazione(db: Db): Promise<OperazioneDaAnnullare | null> {
  const recenti = await db
    .select({ id: s.operazioni.id, tipo: s.operazioni.tipo })
    .from(s.operazioni)
    .where(isNull(s.operazioni.annullataIl))
    .orderBy(desc(s.operazioni.id))
    .limit(50);
  const fini = recenti.filter((o) => o.tipo === 'fine_prestito').map((o) => o.id);
  const automatiche = new Set(
    fini.length === 0
      ? []
      : (
          await db
            .select({ id: s.prestiti.operazioneChiusuraId })
            .from(s.prestiti)
            .where(and(inArray(s.prestiti.operazioneChiusuraId, fini), eq(s.prestiti.motivoChiusura, 'scadenza')))
        ).map((p) => p.id),
  );
  return recenti.find((o) => !automatiche.has(o.id)) ?? null;
}

/** Motivi per cui l'operazione non si può annullare; vuoto se si può. */
export async function verificaAnnullamento(db: Db, op: OperazioneDaAnnullare, oggi: DataIso): Promise<string[]> {
  if (!ANNULLABILI.has(op.tipo)) {
    return [`Non si può ancora annullare ${NOMI_TIPI[op.tipo] ?? 'questa operazione'}.`];
  }
  const errori: string[] = [];

  const prestitiCreati = await db
    .select({ prestito: s.prestiti, nome: s.giocatori.nome })
    .from(s.prestiti)
    .innerJoin(s.contratti, eq(s.contratti.id, s.prestiti.contrattoId))
    .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
    .where(eq(s.prestiti.operazioneId, op.id));
  for (const { prestito: p, nome } of prestitiCreati) {
    if (p.chiusoIl !== null || p.dataFine < oggi) {
      errori.push(
        `Il prestito di ${nome} è già finito il ${formattaData(p.chiusoIl ?? p.dataFine)}: lo scambio non si può più annullare.`,
      );
    }
  }

  const contrattiCreati = await db
    .select({ contratto: s.contratti, nome: s.giocatori.nome })
    .from(s.contratti)
    .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
    .where(eq(s.contratti.operazioneAcquistoId, op.id));
  const idCreati = contrattiCreati.map((c) => c.contratto.id);
  for (const { contratto, nome } of contrattiCreati) {
    if (contratto.chiusoIl !== null) errori.push(`Il contratto di ${nome} è già stato chiuso da un'altra operazione.`);
  }
  if (idCreati.length > 0) {
    const inPrestito = await db
      .select({ nome: s.giocatori.nome })
      .from(s.prestiti)
      .innerJoin(s.contratti, eq(s.contratti.id, s.prestiti.contrattoId))
      .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
      .where(inArray(s.prestiti.contrattoId, idCreati));
    for (const { nome } of inPrestito) errori.push(`${nome} è stato prestato dopo questa operazione.`);
  }

  // Un contratto chiuso dall'operazione si riapre solo se il giocatore non ne ha un altro.
  const chiusi = await db
    .select({ giocatoreId: s.contratti.giocatoreId, nome: s.giocatori.nome })
    .from(s.contratti)
    .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
    .where(eq(s.contratti.operazioneChiusuraId, op.id));
  if (chiusi.length > 0) {
    const aperti = await db
      .select({ giocatoreId: s.contratti.giocatoreId })
      .from(s.contratti)
      .where(
        and(
          isNull(s.contratti.chiusoIl),
          inArray(
            s.contratti.giocatoreId,
            chiusi.map((c) => c.giocatoreId),
          ),
          idCreati.length > 0 ? notInArray(s.contratti.id, idCreati) : undefined,
        ),
      );
    const conContratto = new Set(aperti.map((a) => a.giocatoreId));
    for (const c of chiusi) {
      if (conContratto.has(c.giocatoreId)) errori.push(`${c.nome} ha già un altro contratto aperto.`);
    }
  }
  return errori;
}

/** Vero se il mercato è stato chiuso dopo l'operazione, cioè se dopo è iniziato un periodo di non mercato. */
async function mercatoChiusoDopoOperazione(db: Db, operazioneId: number): Promise<boolean> {
  const [op] = await db
    .select({ periodoId: s.operazioni.periodoId })
    .from(s.operazioni)
    .where(eq(s.operazioni.id, operazioneId));
  const [chiusura] = await db
    .select({ id: s.periodi.id })
    .from(s.periodi)
    .where(and(eq(s.periodi.tipo, 'non_mercato'), gt(s.periodi.id, op?.periodoId ?? 0)))
    .limit(1);
  return chiusura !== undefined;
}

const CAMPI_STATO = [
  'fantasquadraId',
  'prezzoAcquisto',
  'valoreSvincolo',
  'quotazione',
  'dq',
  'fascia',
  'scadenza',
] as const satisfies readonly (keyof StatoContratto)[];

export async function annullaOperazione(ctx: ContestoScrittura, operazioneId: number): Promise<OperazioneDaAnnullare> {
  const { tx } = ctx;
  const op = await ultimaOperazione(tx);
  if (!op || op.id !== operazioneId) {
    throw new ErroreScrittura(409, "L'ultima operazione è cambiata nel frattempo: ricarica la pagina.");
  }
  const errori = await verificaAnnullamento(tx, op, ctx.oggi);
  if (errori.length > 0) throw new ErroreScrittura(422, "L'operazione non si può annullare.", errori);

  const righe = await tx.select().from(s.righeOperazione).where(eq(s.righeOperazione.operazioneId, op.id));
  if (TIPI_AGGIORNAMENTO.has(op.tipo)) {
    // Centinaia di righe: si ripristinano con poche istruzioni.
    await ripristinaAggiornamento(tx, righe);
    return concludiAnnullamento(ctx, op);
  }

  // 1. Contratti nati con l'operazione: si eliminano. I cambi dei convocati
  //    fatti nel frattempo passano al contratto di prima, così restano contati.
  const creati = (
    await tx.select({ id: s.contratti.id }).from(s.contratti).where(eq(s.contratti.operazioneAcquistoId, op.id))
  ).map((c) => c.id);
  if (creati.length > 0) {
    for (const r of righe) {
      if (r.contrattoDopoId !== null && r.contrattoPrimaId !== null && creati.includes(r.contrattoDopoId)) {
        await tx
          .update(s.cambiConvocati)
          .set({ contrattoId: r.contrattoPrimaId })
          .where(eq(s.cambiConvocati.contrattoId, r.contrattoDopoId));
      }
    }
    await tx.delete(s.cambiConvocati).where(inArray(s.cambiConvocati.contrattoId, creati));
    await tx
      .update(s.righeOperazione)
      .set({ contrattoPrimaId: null })
      .where(inArray(s.righeOperazione.contrattoPrimaId, creati));
    await tx
      .update(s.righeOperazione)
      .set({ contrattoDopoId: null })
      .where(inArray(s.righeOperazione.contrattoDopoId, creati));
    await tx.delete(s.contratti).where(inArray(s.contratti.id, creati));
  }

  // 2. Contratti chiusi dall'operazione: si riaprono. Se nel frattempo il
  //    mercato è stato chiuso, i prolungamenti restano chiusi anche per loro.
  const mercatoChiusoDopo = await mercatoChiusoDopoOperazione(tx, op.id);
  await tx
    .update(s.contratti)
    .set({
      chiusoIl: null,
      motivoChiusura: null,
      operazioneChiusuraId: null,
      ...(mercatoChiusoDopo ? { prolungabile: false } : {}),
    })
    .where(eq(s.contratti.operazioneChiusuraId, op.id));

  // 3. Prestiti nati con l'operazione: si eliminano.
  const prestitiCreati = (
    await tx.select({ id: s.prestiti.id }).from(s.prestiti).where(eq(s.prestiti.operazioneId, op.id))
  ).map((p) => p.id);
  if (prestitiCreati.length > 0) {
    await tx
      .update(s.righeOperazione)
      .set({ prestitoId: null })
      .where(inArray(s.righeOperazione.prestitoId, prestitiCreati));
    await tx.delete(s.prestiti).where(inArray(s.prestiti.id, prestitiCreati));
  }

  // 4. Prestiti chiusi dall'operazione (riscatto, fine anticipata): si riaprono.
  await tx
    .update(s.prestiti)
    .set({ chiusoIl: null, motivoChiusura: null, operazioneChiusuraId: null })
    .where(eq(s.prestiti.operazioneChiusuraId, op.id));

  // 5. Contratti modificati senza cambiare (prolungamento, inizio o fine di un
  //    prestito): tornano i valori di prima; il convocato solo se nel frattempo
  //    nessuno l'ha cambiato a mano.
  for (const r of righe) {
    if (r.contrattoPrimaId === null || r.contrattoPrimaId !== r.contrattoDopoId || !r.prima || !r.dopo) continue;
    const prima = r.prima as StatoContratto;
    const dopo = r.dopo as StatoContratto;
    const [attuale] = await tx
      .select({ convocato: s.contratti.convocato })
      .from(s.contratti)
      .where(eq(s.contratti.id, r.contrattoPrimaId));
    if (!attuale) continue;
    await tx
      .update(s.contratti)
      .set({
        ...Object.fromEntries(CAMPI_STATO.map((campo) => [campo, prima[campo]])),
        ...(attuale.convocato === dopo.convocato ? { convocato: prima.convocato } : {}),
        ...(op.tipo === 'prolungamento' ? { prolungato: false } : {}),
      })
      .where(eq(s.contratti.id, r.contrattoPrimaId));
  }

  // 6. Serie A cambiata dallo scambio: torna com'era, se nessuno l'ha cambiata a mano.
  for (const r of righe) {
    const d = r.dettagli as { inSerieAPrima?: unknown; inSerieADopo?: unknown } | null;
    if (r.giocatoreId === null || typeof d?.inSerieAPrima !== 'boolean' || d.inSerieAPrima === d.inSerieADopo) continue;
    await tx
      .update(s.giocatori)
      .set({ inSerieA: d.inSerieAPrima })
      .where(and(eq(s.giocatori.id, r.giocatoreId), eq(s.giocatori.inSerieA, d.inSerieADopo as boolean)));
  }

  return concludiAnnullamento(ctx, op);
}

/** 7. Movimenti FM e operazione, poi i prestiti finiti per data. */
async function concludiAnnullamento(ctx: ContestoScrittura, op: OperazioneDaAnnullare): Promise<OperazioneDaAnnullare> {
  await ctx.tx.delete(s.movimentiFm).where(eq(s.movimentiFm.operazioneId, op.id));
  await ctx.tx
    .update(s.operazioni)
    .set({ annullataIl: sql`now()` })
    .where(eq(s.operazioni.id, op.id));

  // Un prestito riaperto può essere già finito per data: si chiude subito.
  await chiudiPrestitiScaduti(ctx);
  return op;
}

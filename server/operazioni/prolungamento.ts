// Prolungamento del contratto (§5.6) e fine anticipata di un prestito (§5.7):
// operazioni su un solo contratto.

import { and, eq, isNull } from 'drizzle-orm';
import * as s from '../../db/schema';
import { verificaDataOperazione } from '../../src/domain/date';
import { verificaFinePrestito } from '../../src/domain/prestiti';
import { calcolaProlungamento } from '../../src/domain/prolungamento';
import { fallito, riuscito, type DataIso, type Esito } from '../../src/domain/tipi';
import {
  caricaContratti,
  caricaSquadre,
  inserisciOperazione,
  inserisciRiga,
  statoCaricato,
  type ContestoOperazione,
  type PianoOperazione,
} from './comuni';

export interface RichiestaProlungamento {
  contrattoId: number;
  data: DataIso;
}

export async function preparaProlungamento(
  ctx: ContestoOperazione,
  richiesta: RichiestaProlungamento,
): Promise<Esito<PianoOperazione>> {
  const c = (await caricaContratti(ctx.tx, [richiesta.contrattoId])).get(richiesta.contrattoId);
  if (!c) return fallito([`Contratto ${richiesta.contrattoId} non trovato o già chiuso.`]);
  const [squadra] = await caricaSquadre(ctx.tx, [c.fantasquadraId]);
  if (!squadra) return fallito(['Fantasquadra non trovata.']);

  const erroriData = verificaDataOperazione(richiesta.data, ctx.oggi);
  const esito = calcolaProlungamento(squadra, {
    contrattoId: c.contrattoId,
    nome: c.nome,
    fantasquadraId: c.fantasquadraId,
    prezzo: c.prezzo,
    dataAcquisto: c.dataAcquisto,
    scadenza: c.scadenza,
    prolungato: c.prolungato,
    prolungabile: c.prolungabile,
  });
  if (!esito.ok || erroriData.length > 0) return fallito([...erroriData, ...(esito.ok ? [] : esito.errori)]);

  const prima = statoCaricato(c);
  const { costo, percentuale, nuovaScadenza, movimentiFm } = esito.valore;
  return riuscito({
    valori: {
      tipo: 'prolungamento',
      data: richiesta.data,
      fantasquadraAId: squadra.id,
      fmImporto: costo,
      fmPagatoDa: squadra.id,
    },
    righe: [
      {
        giocatoreId: c.giocatoreId,
        nome: c.nome,
        ruolo: c.ruolo,
        ruoli: c.ruoli,
        daFantasquadraId: null,
        aFantasquadraId: squadra.id,
        contrattoPrimaId: c.contrattoId,
        contrattoDopoId: c.contrattoId,
        prestitoId: null,
        prima,
        dopo: { ...prima, scadenza: nuovaScadenza },
        dettagli: { costo, percentuale },
      },
    ],
    movimentiFm,
    squadre: [squadra],
    avvisi: esito.avvisi,
  });
}

export async function registraProlungamento(
  ctx: ContestoOperazione,
  richiesta: RichiestaProlungamento,
): Promise<Esito<number>> {
  const esito = await preparaProlungamento(ctx, richiesta);
  if (!esito.ok) return esito;
  const piano = esito.valore;
  const riga = piano.righe[0]!;
  const operazioneId = await inserisciOperazione(ctx, piano);
  await ctx.tx
    .update(s.contratti)
    .set({ scadenza: riga.dopo!.scadenza, prolungato: true })
    .where(eq(s.contratti.id, richiesta.contrattoId));
  await inserisciRiga(ctx.tx, operazioneId, riga);
  return riuscito(operazioneId, piano.avvisi);
}

export interface RichiestaFinePrestito {
  prestitoId: number;
  data: DataIso;
}

export async function preparaFinePrestito(
  ctx: ContestoOperazione,
  richiesta: RichiestaFinePrestito,
): Promise<Esito<PianoOperazione>> {
  const [prestito] = await ctx.tx
    .select()
    .from(s.prestiti)
    .where(and(eq(s.prestiti.id, richiesta.prestitoId), isNull(s.prestiti.chiusoIl)));
  if (!prestito) return fallito(['Prestito non trovato o già finito.']);
  const c = (await caricaContratti(ctx.tx, [prestito.contrattoId])).get(prestito.contrattoId);
  if (!c) return fallito(['Il contratto del giocatore in prestito non è più aperto.']);

  const errori = verificaFinePrestito({ nome: c.nome, prestito, data: richiesta.data, oggi: ctx.oggi });
  if (errori.length > 0) return fallito(errori);

  const squadre = await caricaSquadre(ctx.tx, [c.fantasquadraId, prestito.fantasquadraId]);
  const prima = statoCaricato(c);
  return riuscito({
    valori: {
      tipo: 'fine_prestito',
      data: richiesta.data,
      fantasquadraAId: c.fantasquadraId,
      fantasquadraBId: prestito.fantasquadraId,
    },
    righe: [
      {
        giocatoreId: c.giocatoreId,
        nome: c.nome,
        ruolo: c.ruolo,
        ruoli: c.ruoli,
        daFantasquadraId: prestito.fantasquadraId,
        aFantasquadraId: c.fantasquadraId,
        contrattoPrimaId: c.contrattoId,
        contrattoDopoId: c.contrattoId,
        prestitoId: prestito.id,
        prima,
        dopo: { ...prima, convocato: false },
        dettagli: { motivo: 'anticipata', dataInizio: prestito.dataInizio, dataFine: prestito.dataFine },
      },
    ],
    movimentiFm: [],
    squadre,
    avvisi: [],
  });
}

export async function registraFinePrestito(
  ctx: ContestoOperazione,
  richiesta: RichiestaFinePrestito,
): Promise<Esito<number>> {
  const esito = await preparaFinePrestito(ctx, richiesta);
  if (!esito.ok) return esito;
  const piano = esito.valore;
  const riga = piano.righe[0]!;
  const operazioneId = await inserisciOperazione(ctx, piano);
  await ctx.tx
    .update(s.prestiti)
    .set({ chiusoIl: richiesta.data, motivoChiusura: 'anticipata', operazioneChiusuraId: operazioneId })
    .where(eq(s.prestiti.id, richiesta.prestitoId));
  await ctx.tx.update(s.contratti).set({ convocato: false }).where(eq(s.contratti.id, riga.contrattoPrimaId!));
  await inserisciRiga(ctx.tx, operazioneId, riga);
  return riuscito(operazioneId, piano.avvisi);
}

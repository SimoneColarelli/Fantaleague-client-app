// Svincolo (§5.8): la squadra incassa il valore di svincolo e il contratto si
// chiude; il giocatore resta nello storico.

import { eq } from 'drizzle-orm';
import * as s from '../../db/schema';
import { calcolaSvincolo } from '../../src/domain/svincolo';
import { fallito, riuscito, type DataIso, type Esito } from '../../src/domain/tipi';
import {
  avvisiMercato,
  caricaContratti,
  caricaSquadre,
  inserisciOperazione,
  inserisciRiga,
  statoCaricato,
  type ContestoOperazione,
  type PianoOperazione,
} from './comuni';

export interface RichiestaSvincolo {
  fantasquadraId: number;
  contrattoIds: readonly number[];
  data: DataIso;
  clausoleDettagli?: string | null;
}

export async function preparaSvincolo(
  ctx: ContestoOperazione,
  richiesta: RichiestaSvincolo,
): Promise<Esito<PianoOperazione>> {
  const [[squadra], contratti] = await Promise.all([
    caricaSquadre(ctx.tx, [richiesta.fantasquadraId]),
    caricaContratti(ctx.tx, richiesta.contrattoIds),
  ]);
  const errori: string[] = [];
  if (!squadra) errori.push('Fantasquadra non trovata.');
  for (const id of richiesta.contrattoIds) {
    if (!contratti.has(id)) errori.push(`Contratto ${id} non trovato o già chiuso.`);
  }
  if (errori.length > 0 || !squadra) return fallito(errori);

  const scelti = richiesta.contrattoIds.map((id) => contratti.get(id)!);
  const esito = calcolaSvincolo({ squadra, contratti: scelti, data: richiesta.data, oggi: ctx.oggi });
  if (!esito.ok) return esito;

  return riuscito({
    valori: {
      tipo: 'svincolo',
      data: richiesta.data,
      fantasquadraAId: squadra.id,
      clausoleDettagli: richiesta.clausoleDettagli,
    },
    righe: scelti.map((c) => ({
      giocatoreId: c.giocatoreId,
      nome: c.nome,
      ruolo: c.ruolo,
      ruoli: c.ruoli,
      daFantasquadraId: squadra.id,
      aFantasquadraId: null,
      contrattoPrimaId: c.contrattoId,
      contrattoDopoId: null,
      prestitoId: null,
      prima: statoCaricato(c),
      dopo: null,
      dettagli: { valoreSvincolo: c.valoreSvincolo },
    })),
    movimentiFm: esito.valore.movimentiFm,
    squadre: [squadra],
    avvisi: [...esito.avvisi, ...avvisiMercato(ctx)],
  });
}

export async function registraSvincolo(ctx: ContestoOperazione, richiesta: RichiestaSvincolo): Promise<Esito<number>> {
  const esito = await preparaSvincolo(ctx, richiesta);
  if (!esito.ok) return esito;
  const piano = esito.valore;
  const operazioneId = await inserisciOperazione(ctx, piano);
  for (const riga of piano.righe) {
    await ctx.tx
      .update(s.contratti)
      .set({ chiusoIl: richiesta.data, motivoChiusura: 'svincolato', operazioneChiusuraId: operazioneId })
      .where(eq(s.contratti.id, riga.contrattoPrimaId!));
    await inserisciRiga(ctx.tx, operazioneId, riga);
  }
  return riuscito(operazioneId, piano.avvisi);
}

// Registrazione di uno scambio definitivo (§5.5). Va chiamata dentro una
// transazione: se qualcosa fallisce non resta scritto nulla.

import { eq } from 'drizzle-orm';
import * as s from '../../db/schema';
import type { Pagamento } from '../../src/domain/controlli';
import { stagioneDi } from '../../src/domain/date';
import { calcolaScambioDefinitivo, type AcquistoScambio, type GiocatoreCeduto } from '../../src/domain/scambio';
import { AVVISO_MERCATO_CHIUSO } from '../../src/domain/scadenze';
import { fallito, riuscito, type DataIso, type Esito } from '../../src/domain/tipi';
import type { Db } from '../db';
import {
  caricaContratti,
  caricaFasce,
  caricaSquadre,
  incrementaVersione,
  periodoCorrente,
  statoContratto,
  type ContrattoCaricato,
} from './comuni';

export interface GiocatoreDaScambiare {
  contrattoId: number;
  /** Quotazione usata per ripartire il totale: di default quella del contratto. */
  quotazione?: number;
  /** Stato in Serie A dopo lo scambio: di default vero. */
  inSerieA?: boolean;
}

export interface RichiestaScambioDefinitivo {
  squadraAId: number;
  squadraBId: number;
  /** Giocatori che A cede a B. */
  cedutiDaA: readonly GiocatoreDaScambiare[];
  /** Giocatori che B cede ad A. */
  cedutiDaB: readonly GiocatoreDaScambiare[];
  conguaglio: Pagamento | null;
  data: DataIso;
  clausoleDettagli?: string | null;
}

export interface ScambioRegistrato {
  operazioneId: number;
  acquisti: AcquistoScambio[];
}

export async function registraScambioDefinitivo(
  tx: Db,
  richiesta: RichiestaScambioDefinitivo,
  oggi: DataIso,
): Promise<Esito<ScambioRegistrato>> {
  const tuttiIGiocatori = [...richiesta.cedutiDaA, ...richiesta.cedutiDaB];
  const [squadre, contratti, fasce, periodo] = await Promise.all([
    caricaSquadre(tx, [richiesta.squadraAId, richiesta.squadraBId]),
    caricaContratti(tx, tuttiIGiocatori.map((g) => g.contrattoId)),
    caricaFasce(tx),
    periodoCorrente(tx),
  ]);

  const squadraA = squadre.find((q) => q.id === richiesta.squadraAId);
  const squadraB = squadre.find((q) => q.id === richiesta.squadraBId);
  const errori: string[] = [];
  if (!squadraA || !squadraB) errori.push('Fantasquadra non trovata.');
  for (const g of tuttiIGiocatori) {
    if (!contratti.has(g.contrattoId)) errori.push(`Contratto ${g.contrattoId} non trovato o già chiuso.`);
  }
  if (errori.length > 0 || !squadraA || !squadraB) return fallito(errori);

  const ceduti = (giocatori: readonly GiocatoreDaScambiare[]): GiocatoreCeduto[] =>
    giocatori.map((g) => {
      const contratto = contratti.get(g.contrattoId)!;
      return { contratto, quotazione: g.quotazione ?? contratto.quotazione };
    });

  const esito = calcolaScambioDefinitivo({
    squadraA,
    squadraB,
    cedutiDaA: ceduti(richiesta.cedutiDaA),
    cedutiDaB: ceduti(richiesta.cedutiDaB),
    conguaglio: richiesta.conguaglio,
    data: richiesta.data,
    oggi,
    fasce,
  });
  if (!esito.ok) return esito;

  const [operazione] = await tx
    .insert(s.operazioni)
    .values({
      tipo: 'scambio_definitivo',
      data: richiesta.data,
      stagione: stagioneDi(richiesta.data),
      periodoId: periodo?.id ?? null,
      fantasquadraAId: squadraA.id,
      fantasquadraBId: squadraB.id,
      fmImporto: richiesta.conguaglio?.importo ?? null,
      fmPagatoDa: richiesta.conguaglio?.pagatoDa ?? null,
      clausoleDettagli: richiesta.clausoleDettagli?.trim() || null,
    })
    .returning({ id: s.operazioni.id });
  const operazioneId = operazione!.id;

  const inSerieA = new Map(tuttiIGiocatori.map((g) => [g.contrattoId, g.inSerieA ?? true]));
  const totali = new Map(esito.valore.totali.map((t) => [t.fantasquadraId, t.totale]));

  for (const acquisto of esito.valore.acquisti) {
    const vecchio: ContrattoCaricato = contratti.get(acquisto.contrattoCedutoId)!;

    await tx
      .update(s.contratti)
      .set({ chiusoIl: richiesta.data, motivoChiusura: 'ceduto', operazioneChiusuraId: operazioneId })
      .where(eq(s.contratti.id, vecchio.contrattoId));

    if (acquisto.riscatto && vecchio.prestitoId !== null) {
      await tx
        .update(s.prestiti)
        .set({ chiusoIl: richiesta.data, motivoChiusura: 'riscatto', operazioneChiusuraId: operazioneId })
        .where(eq(s.prestiti.id, vecchio.prestitoId));
    }

    const nuovo = {
      giocatoreId: acquisto.giocatoreId,
      fantasquadraId: acquisto.aFantasquadraId,
      operazioneAcquistoId: operazioneId,
      dataAcquisto: acquisto.dataAcquisto,
      prezzoAcquisto: acquisto.prezzo,
      fascia: acquisto.fascia,
      quotazione: acquisto.quotazione,
      dq: 0,
      valoreSvincolo: acquisto.prezzo,
      scadenza: acquisto.scadenza,
      prolungato: false,
      prolungabile: true,
      convocato: acquisto.convocato,
    };
    const [contrattoNuovo] = await tx.insert(s.contratti).values(nuovo).returning({ id: s.contratti.id });

    const serieA = inSerieA.get(vecchio.contrattoId)!;
    if (serieA !== vecchio.inSerieA) {
      await tx.update(s.giocatori).set({ inSerieA: serieA }).where(eq(s.giocatori.id, acquisto.giocatoreId));
    }

    await tx.insert(s.righeOperazione).values({
      operazioneId,
      giocatoreId: acquisto.giocatoreId,
      daFantasquadraId: acquisto.daFantasquadraId,
      aFantasquadraId: acquisto.aFantasquadraId,
      contrattoPrimaId: vecchio.contrattoId,
      contrattoDopoId: contrattoNuovo!.id,
      prestitoId: acquisto.riscatto ? vecchio.prestitoId : null,
      prima: statoContratto({
        fantasquadraId: vecchio.fantasquadraId,
        prezzoAcquisto: vecchio.prezzo,
        valoreSvincolo: vecchio.valoreSvincolo,
        quotazione: vecchio.quotazione,
        dq: vecchio.dq,
        fascia: vecchio.fascia,
        scadenza: vecchio.scadenza,
        convocato: vecchio.convocato,
      }),
      dopo: statoContratto(nuovo),
      dettagli: {
        quotazioneUsata: acquisto.quotazione,
        totale: totali.get(acquisto.aFantasquadraId) ?? null,
        riscatto: acquisto.riscatto,
        inSerieAPrima: vecchio.inSerieA,
        inSerieADopo: serieA,
      },
    });
  }

  if (esito.valore.movimentiFm.length > 0) {
    await tx.insert(s.movimentiFm).values(
      esito.valore.movimentiFm.map((m) => ({ ...m, operazioneId, data: richiesta.data })),
    );
  }

  await incrementaVersione(tx);

  const avvisi = [...esito.avvisi];
  if (periodo?.tipo !== 'mercato') avvisi.push(AVVISO_MERCATO_CHIUSO);
  return riuscito({ operazioneId, acquisti: esito.valore.acquisti }, avvisi);
}

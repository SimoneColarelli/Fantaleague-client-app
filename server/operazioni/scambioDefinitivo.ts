// Scambio definitivo (§5.5). `prepara` verifica e calcola senza scrivere
// (anteprima); `registra` ripete la verifica nella transazione e scrive.

import { eq } from 'drizzle-orm';
import * as s from '../../db/schema';
import type { Pagamento } from '../../src/domain/controlli';
import { calcolaScambioDefinitivo, type AcquistoScambio, type GiocatoreCeduto } from '../../src/domain/scambio';
import { fallito, riuscito, type DataIso, type Esito } from '../../src/domain/tipi';
import type { StatoContratto } from '../../src/shared/api';
import {
  avvisiMercato,
  caricaContratti,
  caricaFasce,
  caricaSquadre,
  inserisciOperazione,
  inserisciRiga,
  statoCaricato,
  type ContestoOperazione,
  type ContrattoCaricato,
  type PianoOperazione,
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

interface PianoScambio extends PianoOperazione {
  acquisti: { acquisto: AcquistoScambio; vecchio: ContrattoCaricato; inSerieA: boolean; dopo: StatoContratto }[];
}

export interface ScambioRegistrato {
  operazioneId: number;
  acquisti: AcquistoScambio[];
}

export async function preparaScambioDefinitivo(
  ctx: ContestoOperazione,
  richiesta: RichiestaScambioDefinitivo,
): Promise<Esito<PianoScambio>> {
  const tuttiIGiocatori = [...richiesta.cedutiDaA, ...richiesta.cedutiDaB];
  const [squadre, contratti, fasce] = await Promise.all([
    caricaSquadre(ctx.tx, [richiesta.squadraAId, richiesta.squadraBId]),
    caricaContratti(
      ctx.tx,
      tuttiIGiocatori.map((g) => g.contrattoId),
    ),
    caricaFasce(ctx.tx),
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
    oggi: ctx.oggi,
    fasce,
  });
  if (!esito.ok) return esito;

  const inSerieA = new Map(tuttiIGiocatori.map((g) => [g.contrattoId, g.inSerieA ?? true]));
  const totali = new Map(esito.valore.totali.map((t) => [t.fantasquadraId, t.totale]));

  const acquisti = esito.valore.acquisti.map((acquisto) => {
    const vecchio = contratti.get(acquisto.contrattoCedutoId)!;
    const dopo: StatoContratto = {
      fantasquadraId: acquisto.aFantasquadraId,
      prezzoAcquisto: acquisto.prezzo,
      valoreSvincolo: acquisto.prezzo,
      quotazione: acquisto.quotazione,
      dq: 0,
      fascia: acquisto.fascia,
      scadenza: acquisto.scadenza,
      convocato: acquisto.convocato,
    };
    return { acquisto, vecchio, inSerieA: inSerieA.get(vecchio.contrattoId)!, dopo };
  });

  return riuscito(
    {
      valori: {
        tipo: 'scambio_definitivo',
        data: richiesta.data,
        fantasquadraAId: squadraA.id,
        fantasquadraBId: squadraB.id,
        fmImporto: richiesta.conguaglio?.importo ?? null,
        fmPagatoDa: richiesta.conguaglio?.pagatoDa ?? null,
        clausoleDettagli: richiesta.clausoleDettagli,
      },
      righe: acquisti.map(({ acquisto, vecchio, inSerieA: serieA, dopo }) => ({
        giocatoreId: acquisto.giocatoreId,
        nome: vecchio.nome,
        ruolo: vecchio.ruolo,
        ruoli: vecchio.ruoli,
        daFantasquadraId: acquisto.daFantasquadraId,
        aFantasquadraId: acquisto.aFantasquadraId,
        contrattoPrimaId: vecchio.contrattoId,
        contrattoDopoId: null,
        prestitoId: acquisto.riscatto ? vecchio.prestitoId : null,
        prima: statoCaricato(vecchio),
        dopo,
        dettagli: {
          quotazioneUsata: acquisto.quotazione,
          totale: totali.get(acquisto.aFantasquadraId) ?? null,
          riscatto: acquisto.riscatto,
          inSerieAPrima: vecchio.inSerieA,
          inSerieADopo: serieA,
        },
      })),
      movimentiFm: esito.valore.movimentiFm,
      squadre: [squadraA, squadraB],
      avvisi: [...esito.avvisi, ...avvisiMercato(ctx)],
      acquisti,
    },
    [],
  );
}

/** Registra lo scambio. Va chiamata dentro una transazione: se qualcosa fallisce non resta scritto nulla. */
export async function registraScambioDefinitivo(
  ctx: ContestoOperazione,
  richiesta: RichiestaScambioDefinitivo,
): Promise<Esito<ScambioRegistrato>> {
  const esito = await preparaScambioDefinitivo(ctx, richiesta);
  if (!esito.ok) return esito;
  const piano = esito.valore;
  const { tx } = ctx;
  const operazioneId = await inserisciOperazione(ctx, piano);

  for (const [i, { acquisto, vecchio, inSerieA, dopo }] of piano.acquisti.entries()) {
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

    const [contrattoNuovo] = await tx
      .insert(s.contratti)
      .values({
        giocatoreId: acquisto.giocatoreId,
        fantasquadraId: dopo.fantasquadraId,
        operazioneAcquistoId: operazioneId,
        dataAcquisto: acquisto.dataAcquisto,
        prezzoAcquisto: dopo.prezzoAcquisto,
        fascia: dopo.fascia,
        quotazione: dopo.quotazione,
        dq: 0,
        valoreSvincolo: dopo.valoreSvincolo,
        scadenza: dopo.scadenza,
        prolungato: false,
        prolungabile: true,
        convocato: dopo.convocato,
      })
      .returning({ id: s.contratti.id });

    if (inSerieA !== vecchio.inSerieA) {
      await tx.update(s.giocatori).set({ inSerieA }).where(eq(s.giocatori.id, acquisto.giocatoreId));
    }

    await inserisciRiga(tx, operazioneId, { ...piano.righe[i]!, contrattoDopoId: contrattoNuovo!.id });
  }

  return riuscito({ operazioneId, acquisti: piano.acquisti.map((a) => a.acquisto) }, piano.avvisi);
}

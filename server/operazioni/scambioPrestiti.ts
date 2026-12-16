// Scambio di prestiti (§5.7): anche a senso unico. Proprietà e valori non
// cambiano; il giocatore diventa non convocato.

import { eq } from 'drizzle-orm';
import * as s from '../../db/schema';
import type { Pagamento } from '../../src/domain/controlli';
import { calcolaScambioPrestiti, type GiocatorePrestato } from '../../src/domain/prestiti';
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

export interface RichiestaScambioPrestiti {
  squadraAId: number;
  squadraBId: number;
  /** Giocatori che A presta a B. */
  prestatiDaA: readonly { contrattoId: number; dataFine: DataIso }[];
  /** Giocatori che B presta ad A. */
  prestatiDaB: readonly { contrattoId: number; dataFine: DataIso }[];
  pagamento: Pagamento | null;
  data: DataIso;
  clausoleDettagli?: string | null;
}

export async function preparaScambioPrestiti(
  ctx: ContestoOperazione,
  richiesta: RichiestaScambioPrestiti,
): Promise<Esito<PianoOperazione>> {
  const tutti = [...richiesta.prestatiDaA, ...richiesta.prestatiDaB];
  const [squadre, contratti] = await Promise.all([
    caricaSquadre(ctx.tx, [richiesta.squadraAId, richiesta.squadraBId]),
    caricaContratti(
      ctx.tx,
      tutti.map((g) => g.contrattoId),
    ),
  ]);
  const squadraA = squadre.find((q) => q.id === richiesta.squadraAId);
  const squadraB = squadre.find((q) => q.id === richiesta.squadraBId);
  const errori: string[] = [];
  if (!squadraA || !squadraB) errori.push('Fantasquadra non trovata.');
  for (const g of tutti) {
    if (!contratti.has(g.contrattoId)) errori.push(`Contratto ${g.contrattoId} non trovato o già chiuso.`);
  }
  if (errori.length > 0 || !squadraA || !squadraB) return fallito(errori);

  const prestati = (giocatori: RichiestaScambioPrestiti['prestatiDaA']): GiocatorePrestato[] =>
    giocatori.map((g) => ({ contratto: contratti.get(g.contrattoId)!, dataFine: g.dataFine }));

  const esito = calcolaScambioPrestiti({
    squadraA,
    squadraB,
    prestatiDaA: prestati(richiesta.prestatiDaA),
    prestatiDaB: prestati(richiesta.prestatiDaB),
    pagamento: richiesta.pagamento,
    data: richiesta.data,
    oggi: ctx.oggi,
  });
  if (!esito.ok) return esito;

  return riuscito({
    valori: {
      tipo: 'scambio_prestiti',
      data: richiesta.data,
      fantasquadraAId: squadraA.id,
      fantasquadraBId: squadraB.id,
      fmImporto: richiesta.pagamento?.importo ?? null,
      fmPagatoDa: richiesta.pagamento?.pagatoDa ?? null,
      clausoleDettagli: richiesta.clausoleDettagli,
    },
    righe: esito.valore.prestiti.map((p) => {
      const c = contratti.get(p.contrattoId)!;
      const prima = statoCaricato(c);
      return {
        giocatoreId: c.giocatoreId,
        nome: c.nome,
        ruolo: c.ruolo,
        ruoli: c.ruoli,
        daFantasquadraId: p.daFantasquadraId,
        aFantasquadraId: p.aFantasquadraId,
        contrattoPrimaId: c.contrattoId,
        contrattoDopoId: c.contrattoId,
        prestitoId: null,
        prima,
        dopo: { ...prima, convocato: false },
        dettagli: { dataInizio: p.dataInizio, dataFine: p.dataFine },
      };
    }),
    movimentiFm: esito.valore.movimentiFm,
    squadre: [squadraA, squadraB],
    avvisi: [...esito.avvisi, ...avvisiMercato(ctx)],
  });
}

export async function registraScambioPrestiti(
  ctx: ContestoOperazione,
  richiesta: RichiestaScambioPrestiti,
): Promise<Esito<number>> {
  const esito = await preparaScambioPrestiti(ctx, richiesta);
  if (!esito.ok) return esito;
  const piano = esito.valore;
  const operazioneId = await inserisciOperazione(ctx, piano);

  for (const riga of piano.righe) {
    const { dataInizio, dataFine } = riga.dettagli as { dataInizio: DataIso; dataFine: DataIso };
    const [prestito] = await ctx.tx
      .insert(s.prestiti)
      .values({
        contrattoId: riga.contrattoPrimaId!,
        fantasquadraId: riga.aFantasquadraId!,
        operazioneId,
        dataInizio,
        dataFine,
      })
      .returning({ id: s.prestiti.id });
    await ctx.tx.update(s.contratti).set({ convocato: false }).where(eq(s.contratti.id, riga.contrattoPrimaId!));
    await inserisciRiga(ctx.tx, operazioneId, { ...riga, prestitoId: prestito!.id });
  }
  return riuscito(operazioneId, piano.avvisi);
}

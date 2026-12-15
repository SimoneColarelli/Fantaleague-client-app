// Stato del mercato (§5.11), che alla chiusura chiude anche i prolungamenti
// (§5.6), e movimenti FM manuali (§5.12).

import { and, eq, isNull, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import { stagioneDi } from '../../src/domain/date';
import { calcolaMovimentoFm } from '../../src/domain/movimenti';
import type { DataIso } from '../../src/domain/tipi';
import type { AnteprimaMovimentoFmApi, RichiestaMovimentoFm } from '../../src/shared/admin';
import type { Db } from '../db';
import { caricaSquadre } from '../operazioni/comuni';
import { ErroreScrittura, type ContestoScrittura } from '../scritture';
import { verificaParolaConferma } from './impostazioni';

/** Contratti aperti che si possono ancora prolungare. */
export async function contrattiProlungabili(db: Db): Promise<number> {
  const [riga] = await db
    .select({ n: sql<number>`count(*)`.mapWith(Number) })
    .from(s.contratti)
    .where(and(isNull(s.contratti.chiusoIl), eq(s.contratti.prolungabile, true), eq(s.contratti.prolungato, false)));
  return riga?.n ?? 0;
}

/**
 * Chiude il periodo corrente e ne apre uno nuovo, di mercato o di non mercato.
 * Chiudere il mercato chiude per sempre anche i prolungamenti: nessun contratto
 * aperto si potrà più prolungare, nemmeno riaprendo il mercato. Se ce n'era
 * almeno uno ancora prolungabile serve la parola di conferma. I contratti
 * acquistati dopo nascono di nuovo prolungabili. Restituisce quanti contratti
 * hanno perso la possibilità di prolungare.
 */
export async function cambiaStatoMercato(ctx: ContestoScrittura, aperto: boolean, conferma?: string): Promise<number> {
  const tipo = aperto ? 'mercato' : 'non_mercato';
  if (ctx.periodo?.tipo === tipo) {
    throw new ErroreScrittura(422, aperto ? 'Il mercato è già aperto.' : 'Il mercato è già chiuso.');
  }
  const prolungabili = aperto ? 0 : await contrattiProlungabili(ctx.tx);
  if (prolungabili > 0) verificaParolaConferma(conferma ?? '');

  if (ctx.periodo) {
    await ctx.tx
      .update(s.periodi)
      .set({ fine: sql`now()` })
      .where(isNull(s.periodi.fine));
  }
  await ctx.tx.insert(s.periodi).values({ tipo });
  if (!aperto) {
    await ctx.tx
      .update(s.contratti)
      .set({ prolungabile: false })
      .where(and(isNull(s.contratti.chiusoIl), eq(s.contratti.prolungabile, true)));
  }
  return prolungabili;
}

/** Controlli e calcolo di un movimento FM: serve sia all'anteprima sia alla conferma. */
export async function verificaMovimentoFm(db: Db, richiesta: RichiestaMovimentoFm, oggi: DataIso) {
  const [squadra] = await caricaSquadre(db, [richiesta.fantasquadraId]);
  if (!squadra) throw new ErroreScrittura(404, 'Fantasquadra non trovata.');
  const esito = calcolaMovimentoFm({
    squadra,
    importo: richiesta.importo,
    etichetta: richiesta.etichetta,
    data: richiesta.data,
    oggi,
  });
  if (!esito.ok) throw new ErroreScrittura(422, 'Movimento non valido.', esito.errori);
  return { squadra, esito };
}

export async function anteprimaMovimentoFm(
  db: Db,
  richiesta: RichiestaMovimentoFm,
  oggi: DataIso,
): Promise<AnteprimaMovimentoFmApi> {
  const { squadra, esito } = await verificaMovimentoFm(db, richiesta, oggi);
  return {
    squadra: squadra.nome,
    fmPrima: squadra.fm,
    fmDopo: esito.valore.fmDopo,
    avvisi: esito.avvisi,
  };
}

export async function registraMovimentoFm(ctx: ContestoScrittura, richiesta: RichiestaMovimentoFm): Promise<number> {
  const { esito } = await verificaMovimentoFm(ctx.tx, richiesta, ctx.oggi);
  const etichetta = richiesta.etichetta.trim();
  const [operazione] = await ctx.tx
    .insert(s.operazioni)
    .values({
      tipo: 'movimento_fm',
      data: richiesta.data,
      stagione: stagioneDi(richiesta.data),
      periodoId: ctx.periodo?.id ?? null,
      fantasquadraAId: richiesta.fantasquadraId,
      fmImporto: richiesta.importo,
      etichetta,
    })
    .returning({ id: s.operazioni.id });
  const operazioneId = operazione!.id;
  await ctx.tx.insert(s.movimentiFm).values(
    esito.valore.movimentiFm.map((m) => ({
      ...m,
      operazioneId,
      data: richiesta.data,
    })),
  );
  ctx.avvisi.push(...esito.avvisi);
  return operazioneId;
}

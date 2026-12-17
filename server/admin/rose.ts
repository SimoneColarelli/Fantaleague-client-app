// Convocati e Serie A salvati in blocco (§5.10, §8 "Rose"): l'admin cambia
// più interruttori e conferma con un solo "Salva", così la cache pubblica si
// svuota una volta sola.

import { and, count, eq, inArray, isNull } from 'drizzle-orm';
import * as s from '../../db/schema';
import { verificaCambioConvocato } from '../../src/domain/convocazioni';
import { squadraDellaLista } from '../../src/domain/rosa';
import type { ModificheRose } from '../../src/shared/admin';
import { ErroreScrittura, type ContestoScrittura } from '../scritture';

export interface RiepilogoModificheRose {
  convocati: number;
  serieA: number;
}

export async function salvaModificheRose(
  ctx: ContestoScrittura,
  modifiche: ModificheRose['modifiche'],
): Promise<RiepilogoModificheRose> {
  const { tx, oggi } = ctx;
  const ids = modifiche.map((m) => m.contrattoId);
  if (new Set(ids).size !== ids.length) throw new ErroreScrittura(400, 'Lo stesso contratto compare due volte.');

  const periodo = ctx.periodo;
  if (!periodo) throw new ErroreScrittura(422, 'Manca il periodo corrente: apri o chiudi il mercato una volta.');

  const [righe, [parametri], usati] = await Promise.all([
    tx
      .select({
        contratto: s.contratti,
        giocatore: s.giocatori,
        prestito: s.prestiti,
      })
      .from(s.contratti)
      .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
      .leftJoin(s.prestiti, and(eq(s.prestiti.contrattoId, s.contratti.id), isNull(s.prestiti.chiusoIl)))
      .where(and(inArray(s.contratti.id, ids), isNull(s.contratti.chiusoIl))),
    tx.select({ maxCambi: s.parametri.maxCambiNonMercato }).from(s.parametri).where(eq(s.parametri.id, 1)),
    tx
      .select({ fantasquadraId: s.cambiConvocati.fantasquadraId, n: count() })
      .from(s.cambiConvocati)
      .where(and(eq(s.cambiConvocati.periodoId, periodo.id), eq(s.cambiConvocati.conteggiato, true)))
      .groupBy(s.cambiConvocati.fantasquadraId),
  ]);

  const perId = new Map(righe.map((r) => [r.contratto.id, r]));
  const mancanti = ids.filter((id) => !perId.has(id));
  if (mancanti.length > 0) {
    throw new ErroreScrittura(422, 'Alcuni giocatori non hanno più un contratto aperto.', [
      `Contratti non trovati o chiusi: ${mancanti.join(', ')}. Ricarica la pagina.`,
    ]);
  }

  const cambiUsati = new Map(usati.map((u) => [u.fantasquadraId, Number(u.n)]));
  const mercatoAperto = periodo.tipo === 'mercato';
  const errori: string[] = [];
  let convocati = 0;
  let serieA = 0;

  // 1. Serie A: decide chi è convocabile, quindi va prima dei convocati.
  for (const m of modifiche) {
    const r = perId.get(m.contrattoId)!;
    if (m.inSerieA === undefined || m.inSerieA === r.giocatore.inSerieA) continue;
    await tx.update(s.giocatori).set({ inSerieA: m.inSerieA }).where(eq(s.giocatori.id, r.giocatore.id));
    r.giocatore.inSerieA = m.inSerieA;
    serieA += 1;
  }

  // 2. Convocati: prima le uscite (libere), poi le entrate (contano come cambi fuori mercato).
  const cambiConvocato = modifiche.filter(
    (m) => m.convocato !== undefined && m.convocato !== perId.get(m.contrattoId)!.contratto.convocato,
  );
  cambiConvocato.sort((a, b) => Number(a.convocato) - Number(b.convocato));

  for (const m of cambiConvocato) {
    const { contratto: c, giocatore: g, prestito: p } = perId.get(m.contrattoId)!;
    const squadraLista = squadraDellaLista(
      {
        giocatoreId: g.id,
        fantasquadraId: c.fantasquadraId,
        ruolo: g.ruolo,
        inSerieA: g.inSerieA,
        convocato: c.convocato,
        valoreSvincolo: c.valoreSvincolo,
        prestito: p
          ? {
              fantasquadraId: p.fantasquadraId,
              dataInizio: p.dataInizio,
              dataFine: p.dataFine,
            }
          : null,
      },
      oggi,
    );
    const azione = m.convocato ? 'entrata' : 'uscita';
    const esito = verificaCambioConvocato({
      azione,
      nomeGiocatore: g.nome,
      convocabile: g.inSerieA,
      mercatoAperto,
      cambiUsati: cambiUsati.get(squadraLista) ?? 0,
      maxCambi: parametri?.maxCambi ?? 0,
    });
    if (!esito.ok) {
      errori.push(...esito.errori.map((e) => (e.startsWith(g.nome) ? e : `${g.nome}: ${e}`)));
      continue;
    }
    if (esito.valore.conteggiato) cambiUsati.set(squadraLista, (cambiUsati.get(squadraLista) ?? 0) + 1);
    await tx.update(s.contratti).set({ convocato: m.convocato! }).where(eq(s.contratti.id, c.id));
    await tx.insert(s.cambiConvocati).values({
      contrattoId: c.id,
      fantasquadraId: squadraLista,
      periodoId: periodo.id,
      azione,
      conteggiato: esito.valore.conteggiato,
    });
    convocati += 1;
  }

  if (errori.length > 0)
    throw new ErroreScrittura(422, 'Modifiche non salvate: nessun cambio è stato registrato.', errori);
  if (convocati + serieA === 0) throw new ErroreScrittura(422, 'Non ci sono modifiche da salvare.');
  return { convocati, serieA };
}

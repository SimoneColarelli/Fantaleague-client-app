// Ogni scrittura dell'admin passa da qui (docs/progettazione-v2.md §3.5, §5.7, §7):
// - una sola transazione, con la riga dei parametri bloccata, così due
//   scritture non si sovrappongono;
// - la versione vista dall'admin deve essere ancora quella attuale;
// - per prima cosa si chiudono i prestiti scaduti;
// - alla fine la versione dei dati cresce di uno;
// - dopo il commit si svuota la cache pubblica della CDN.

import { and, eq, isNull, lt } from 'drizzle-orm';
import * as s from '../db/schema';
import { dataNelFuso, stagioneDi } from '../src/domain/date';
import type { DataIso } from '../src/domain/tipi';
import type { EsitoScritturaApi } from '../src/shared/admin';
import type { TipoPeriodo } from '../src/shared/api';
import type { TagCache } from './cache';
import type { Db, Transazione } from './db';
import { incrementaVersione, statoContratto } from './operazioni/comuni';

export interface DipendenzeScrittura {
  transazione: Transazione;
  /** Svuota la cache della CDN; assente in locale, dove la CDN non c'è. */
  svuotaCache?: (tag: TagCache[]) => Promise<void>;
  adesso?: () => Date;
  /** Attesa tra un tentativo e l'altro di svuotamento (nei test si accorcia). */
  attendi?: (ms: number) => Promise<void>;
}

/** Violazione di una regola o richiesta da rifiutare: annulla la transazione. */
export class ErroreScrittura extends Error {
  constructor(
    readonly stato: 400 | 404 | 409 | 422,
    messaggio: string,
    readonly errori: string[] = [],
  ) {
    super(messaggio);
  }
}

export const VERSIONE_CAMBIATA = 'I dati sono cambiati nel frattempo: ricarica la pagina e ripeti la modifica.';

export interface ContestoScrittura {
  tx: Db;
  oggi: DataIso;
  periodo: { id: number; tipo: TipoPeriodo } | null;
  /** Versione dei dati prima di questa scrittura. */
  versionePrima: number;
  /** Avvisi da mostrare all'admin, che non bloccano. */
  avvisi: string[];
}

export function oggiDa(adesso?: () => Date): DataIso {
  return dataNelFuso(adesso ? adesso() : new Date());
}

export async function eseguiScrittura<T>(
  dip: DipendenzeScrittura,
  versioneAttesa: number,
  opera: (ctx: ContestoScrittura) => Promise<T>,
): Promise<{ valore: T; esito: EsitoScritturaApi }> {
  const oggi = oggiDa(dip.adesso);

  const { valore, versione, avvisi } = await dip.transazione(async (tx) => {
    const [riga] = await tx
      .select({ versione: s.parametri.versione })
      .from(s.parametri)
      .where(eq(s.parametri.id, 1))
      .for('update');
    if (!riga) throw new Error('Parametri mancanti: il database non è stato inizializzato.');
    if (riga.versione !== versioneAttesa) throw new ErroreScrittura(409, VERSIONE_CAMBIATA);

    const [periodo] = await tx
      .select({ id: s.periodi.id, tipo: s.periodi.tipo })
      .from(s.periodi)
      .where(isNull(s.periodi.fine));
    const ctx: ContestoScrittura = {
      tx,
      oggi,
      periodo: periodo ?? null,
      versionePrima: riga.versione,
      avvisi: [],
    };

    await chiudiPrestitiScaduti(ctx);
    const valore = await opera(ctx);
    const versione = await incrementaVersione(tx);
    return { valore, versione, avvisi: ctx.avvisi };
  });

  const cacheSvuotata = await svuotaConRiprova(dip);
  return { valore, esito: { versione, cacheSvuotata, avvisi } };
}

/** Svuota la cache pubblica; se Netlify risponde con un errore (per esempio 429) riprova due volte. */
export async function svuotaConRiprova(dip: Pick<DipendenzeScrittura, 'svuotaCache' | 'attendi'>): Promise<boolean> {
  if (!dip.svuotaCache) return true;
  const attendi = dip.attendi ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  for (let tentativo = 1; tentativo <= 3; tentativo++) {
    try {
      await dip.svuotaCache(['dati', 'regolamento']);
      return true;
    } catch (errore) {
      console.error(`Svuotamento della cache fallito (tentativo ${tentativo})`, errore);
      if (tentativo < 3) await attendi(2000);
    }
  }
  return false;
}

/**
 * Prestiti finiti per data ma ancora aperti nel database (§5.7): si chiudono
 * con motivo "scadenza", il giocatore torna nella lista della proprietaria
 * come non convocato e resta un'operazione `fine_prestito` nello storico.
 */
export async function chiudiPrestitiScaduti(ctx: ContestoScrittura): Promise<number> {
  const { tx } = ctx;
  const scaduti = await tx
    .select({ prestito: s.prestiti, contratto: s.contratti })
    .from(s.prestiti)
    .innerJoin(s.contratti, eq(s.contratti.id, s.prestiti.contrattoId))
    .where(and(isNull(s.prestiti.chiusoIl), lt(s.prestiti.dataFine, ctx.oggi)));

  for (const { prestito: p, contratto: c } of scaduti) {
    const [operazione] = await tx
      .insert(s.operazioni)
      .values({
        tipo: 'fine_prestito',
        data: p.dataFine,
        stagione: stagioneDi(p.dataFine),
        periodoId: ctx.periodo?.id ?? null,
        fantasquadraAId: c.fantasquadraId,
        fantasquadraBId: p.fantasquadraId,
      })
      .returning({ id: s.operazioni.id });
    const operazioneId = operazione!.id;

    await tx
      .update(s.prestiti)
      .set({
        chiusoIl: p.dataFine,
        motivoChiusura: 'scadenza',
        operazioneChiusuraId: operazioneId,
      })
      .where(eq(s.prestiti.id, p.id));
    await tx.update(s.contratti).set({ convocato: false }).where(eq(s.contratti.id, c.id));
    await tx.insert(s.righeOperazione).values({
      operazioneId,
      giocatoreId: c.giocatoreId,
      daFantasquadraId: p.fantasquadraId,
      aFantasquadraId: c.fantasquadraId,
      contrattoPrimaId: c.id,
      contrattoDopoId: c.id,
      prestitoId: p.id,
      prima: statoContratto(c),
      dopo: statoContratto({ ...c, convocato: false }),
      dettagli: { motivo: 'scadenza', dataFine: p.dataFine },
    });
  }
  return scaduti.length;
}

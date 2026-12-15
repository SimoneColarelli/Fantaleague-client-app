import { PGlite } from '@electric-sql/pglite';
import { eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { FASCE_PREDEFINITE } from '../src/domain/fasce';
import * as schema from './schema';

const cartellaMigrazioni = fileURLToPath(new URL('./migrations', import.meta.url));

async function dbDiProva() {
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: cartellaMigrazioni });
  return db;
}

type Db = Awaited<ReturnType<typeof dbDiProva>>;

/** Postgres annida l'errore del vincolo dentro quello di Drizzle. */
async function erroreDb(azione: Promise<unknown>): Promise<string> {
  try {
    await azione;
  } catch (e) {
    const causa = (e as { cause?: { message?: string } }).cause;
    return causa?.message ?? String(e);
  }
  throw new Error('Mi aspettavo un errore del database');
}

describe('schema del database', () => {
  let db: Db;
  let giocatoreId: number;
  let squadraId: number;

  beforeAll(async () => {
    db = await dbDiProva();
    const [squadra] = await db.insert(schema.fantasquadre).values({ nome: 'Zarro Team' }).returning();
    const [giocatore] = await db
      .insert(schema.giocatori)
      .values({ idFantacalcio: 2764, nome: 'Kessié', ruolo: 'C', ruoli: ['M', 'C'] })
      .returning();
    squadraId = squadra!.id;
    giocatoreId = giocatore!.id;
  });

  function nuovoContratto(extra: Partial<typeof schema.contratti.$inferInsert> = {}) {
    return db
      .insert(schema.contratti)
      .values({
        giocatoreId,
        fantasquadraId: squadraId,
        dataAcquisto: '2026-09-07',
        prezzoAcquisto: 16,
        fascia: 1,
        quotazione: 11,
        valoreSvincolo: 16,
        scadenza: '2030-06-30',
        ...extra,
      })
      .returning();
  }

  it('parametri e fasce partono dai valori del regolamento', async () => {
    await db.insert(schema.parametri).values({});
    const [p] = await db.select().from(schema.parametri);
    expect(p).toMatchObject({ maxRosa: 35, minRosa: 23, maxConvocati: 30, minConvocati: 23, minPortieri: 2, maxCambiNonMercato: 2 });
    expect(await erroreDb(db.insert(schema.parametri).values({ id: 2 }))).toMatch(/parametri_riga_unica/);

    await db.insert(schema.fasce).values([...FASCE_PREDEFINITE]);
    const fasce = await db.select().from(schema.fasce).orderBy(schema.fasce.numero);
    expect(fasce).toEqual(FASCE_PREDEFINITE);
  });

  it('un giocatore ha al massimo un contratto aperto', async () => {
    const [primo] = await nuovoContratto();
    expect(await erroreDb(nuovoContratto())).toMatch(/contratti_un_aperto_per_giocatore/);

    await db
      .update(schema.contratti)
      .set({ chiusoIl: '2026-09-17', motivoChiusura: 'ceduto' })
      .where(eq(schema.contratti.id, primo!.id));
    const [secondo] = await nuovoContratto({ prezzoAcquisto: 35, valoreSvincolo: 35, dataAcquisto: '2026-09-17' });
    expect(secondo!.convocato).toBe(false);
    expect(secondo!.prolungabile).toBe(true);
  });

  it('chiusura, valori e date devono essere coerenti', async () => {
    const [aperto] = await db.select().from(schema.contratti).where(sql`${schema.contratti.chiusoIl} is null`);
    expect(
      await erroreDb(db.update(schema.contratti).set({ chiusoIl: '2026-10-01' }).where(eq(schema.contratti.id, aperto!.id))),
    ).toMatch(/contratti_chiusura_coerente/);
    expect(
      await erroreDb(db.update(schema.contratti).set({ valoreSvincolo: 0 }).where(eq(schema.contratti.id, aperto!.id))),
    ).toMatch(/contratti_valori_positivi/);

    const prestito = { contrattoId: aperto!.id, fantasquadraId: squadraId, dataInizio: '2026-10-01' };
    expect(await erroreDb(db.insert(schema.prestiti).values({ ...prestito, dataFine: '2026-10-01' }))).toMatch(
      /prestiti_date/,
    );
    await db.insert(schema.prestiti).values({ ...prestito, dataFine: '2027-06-30' });
    expect(await erroreDb(db.insert(schema.prestiti).values({ ...prestito, dataFine: '2027-06-30' }))).toMatch(
      /prestiti_un_aperto_per_contratto/,
    );
  });

  it('c\'è un solo periodo corrente', async () => {
    const [primo] = await db.insert(schema.periodi).values({ tipo: 'non_mercato' }).returning();
    expect(await erroreDb(db.insert(schema.periodi).values({ tipo: 'mercato' }))).toMatch(/periodi_un_solo_corrente/);
    await db.update(schema.periodi).set({ fine: sql`now()` }).where(eq(schema.periodi.id, primo!.id));
    await db.insert(schema.periodi).values({ tipo: 'mercato' });
  });

  it('gli FM sono la somma dei movimenti', async () => {
    await db.insert(schema.movimentiFm).values([
      { fantasquadraId: squadraId, importo: 6, causale: 'Saldo iniziale', data: '2026-09-07' },
      { fantasquadraId: squadraId, importo: -10, causale: 'Multa', data: '2026-12-14' },
    ]);
    const [riga] = await db
      .select({ fm: sql<number>`sum(${schema.movimentiFm.importo})::int` })
      .from(schema.movimentiFm)
      .where(eq(schema.movimentiFm.fantasquadraId, squadraId));
    expect(riga!.fm).toBe(-4);
  });
});

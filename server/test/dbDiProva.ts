import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as schema from '../../db/schema';
import { leggiFoglio, leggiTesto } from '../../src/domain/test/datiReali';
import { leggiListone } from '../../src/domain/listone';
import type { Db } from '../db';
import { leggiDatiV1, migraDatiV1, type InputMigrazioneV1 } from '../migrazione/v1';

const cartellaMigrazioni = fileURLToPath(new URL('../../db/migrations', import.meta.url));

/** Postgres in memoria con lo schema applicato. */
export async function dbDiProva(): Promise<Db> {
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: cartellaMigrazioni });
  return db;
}

export function leggiFileProgetto(percorso: string): string {
  return readFileSync(fileURLToPath(new URL(`../../${percorso}`, import.meta.url)), 'utf8');
}

/** Postgres in memoria con i dati reali della lega, migrati dalla v1. */
export async function dbConDatiReali(oggi?: string): Promise<Db> {
  const db = await dbDiProva();
  const input = await inputMigrazioneReale(oggi);
  await db.transaction((tx) => migraDatiV1(tx, input));
  return db;
}

/** Input della migrazione con i file reali: data.json v1, listone, file post asta, regolamento. */
export async function inputMigrazioneReale(oggi = '2026-12-14'): Promise<InputMigrazioneV1> {
  return {
    datiV1: leggiDatiV1(JSON.parse(leggiFileProgetto('legacy/data.json'))),
    listone: {
      tutti: leggiListone(await leggiFoglio('listone.xlsx', 'Tutti')).giocatori,
      ceduti: leggiListone(await leggiFoglio('listone.xlsx', 'Ceduti')).giocatori,
    },
    fileAsta: leggiTesto('file rose inizio stagione post asta 26-27.csv'),
    regolamento: leggiFileProgetto('legacy/regolamento.md'),
    oggi,
  };
}

import { neon, Pool } from '@neondatabase/serverless';
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core';
import { drizzle as drizzleHttp } from 'drizzle-orm/neon-http';
import { drizzle as drizzleWs } from 'drizzle-orm/neon-serverless';
import * as schema from '../db/schema';

export type Schema = typeof schema;

/**
 * Accesso al database comune a tutti i driver: HTTP di Neon nelle function,
 * WebSocket di Neon negli script, PGlite nei test.
 */
export type Db = PgDatabase<PgQueryResultHKT, Schema>;

/**
 * Database via HTTP: una richiesta per query, senza connessioni da aprire.
 * Adatto alle letture delle function; non supporta le transazioni.
 */
export function creaDb(url: string): Db {
  return drizzleHttp({ client: neon(url), schema });
}

/** Database via WebSocket, con le transazioni: per gli script e per le scritture. */
export function creaDbTransazionale(url: string): { db: Db; chiudi: () => Promise<void> } {
  const pool = new Pool({ connectionString: url });
  return { db: drizzleWs({ client: pool, schema }), chiudi: () => pool.end() };
}

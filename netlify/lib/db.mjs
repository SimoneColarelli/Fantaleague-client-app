import { randomUUID } from 'node:crypto';
import { createClient } from '@libsql/client/web';
import { getStore } from '@netlify/blobs';
import seedData from '../../data.json' with { type: 'json' };
import { DATA_SCHEMA, insertStatement } from './data.mjs';

// Turso (libSQL) is SQLite served over HTTP: the "web" client has no native
// dependencies, so it bundles cleanly into Netlify Functions.
export const SCHEMA = [
    ...DATA_SCHEMA,
    `CREATE TABLE IF NOT EXISTS cambi_fantasquadre (
    fantasquadra_id INTEGER PRIMARY KEY,
    limite INTEGER NOT NULL CHECK (limite >= 0),
    azzerato_il TEXT
)`,
    // One row per player whose convocazione changed since the team's last reset,
    // holding the value it had at that moment. Going back to it removes the row.
    `CREATE TABLE IF NOT EXISTS cambi_movimenti (
    fantasquadra_id INTEGER NOT NULL,
    nome TEXT NOT NULL,
    convocato_iniziale INTEGER NOT NULL CHECK (convocato_iniziale IN (0, 1)),
    creato_il TEXT NOT NULL,
    PRIMARY KEY (fantasquadra_id, nome)
)`,
    `CREATE TABLE IF NOT EXISTS registro (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    creato_il TEXT NOT NULL,
    azione TEXT NOT NULL,
    fantasquadra_id INTEGER,
    nome TEXT,
    valore INTEGER
)`,
    `CREATE TABLE IF NOT EXISTS meta (
    chiave TEXT PRIMARY KEY,
    valore TEXT NOT NULL
)`
];

const SEED = 'seed';
const LEGACY_IMPORT = 'import_netlify_blobs';
const LEGACY_PREFIX = 'player-name/';

// One-time steps are claimed by writing a random value in `meta` inside the same
// atomic batch: if two cold starts race, only the batch that owns it writes data.
function claim(chiave) {
    const valore = randomUUID();
    return {
        guard: { chiave, valore },
        statement: { sql: 'INSERT INTO meta (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO NOTHING', args: [chiave, valore] }
    };
}

async function done(client, chiave) {
    return (await client.execute({ sql: 'SELECT 1 FROM meta WHERE chiave = ?', args: [chiave] })).rows.length > 0;
}

// Fills an empty database with data.json. Runs only once: afterwards the database
// is the source of truth and data.json is no longer read.
export async function seedDatabase(client, data = seedData, now = new Date()) {
    if (await done(client, SEED)) return false;
    const { guard, statement } = claim(SEED);
    await client.batch([
        statement,
        ...data.fantasquadre.map(row => insertStatement('fantasquadre', row, guard)),
        ...data.giocatori.map(row => insertStatement('giocatori', row, guard)),
        {
            sql: 'INSERT INTO registro (creato_il, azione, valore) SELECT ?, ?, ? WHERE (SELECT valore FROM meta WHERE chiave = ?) = ?',
            args: [now.toISOString(), 'seed', data.giocatori.length, guard.chiave, guard.valore]
        }
    ], 'write');
    return true;
}

export function legacyStore() {
    return getStore({ name: process.env.CONVOCATI_STORE || 'fantaleague-convocati', consistency: 'strong' });
}

// Netlify Blobs lists percent-encoded keys in decoded form, so accept both.
function keyName(key) {
    const raw = key.slice(LEGACY_PREFIX.length);
    try { return decodeURIComponent(raw); } catch { return raw; }
}

async function readLegacyOverrides(store) {
    const overrides = new Map();
    for await (const page of store.list({ prefix: LEGACY_PREFIX, paginate: true })) {
        await Promise.all(page.blobs.map(async blob => {
            const value = await store.get(blob.key, { type: 'json' });
            if (value && typeof value.convocato === 'boolean') overrides.set(keyName(blob.key), value.convocato);
        }));
    }
    return overrides;
}

// One-time copy of the convocazioni saved by the previous Netlify Blobs version
// onto the seeded players. Returns the number of players updated.
export async function importLegacy(client, storeFactory = legacyStore, now = new Date()) {
    if (await done(client, LEGACY_IMPORT)) return null;
    let store;
    try { store = storeFactory(); } catch { return null; } // Not running on Netlify: nothing to import.
    const overrides = await readLegacyOverrides(store);
    const { guard, statement } = claim(LEGACY_IMPORT);
    const owned = 'AND (SELECT valore FROM meta WHERE chiave = ?) = ?';
    const results = await client.batch([
        statement,
        ...[...overrides].map(([nome, convocato]) => ({
            sql: `UPDATE giocatori SET convocato = ? WHERE nome = ? ${owned}`,
            args: [convocato ? 1 : 0, nome, guard.chiave, guard.valore]
        })),
        {
            sql: `INSERT INTO registro (creato_il, azione, valore) SELECT ?, ?, ? WHERE 1 ${owned}`,
            args: [now.toISOString(), 'import-blobs', overrides.size, guard.chiave, guard.valore]
        }
    ], 'write');
    return results.slice(1, -1).reduce((total, result) => total + result.rowsAffected, 0);
}

const prepared = new WeakMap();

// Creates the tables and runs the one-time steps. `seed: null` or `legacy: null` skips them.
export function prepare(client, { seed = seedData, legacy = legacyStore } = {}) {
    let ready = prepared.get(client);
    if (!ready) {
        ready = (async () => {
            await client.batch(SCHEMA, 'write');
            if (seed) await seedDatabase(client, seed);
            // `netlify dev` uses a local, empty Blobs sandbox: never mark the import as done from there.
            if (legacy && process.env.NETLIFY_DEV !== 'true') {
                try { await importLegacy(client, legacy); }
                catch (error) { console.error('Import da Netlify Blobs non riuscito, verrà ritentato:', error); }
            }
        })();
        prepared.set(client, ready);
        ready.catch(() => prepared.delete(client));
    }
    return ready;
}

let shared;

export async function connect() {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) throw new Error('TURSO_DATABASE_URL non configurato');
    shared ??= createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
    await prepare(shared);
    return shared;
}

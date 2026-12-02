import { createClient } from '@libsql/client/web';
import { getStore } from '@netlify/blobs';

// Turso (libSQL) is SQLite served over HTTP: the "web" client has no native
// dependencies, so it bundles cleanly into Netlify Functions.
export const SCHEMA = [
    `CREATE TABLE IF NOT EXISTS convocazioni (
        nome TEXT PRIMARY KEY,
        convocato INTEGER NOT NULL CHECK (convocato IN (0, 1)),
        aggiornato_il TEXT NOT NULL
    )`,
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

const LEGACY_IMPORT = 'import_netlify_blobs';
const LEGACY_PREFIX = 'player-name/';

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

// One-time copy of the convocazioni saved by the previous Netlify Blobs version.
// Values already in the database are never replaced.
export async function importLegacy(client, storeFactory = legacyStore, now = new Date()) {
    const done = await client.execute({ sql: 'SELECT 1 FROM meta WHERE chiave = ?', args: [LEGACY_IMPORT] });
    if (done.rows.length) return null;
    let store;
    try { store = storeFactory(); } catch { return null; } // Not running on Netlify: nothing to import.
    const overrides = await readLegacyOverrides(store);
    const at = now.toISOString();
    await client.batch([
        ...[...overrides].map(([nome, convocato]) => ({
            sql: 'INSERT INTO convocazioni (nome, convocato, aggiornato_il) VALUES (?, ?, ?) ON CONFLICT(nome) DO NOTHING',
            args: [nome, convocato ? 1 : 0, at]
        })),
        { sql: 'INSERT INTO registro (creato_il, azione, valore) VALUES (?, ?, ?)', args: [at, 'import', overrides.size] },
        { sql: 'INSERT INTO meta (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO NOTHING', args: [LEGACY_IMPORT, at] }
    ], 'write');
    return overrides.size;
}

const prepared = new WeakMap();

export function prepare(client, storeFactory = legacyStore) {
    let ready = prepared.get(client);
    if (!ready) {
        ready = (async () => {
            await client.batch(SCHEMA, 'write');
            // `netlify dev` uses a local, empty Blobs sandbox: never mark the import as done from there.
            if (storeFactory && process.env.NETLIFY_DEV !== 'true') {
                try { await importLegacy(client, storeFactory); }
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

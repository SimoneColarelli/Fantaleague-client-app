import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import database from '../data.json' with { type: 'json' };
import { authenticated, checkPassword, sessionCookie, sameOrigin, MAX_AGE } from '../netlify/lib/auth.mjs';
import { prepare, importLegacy } from '../netlify/lib/db.mjs';
import {
    readDatabase, validUpdate, setConvocato, readCambi, setLimite, resetCambi, cambiRequest,
    rosaTeamId, LimiteCambiError, LIMITE_PREDEFINITO
} from '../netlify/lib/players.mjs';
import sessionHandler from '../netlify/functions/admin-session.mjs';
import playersHandler, { createHandler as createPlayersHandler } from '../netlify/functions/players.mjs';
import { createHandler as createCambiHandler } from '../netlify/functions/cambi.mjs';

process.env.ADMIN_PASSWORD = 'test-password-with-16-characters';
process.env.ADMIN_SESSION_SECRET = 'test-session-secret-with-more-than-32-characters';
const origin = 'https://example.netlify.app';
const request = (path, options = {}) => new Request(`${origin}/api/${path}`, options);
const cookie = sessionCookie().split(';')[0];
const admin = { origin, cookie };
const send = (handler, path, method, body, headers = admin) =>
    handler(request(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }));

const directories = [];
async function freshDatabase(legacy = null) {
    const directory = await mkdtemp(join(tmpdir(), 'fantaleague-test-'));
    directories.push(directory);
    const client = createClient({ url: `file:${join(directory, 'test.db')}` });
    await prepare(client, legacy);
    return client;
}
test.after(() => Promise.all(directories.map(directory => rm(directory, { recursive: true, force: true }))));

const roster = teamId => database.giocatori.filter(p => !p.deleted && rosaTeamId(p) === teamId);
const [team, otherTeam] = database.fantasquadre.filter(t => !t.deleted);
const convocati = roster(team.id).filter(p => p.convocato);
const nonConvocati = roster(team.id).filter(p => !p.convocato);
const otherConvocato = roster(otherTeam.id).find(p => p.convocato);

function memoryStore(entries) {
    const stored = new Map(entries);
    return {
        stored,
        async *list({ prefix }) { yield { blobs: [...stored.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) }; },
        async get(key) { return stored.get(key); }
    };
}

test('test data has enough players to exercise the cambi limit', () => {
    assert.ok(convocati.length >= 4 && nonConvocati.length >= 4 && otherConvocato);
});

test('password is checked and cookies are protected', () => {
    assert.equal(checkPassword(process.env.ADMIN_PASSWORD), true);
    assert.equal(checkPassword('wrong'), false);
    assert.equal(checkPassword(null), false);
    assert.match(sessionCookie(), /HttpOnly; Secure; SameSite=Strict/);
    assert.equal(authenticated(request('players', { headers: { cookie } })), true);
    assert.equal(authenticated(request('players')), false);
});

test('expired, forged and rotated sessions are rejected', () => {
    const now = Date.now();
    const issued = sessionCookie(now).split(';')[0];
    assert.equal(authenticated(request('players', { headers: { cookie: issued } }), now + (MAX_AGE + 1) * 1000), false);
    assert.equal(authenticated(request('players', { headers: { cookie: issued.slice(0, -1) + (issued.endsWith('0') ? '1' : '0') } })), false);
    const previous = process.env.ADMIN_PASSWORD;
    process.env.ADMIN_PASSWORD = 'rotated-password-more-than-16';
    assert.equal(authenticated(request('players', { headers: { cookie: issued } })), false);
    process.env.ADMIN_PASSWORD = previous;
});

test('only same-origin mutations are allowed', () => {
    assert.equal(sameOrigin(request('players', { headers: { origin } })), true);
    assert.equal(sameOrigin(request('players', { headers: { origin: 'https://evil.example' } })), false);
    assert.equal(sameOrigin(request('players')), false);
});

test('session endpoints reject wrong passwords and cross-origin login', async () => {
    const login = (headers, password) => sessionHandler(request('admin-session', { method: 'POST', headers, body: JSON.stringify({ password }) }));
    assert.equal((await login({ origin }, 'wrong')).status, 401);
    assert.equal((await login({ origin: 'https://evil.example' }, process.env.ADMIN_PASSWORD)).status, 403);
    const success = await login({ origin }, process.env.ADMIN_PASSWORD);
    assert.equal(success.status, 200);
    assert.match(success.headers.get('set-cookie'), /HttpOnly; Secure/);
    assert.equal((await sessionHandler(request('admin-session', { method: 'DELETE', headers: { origin } }))).headers.get('set-cookie').includes('Max-Age=0'), true);
});

test('only convocato of an existing non-deleted player can change', () => {
    const player = database.giocatori.find(p => !p.deleted);
    assert.equal(validUpdate({ id: player.id, convocato: false }), true);
    assert.equal(validUpdate({ nome: player.nome, convocato: false }), true);
    for (const body of [{ id: player.id, convocato: 'false' }, { id: player.id, convocato: true, nome: 'changed' },
        { id: -1, convocato: true }, { id: String(player.id), convocato: true },
        { nome: player.nome, convocato: 'false' }, { nome: 'Unknown player', convocato: true },
        { nome: player.nome.toUpperCase(), convocato: true }, { nome: player.nome, convocato: true, squadra: 'changed' }, null]) {
        assert.ok(!validUpdate(body));
    }
    const deleted = database.giocatori.find(p => p.deleted);
    if (deleted) assert.ok(!validUpdate({ id: deleted.id, convocato: true }));
});

test('public read keeps the data.json structure and applies saved convocazioni', async () => {
    const db = await freshDatabase();
    const original = structuredClone(database);
    assert.deepEqual(await readDatabase(db), original);
    const player = convocati[0];
    await setConvocato(db, player, false);
    const result = await readDatabase(db);
    assert.deepEqual(result, { ...original, giocatori: original.giocatori.map(p => p.nome === player.nome ? { ...p, convocato: false } : p) });
    assert.deepEqual(database, original);
});

test('saved values follow the player name, whatever its id or characters', async () => {
    const db = await freshDatabase();
    const player = database.giocatori.find(p => !p.deleted && p.nome.includes(' ')) || convocati[0];
    await setConvocato(db, player, !player.convocato);
    const source = { ...database, giocatori: [{ ...player, id: 999999 }] };
    assert.deepEqual((await readDatabase(db, source)).giocatori, [{ ...player, id: 999999, convocato: !player.convocato }]);
    const renamed = { ...database, giocatori: [{ ...player, nome: `${player.nome} ` }] };
    assert.deepEqual((await readDatabase(db, renamed)).giocatori, renamed.giocatori);
});

test('one player out plus one player in is a single cambio', async () => {
    const db = await freshDatabase();
    const out = await setConvocato(db, convocati[0], false);
    assert.deepEqual([out.cambi.usati, out.cambi.uscite, out.cambi.entrate], [1, [convocati[0].nome], []]);
    const inn = await setConvocato(db, nonConvocati[0], true);
    assert.deepEqual([inn.cambi.usati, inn.cambi.uscite, inn.cambi.entrate], [1, [convocati[0].nome], [nonConvocati[0].nome]]);
    assert.equal(inn.cambi.limite, LIMITE_PREDEFINITO);
    assert.equal(inn.cambi.fantasquadra_id, team.id);
    const other = (await readCambi(db)).find(t => t.fantasquadra_id === otherTeam.id);
    assert.equal(other.usati, 0);
});

test('the default limit of 2 cambi blocks a third one but allows completing and undoing', async () => {
    const db = await freshDatabase();
    for (let i = 0; i < 2; i++) {
        await setConvocato(db, convocati[i], false);
        await setConvocato(db, nonConvocati[i], true);
    }
    await assert.rejects(setConvocato(db, convocati[2], false), error => {
        assert.ok(error instanceof LimiteCambiError);
        assert.equal(error.cambi.usati, 2);
        return true;
    });
    await assert.rejects(setConvocato(db, nonConvocati[2], true), LimiteCambiError);
    // Nothing was written by the rejected attempts.
    const data = await readDatabase(db);
    assert.equal(data.giocatori.find(p => p.nome === convocati[2].nome).convocato, true);
    assert.equal(data.giocatori.find(p => p.nome === nonConvocati[2].nome).convocato, false);
    // Going back to the initial value releases the cambio.
    const undo = await setConvocato(db, nonConvocati[1], false);
    assert.deepEqual([undo.cambi.usati, undo.cambi.entrate], [2, [nonConvocati[0].nome]]);
    await setConvocato(db, convocati[1], true);
    const again = await setConvocato(db, convocati[2], false);
    assert.equal(again.cambi.usati, 2);
    // Other teams have their own counter.
    assert.equal((await setConvocato(db, otherConvocato, false)).cambi.usati, 1);
});

test('an unmatched move counts as a cambio and the pair completes it at the limit', async () => {
    const db = await freshDatabase();
    await setLimite(db, { limite: 1, fantasquadra_id: team.id });
    await setConvocato(db, nonConvocati[0], true);
    await assert.rejects(setConvocato(db, nonConvocati[1], true), LimiteCambiError);
    assert.equal((await setConvocato(db, convocati[0], false)).cambi.usati, 1);
    await assert.rejects(setConvocato(db, convocati[1], false), LimiteCambiError);
});

test('saving the current value does not use a cambio', async () => {
    const db = await freshDatabase();
    const result = await setConvocato(db, convocati[0], true);
    assert.equal(result.cambi.usati, 0);
    assert.deepEqual((await db.execute('SELECT * FROM convocazioni')).rows, []);
});

test('admin can set a custom limit for one or all teams and reset counters', async () => {
    const db = await freshDatabase();
    let teams = await setLimite(db, { limite: 3 });
    assert.ok(teams.every(t => t.limite === 3));
    teams = await setLimite(db, { limite: 0, fantasquadra_id: team.id });
    assert.equal(teams.find(t => t.fantasquadra_id === team.id).limite, 0);
    assert.equal(teams.find(t => t.fantasquadra_id === otherTeam.id).limite, 3);
    await assert.rejects(setConvocato(db, convocati[0], false), LimiteCambiError);
    await setLimite(db, { limite: 1, fantasquadra_id: team.id });
    await setConvocato(db, convocati[0], false);
    await setConvocato(db, nonConvocati[0], true);
    await setConvocato(db, otherConvocato, false);
    const now = new Date('2026-12-01T10:00:00Z');
    teams = await resetCambi(db, { fantasquadra_id: team.id }, { now });
    const reset = teams.find(t => t.fantasquadra_id === team.id);
    assert.deepEqual([reset.usati, reset.uscite, reset.entrate, reset.limite, reset.azzerato_il], [0, [], [], 1, now.toISOString()]);
    assert.equal(teams.find(t => t.fantasquadra_id === otherTeam.id).usati, 1);
    // The convocazioni themselves are kept: only the counter restarts.
    const data = await readDatabase(db);
    assert.equal(data.giocatori.find(p => p.nome === convocati[0].nome).convocato, false);
    assert.equal(data.giocatori.find(p => p.nome === nonConvocati[0].nome).convocato, true);
    // After a reset, restoring the previous situation is a new cambio.
    assert.equal((await setConvocato(db, convocati[0], true)).cambi.usati, 1);
    teams = await resetCambi(db, {});
    assert.ok(teams.every(t => t.usati === 0));
    const fresh = (await resetCambi(await freshDatabase(), {})).find(t => t.fantasquadra_id === team.id);
    assert.equal(fresh.limite, LIMITE_PREDEFINITO);
});

test('changes are recorded in the audit log', async () => {
    const db = await freshDatabase();
    await setConvocato(db, convocati[0], false);
    await setLimite(db, { limite: 4, fantasquadra_id: team.id });
    await resetCambi(db, { fantasquadra_id: team.id });
    const { rows } = await db.execute('SELECT azione, fantasquadra_id, nome, valore FROM registro ORDER BY id');
    assert.deepEqual(rows.map(r => [r.azione, r.fantasquadra_id, r.nome, r.valore]),
        [['convocato', team.id, convocati[0].nome, 0], ['limite', team.id, null, 4], ['reset', team.id, null, null]]);
});

test('cambi requests are validated', () => {
    for (const body of [{ azione: 'limite', limite: 2 }, { azione: 'limite', limite: 0, fantasquadra_id: team.id },
        { azione: 'reset' }, { azione: 'reset', fantasquadra_id: team.id }]) {
        assert.ok(cambiRequest(body), JSON.stringify(body));
    }
    for (const body of [null, [], {}, { azione: 'limite' }, { azione: 'limite', limite: -1 }, { azione: 'limite', limite: 100 },
        { azione: 'limite', limite: 1.5 }, { azione: 'limite', limite: '2' }, { azione: 'limite', limite: 2, fantasquadra_id: 999 },
        { azione: 'reset', fantasquadra_id: String(team.id) }, { azione: 'reset', limite: 2 }, { azione: 'delete' }]) {
        assert.equal(cambiRequest(body), null, JSON.stringify(body));
    }
});

test('write endpoint enforces authentication, origin and field whitelist', async () => {
    const update = headers => playersHandler(request('players', { method: 'PATCH', headers, body: JSON.stringify({ id: 1, convocato: false, nome: 'changed' }) }));
    assert.equal((await update({ origin })).status, 401);
    assert.equal((await update({ origin: 'https://evil.example', cookie })).status, 403);
    assert.equal((await update({ origin, cookie })).status, 400);
    assert.equal((await playersHandler(request('players', { method: 'PUT' }))).status, 405);
});

test('authenticated save is persisted, limited and visible in a subsequent public read', async () => {
    const db = await freshDatabase();
    const handler = createPlayersHandler(async () => db);
    const player = convocati[0];
    const result = await send(handler, 'players', 'PATCH', { nome: player.nome, convocato: false });
    assert.equal(result.status, 200);
    const saved = await result.json();
    assert.deepEqual([saved.nome, saved.convocato, saved.cambi.usati, saved.cambi.limite], [player.nome, false, 1, 2]);
    const publicRead = await handler(request('players'));
    assert.equal(publicRead.headers.get('cache-control'), 'no-store');
    const data = await publicRead.json();
    assert.deepEqual(Object.keys(data), Object.keys(database));
    assert.deepEqual(data.giocatori.find(p => p.id === player.id), { ...player, convocato: false });
    // Older admin pages may still send the ID.
    assert.equal((await send(handler, 'players', 'PATCH', { id: nonConvocati[0].id, convocato: true })).status, 200);
    await send(handler, 'players', 'PATCH', { nome: convocati[1].nome, convocato: false });
    const blocked = await send(handler, 'players', 'PATCH', { nome: convocati[2].nome, convocato: false });
    assert.equal(blocked.status, 409);
    const body = await blocked.json();
    assert.match(body.error, /Limite di cambi raggiunto/);
    assert.equal(body.cambi.usati, 2);
});

test('database failures return 503 without leaking details', async () => {
    const failing = createPlayersHandler(async () => { throw new Error('database unavailable'); });
    const originalError = console.error;
    console.error = () => {};
    try {
        assert.equal((await failing(request('players'))).status, 503);
        assert.equal((await send(failing, 'players', 'PATCH', { nome: convocati[0].nome, convocato: false })).status, 503);
        const body = await (await createCambiHandler(async () => { throw new Error('secret'); })(request('cambi', { headers: admin }))).json();
        assert.doesNotMatch(body.error, /secret/);
    } finally { console.error = originalError; }
});

test('cambi endpoint is admin only and changes limits and counters', async () => {
    const db = await freshDatabase();
    const handler = createCambiHandler(async () => db);
    assert.equal((await handler(request('cambi'))).status, 401);
    assert.equal((await send(handler, 'cambi', 'POST', { azione: 'reset' }, { origin })).status, 401);
    assert.equal((await send(handler, 'cambi', 'POST', { azione: 'reset' }, { origin: 'https://evil.example', cookie })).status, 403);
    assert.equal((await send(handler, 'cambi', 'PUT', { azione: 'reset' })).status, 405);
    assert.equal((await send(handler, 'cambi', 'POST', { azione: 'limite', limite: 'tanti' })).status, 400);
    const read = await handler(request('cambi', { headers: admin }));
    assert.equal(read.status, 200);
    assert.equal((await read.json()).fantasquadre.length, database.fantasquadre.filter(t => !t.deleted).length);
    let response = await send(handler, 'cambi', 'POST', { azione: 'limite', limite: 5, fantasquadra_id: team.id });
    assert.equal((await response.json()).fantasquadre.find(t => t.fantasquadra_id === team.id).limite, 5);
    await setConvocato(db, convocati[0], false);
    response = await send(handler, 'cambi', 'POST', { azione: 'reset', fantasquadra_id: team.id });
    assert.equal((await response.json()).fantasquadre.find(t => t.fantasquadra_id === team.id).usati, 0);
});

test('convocazioni saved in Netlify Blobs are imported once without replacing database values', async () => {
    const [first, second, third] = convocati;
    const store = memoryStore([
        [`player-name/${first.nome}`, { convocato: false }],
        [`player-name/${encodeURIComponent(second.nome)}`, { convocato: false }],
        [`player-name/${third.nome}`, { convocato: false }],
        [`player/${first.id}`, { convocato: true }],
        ['player-name/Broken', { convocato: 'no' }]
    ]);
    const db = await freshDatabase();
    await db.execute({ sql: 'INSERT INTO convocazioni (nome, convocato, aggiornato_il) VALUES (?, 1, ?)', args: [third.nome, 'x'] });
    assert.equal(await importLegacy(db, () => store), 3);
    const data = await readDatabase(db);
    assert.equal(data.giocatori.find(p => p.nome === first.nome).convocato, false);
    assert.equal(data.giocatori.find(p => p.nome === second.nome).convocato, false);
    assert.equal(data.giocatori.find(p => p.nome === third.nome).convocato, true);
    // Imported values are the starting point, not cambi.
    assert.ok((await readCambi(db)).every(t => t.usati === 0));
    store.stored.set(`player-name/${convocati[3].nome}`, { convocato: false });
    assert.equal(await importLegacy(db, () => store), null);
    assert.equal((await readDatabase(db)).giocatori.find(p => p.nome === convocati[3].nome).convocato, true);
});

test('preparing the database creates the schema and imports legacy values once', async () => {
    const store = memoryStore([[`player-name/${convocati[0].nome}`, { convocato: false }]]);
    const db = await freshDatabase(() => store);
    await prepare(db, () => store);
    const { rows } = await db.execute('SELECT valore FROM registro WHERE azione = ?', ['import']);
    assert.deepEqual(rows.map(r => r.valore), [1]);
    const outside = await freshDatabase(() => { throw new Error('MissingBlobsEnvironmentError'); });
    assert.deepEqual((await outside.execute('SELECT * FROM meta')).rows, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClient } from '@libsql/client';
import database from '../data.json' with { type: 'json' };
import { authenticated, checkPassword, sessionCookie, sameOrigin, MAX_AGE } from '../netlify/lib/auth.mjs';
import { prepare, seedDatabase, importLegacy } from '../netlify/lib/db.mjs';
import { readData, validateData, replaceData, diffData } from '../netlify/lib/data.mjs';
import {
    convocatoRequest, setConvocato, readCambi, setLimite, resetCambi, cambiRequest,
    rosaTeamId, LimiteCambiError, RichiestaNonValida, LIMITE_PREDEFINITO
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
async function databaseFile() {
    const directory = await mkdtemp(join(tmpdir(), 'fantaleague-test-'));
    directories.push(directory);
    return `file:${join(directory, 'test.db')}`;
}
async function freshDatabase({ legacy = null, seed } = {}) {
    const client = createClient({ url: await databaseFile() });
    await prepare(client, { legacy, ...(seed !== undefined && { seed }) });
    return client;
}
test.after(() => Promise.all(directories.map(directory => rm(directory, { recursive: true, force: true }))));

const roster = teamId => database.giocatori.filter(p => !p.deleted && rosaTeamId(p) === teamId);
const [team, otherTeam] = database.fantasquadre.filter(t => !t.deleted);
const convocati = roster(team.id).filter(p => p.convocato);
const nonConvocati = roster(team.id).filter(p => !p.convocato);
const otherConvocato = roster(otherTeam.id).find(p => p.convocato);
const set = (db, player, convocato) => setConvocato(db, { nome: player.nome, convocato });
const valueOf = async (db, player) => (await readData(db)).giocatori.find(p => p.nome === player.nome).convocato;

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

test('an empty database is filled with data.json and returns exactly the same JSON', async () => {
    const db = await freshDatabase();
    // Same values, types and key order: the public tables render columns in key order.
    assert.equal(JSON.stringify(await readData(db)), JSON.stringify(database));
    const { rows } = await db.execute('SELECT azione, valore FROM registro');
    assert.deepEqual(rows.map(r => [r.azione, r.valore]), [['seed', database.giocatori.length]]);
});

test('all player and team fields are stored in the database', async () => {
    const db = await freshDatabase();
    const data = structuredClone(database);
    Object.assign(data.fantasquadre[0], { nome: 'Nuovo nome', fm: 12.5, campionati: 3, coppe: null });
    Object.assign(data.giocatori[0], {
        squadra: 'Nuovo nome', spesa: 7.5, fascia: '4', dq: -3, in_prestito_a: data.fantasquadre[1].nome,
        prestito_a_fantasquadra_id: data.fantasquadre[1].id, inizio_prestito: '2026-09-01', fine_prestito: '2027-06-30',
        in_serie_a: false, deleted: true
    });
    data.giocatori.push({ ...data.giocatori[1], id: 100000, nome: 'Nuovo giocatore', scadenza_contratto: null });
    await replaceData(db, data);
    assert.equal(JSON.stringify(await readData(db)), JSON.stringify(data));
    // A later seed never replaces data already in the database.
    assert.equal(await seedDatabase(db), false);
    assert.equal(JSON.stringify(await readData(db)), JSON.stringify(data));
});

test('only one of two concurrent first starts seeds the database', async () => {
    const url = await databaseFile();
    const [first, second] = [createClient({ url }), createClient({ url })];
    await prepare(first, { seed: null, legacy: null });
    await Promise.all([seedDatabase(first), seedDatabase(second)]);
    assert.equal(JSON.stringify(await readData(first)), JSON.stringify(database));
    assert.equal((await first.execute("SELECT COUNT(*) AS n FROM registro WHERE azione = 'seed'")).rows[0].n, 1);
});

test('data files are validated before they reach the database', () => {
    assert.deepEqual(validateData(database), []);
    const broken = mutate => { const data = structuredClone(database); mutate(data); return validateData(data); };
    assert.match(broken(d => { d.giocatori[0].nuovo_campo = 1; }).join(), /campi non previsti dal database: nuovo_campo/);
    assert.match(broken(d => { delete d.giocatori[0].quotazione; }).join(), /campi mancanti: quotazione/);
    assert.match(broken(d => { d.giocatori[0].convocato = 'si'; }).join(), /valore non valido per "convocato"/);
    assert.match(broken(d => { d.giocatori[0].fascia = 1; }).join(), /valore non valido per "fascia"/);
    assert.match(broken(d => { d.giocatori[1].nome = d.giocatori[0].nome; }).join(), /nome duplicato/);
    assert.match(broken(d => { d.giocatori[1].id = d.giocatori[0].id; }).join(), /id \d+ duplicato/);
    assert.match(broken(d => { d.giocatori[0].nome = ''; }).join(), /nome vuoto/);
    assert.match(broken(d => { d.giocatori[0].fantasquadra_id = 999; }).join(), /non corrisponde a nessuna fantasquadra/);
    assert.match(broken(d => { d.extra = []; }).join(), /Sezione sconosciuta/);
    assert.deepEqual(validateData([]), ['Il file deve contenere un oggetto JSON.']);
});

test('an import shows what changes before replacing the data', async () => {
    const before = structuredClone(database);
    const after = structuredClone(database);
    after.giocatori[0].convocato = !after.giocatori[0].convocato;
    after.giocatori[1].quotazione += 1;
    after.giocatori.pop();
    after.fantasquadre.push({ ...after.fantasquadre[0], id: 99, nome: 'Nuova' });
    assert.deepEqual(diffData(before, after), {
        fantasquadre: { aggiunti: 1, rimossi: 0, modificati: 0 },
        giocatori: { aggiunti: 0, rimossi: 1, modificati: 2, convocato_modificato: [after.giocatori[0].nome] }
    });
    const db = await freshDatabase();
    await assert.rejects(replaceData(db, { fantasquadre: [] }), /"giocatori" deve essere un elenco/);
    assert.equal(JSON.stringify(await readData(db)), JSON.stringify(database));
});

test('convocato requests are validated', () => {
    const player = database.giocatori[0];
    assert.deepEqual(convocatoRequest({ nome: player.nome, convocato: false }), { nome: player.nome, convocato: false });
    assert.deepEqual(convocatoRequest({ id: player.id, convocato: true }), { id: player.id, convocato: true });
    for (const body of [{ id: player.id, convocato: 'false' }, { id: player.id, convocato: true, nome: 'changed' },
        { id: String(player.id), convocato: true }, { nome: '', convocato: true }, { nome: player.nome, convocato: 'false' },
        { nome: player.nome, convocato: true, squadra: 'changed' }, null, []]) {
        assert.equal(convocatoRequest(body), null, JSON.stringify(body));
    }
});

test('saving convocato changes only that field, by name or by id', async () => {
    const db = await freshDatabase();
    const original = structuredClone(database);
    const player = convocati[0];
    await set(db, player, false);
    assert.equal(JSON.stringify(await readData(db)),
        JSON.stringify({ ...original, giocatori: original.giocatori.map(p => p.nome === player.nome ? { ...p, convocato: false } : p) }));
    await setConvocato(db, { id: player.id, convocato: true });
    assert.equal(JSON.stringify(await readData(db)), JSON.stringify(original));
    assert.deepEqual(database, original);
});

test('unknown, deleted or teamless players cannot be changed', async () => {
    const db = await freshDatabase();
    await assert.rejects(setConvocato(db, { nome: 'Sconosciuto', convocato: true }), RichiestaNonValida);
    await assert.rejects(setConvocato(db, { nome: convocati[0].nome.toUpperCase(), convocato: false }), RichiestaNonValida);
    const data = structuredClone(database);
    const [deleted, teamless] = [data.giocatori.find(p => p.nome === convocati[0].nome), data.giocatori.find(p => p.nome === convocati[1].nome)];
    deleted.deleted = true;
    Object.assign(teamless, { fantasquadra_id: null, squadra: null });
    await replaceData(db, data);
    await assert.rejects(set(db, convocati[0], false), /Giocatore non trovato/);
    await assert.rejects(set(db, convocati[1], false), /non è in rosa/);
});

test('one player out plus one player in is a single cambio', async () => {
    const db = await freshDatabase();
    const out = await set(db, convocati[0], false);
    assert.deepEqual([out.cambi.usati, out.cambi.uscite, out.cambi.entrate], [1, [convocati[0].nome], []]);
    const inn = await set(db, nonConvocati[0], true);
    assert.deepEqual([inn.cambi.usati, inn.cambi.uscite, inn.cambi.entrate], [1, [convocati[0].nome], [nonConvocati[0].nome]]);
    assert.equal(inn.cambi.limite, LIMITE_PREDEFINITO);
    assert.equal(inn.cambi.fantasquadra_id, team.id);
    assert.equal((await readCambi(db)).find(t => t.fantasquadra_id === otherTeam.id).usati, 0);
});

test('a player on loan counts for the team that has him in rosa', async () => {
    const db = await freshDatabase();
    const data = structuredClone(database);
    const loaned = data.giocatori.find(p => p.nome === convocati[0].nome);
    Object.assign(loaned, { in_prestito_a: otherTeam.nome, prestito_a_fantasquadra_id: otherTeam.id });
    await replaceData(db, data);
    assert.equal((await set(db, convocati[0], false)).cambi.fantasquadra_id, otherTeam.id);
});

test('the default limit of 2 cambi blocks a third one but allows completing and undoing', async () => {
    const db = await freshDatabase();
    for (let i = 0; i < 2; i++) {
        await set(db, convocati[i], false);
        await set(db, nonConvocati[i], true);
    }
    await assert.rejects(set(db, convocati[2], false), error => {
        assert.ok(error instanceof LimiteCambiError);
        assert.equal(error.cambi.usati, 2);
        return true;
    });
    await assert.rejects(set(db, nonConvocati[2], true), LimiteCambiError);
    // Nothing was written by the rejected attempts.
    assert.equal(await valueOf(db, convocati[2]), true);
    assert.equal(await valueOf(db, nonConvocati[2]), false);
    // Going back to the initial value releases the cambio.
    const undo = await set(db, nonConvocati[1], false);
    assert.deepEqual([undo.cambi.usati, undo.cambi.entrate], [2, [nonConvocati[0].nome]]);
    await set(db, convocati[1], true);
    assert.equal((await set(db, convocati[2], false)).cambi.usati, 2);
    // Other teams have their own counter.
    assert.equal((await set(db, otherConvocato, false)).cambi.usati, 1);
});

test('an unmatched move counts as a cambio and the pair completes it at the limit', async () => {
    const db = await freshDatabase();
    await setLimite(db, { limite: 1, fantasquadra_id: team.id });
    await set(db, nonConvocati[0], true);
    await assert.rejects(set(db, nonConvocati[1], true), LimiteCambiError);
    assert.equal((await set(db, convocati[0], false)).cambi.usati, 1);
    await assert.rejects(set(db, convocati[1], false), LimiteCambiError);
});

test('saving the current value does not use a cambio', async () => {
    const db = await freshDatabase();
    assert.equal((await set(db, convocati[0], true)).cambi.usati, 0);
    assert.deepEqual((await db.execute('SELECT * FROM cambi_movimenti')).rows, []);
});

test('moves undone by a data import stop counting', async () => {
    const db = await freshDatabase();
    await set(db, convocati[0], false);
    await set(db, nonConvocati[0], true);
    await replaceData(db, database); // back to the original convocati
    assert.equal((await readCambi(db)).find(t => t.fantasquadra_id === team.id).usati, 0);
    assert.equal((await set(db, convocati[0], false)).cambi.usati, 1);
});

test('admin can set a custom limit for one or all teams and reset counters', async () => {
    const db = await freshDatabase();
    let teams = await setLimite(db, { limite: 3 });
    assert.ok(teams.every(t => t.limite === 3));
    teams = await setLimite(db, { limite: 0, fantasquadra_id: team.id });
    assert.equal(teams.find(t => t.fantasquadra_id === team.id).limite, 0);
    assert.equal(teams.find(t => t.fantasquadra_id === otherTeam.id).limite, 3);
    await assert.rejects(set(db, convocati[0], false), LimiteCambiError);
    await assert.rejects(setLimite(db, { limite: 1, fantasquadra_id: 999 }), RichiestaNonValida);
    await setLimite(db, { limite: 1, fantasquadra_id: team.id });
    await set(db, convocati[0], false);
    await set(db, nonConvocati[0], true);
    await set(db, otherConvocato, false);
    const now = new Date('2026-12-01T10:00:00Z');
    teams = await resetCambi(db, { fantasquadra_id: team.id }, { now });
    const reset = teams.find(t => t.fantasquadra_id === team.id);
    assert.deepEqual([reset.usati, reset.uscite, reset.entrate, reset.limite, reset.azzerato_il], [0, [], [], 1, now.toISOString()]);
    assert.equal(teams.find(t => t.fantasquadra_id === otherTeam.id).usati, 1);
    // The convocazioni themselves are kept: only the counter restarts.
    assert.equal(await valueOf(db, convocati[0]), false);
    assert.equal(await valueOf(db, nonConvocati[0]), true);
    // After a reset, restoring the previous situation is a new cambio.
    assert.equal((await set(db, convocati[0], true)).cambi.usati, 1);
    teams = await resetCambi(db, {});
    assert.ok(teams.every(t => t.usati === 0));
    await assert.rejects(resetCambi(db, { fantasquadra_id: 999 }), RichiestaNonValida);
    const fresh = (await resetCambi(await freshDatabase(), {})).find(t => t.fantasquadra_id === team.id);
    assert.equal(fresh.limite, LIMITE_PREDEFINITO);
});

test('changes are recorded in the audit log', async () => {
    const db = await freshDatabase();
    await set(db, convocati[0], false);
    await setLimite(db, { limite: 4, fantasquadra_id: team.id });
    await resetCambi(db, { fantasquadra_id: team.id });
    await replaceData(db, database);
    const { rows } = await db.execute("SELECT azione, fantasquadra_id, nome, valore FROM registro WHERE azione <> 'seed' ORDER BY id");
    assert.deepEqual(rows.map(r => [r.azione, r.fantasquadra_id, r.nome, r.valore]), [
        ['convocato', team.id, convocati[0].nome, 0], ['limite', team.id, null, 4], ['reset', team.id, null, null],
        ['import-dati', null, null, database.giocatori.length]
    ]);
});

test('cambi requests are validated', () => {
    for (const body of [{ azione: 'limite', limite: 2 }, { azione: 'limite', limite: 0, fantasquadra_id: team.id },
        { azione: 'reset' }, { azione: 'reset', fantasquadra_id: team.id }]) {
        assert.ok(cambiRequest(body), JSON.stringify(body));
    }
    for (const body of [null, [], {}, { azione: 'limite' }, { azione: 'limite', limite: -1 }, { azione: 'limite', limite: 100 },
        { azione: 'limite', limite: 1.5 }, { azione: 'limite', limite: '2' }, { azione: 'reset', fantasquadra_id: String(team.id) },
        { azione: 'reset', limite: 2 }, { azione: 'delete' }]) {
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

test('public read serves the database; authenticated saves are limited and visible', async () => {
    const db = await freshDatabase();
    const handler = createPlayersHandler(async () => db);
    const first = await handler(request('players'));
    assert.equal(first.headers.get('cache-control'), 'no-store');
    assert.equal(await first.text(), JSON.stringify(database));
    const player = convocati[0];
    const result = await send(handler, 'players', 'PATCH', { nome: player.nome, convocato: false });
    assert.equal(result.status, 200);
    const saved = await result.json();
    assert.deepEqual([saved.nome, saved.convocato, saved.cambi.usati, saved.cambi.limite], [player.nome, false, 1, 2]);
    const data = await (await handler(request('players'))).json();
    assert.deepEqual(data.giocatori.find(p => p.id === player.id), { ...player, convocato: false });
    assert.equal((await send(handler, 'players', 'PATCH', { id: nonConvocati[0].id, convocato: true })).status, 200);
    assert.equal((await send(handler, 'players', 'PATCH', { nome: 'Sconosciuto', convocato: true })).status, 400);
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
    assert.equal((await send(handler, 'cambi', 'POST', { azione: 'reset', fantasquadra_id: 999 })).status, 400);
    const read = await handler(request('cambi', { headers: admin }));
    assert.equal(read.status, 200);
    assert.equal((await read.json()).fantasquadre.length, database.fantasquadre.filter(t => !t.deleted).length);
    let response = await send(handler, 'cambi', 'POST', { azione: 'limite', limite: 5, fantasquadra_id: team.id });
    assert.equal((await response.json()).fantasquadre.find(t => t.fantasquadra_id === team.id).limite, 5);
    await set(db, convocati[0], false);
    response = await send(handler, 'cambi', 'POST', { azione: 'reset', fantasquadra_id: team.id });
    assert.equal((await response.json()).fantasquadre.find(t => t.fantasquadra_id === team.id).usati, 0);
});

test('convocazioni saved in Netlify Blobs are imported once on top of the seed', async () => {
    const [first, second, third] = convocati;
    const store = memoryStore([
        [`player-name/${first.nome}`, { convocato: false }],
        [`player-name/${encodeURIComponent(second.nome)}`, { convocato: false }],
        [`player-name/${nonConvocati[0].nome}`, { convocato: true }],
        [`player/${third.id}`, { convocato: false }],
        ['player-name/Giocatore non più in rosa', { convocato: false }],
        ['player-name/Broken', { convocato: 'no' }]
    ]);
    const db = await freshDatabase();
    assert.equal(await importLegacy(db, () => store), 3);
    assert.equal(await valueOf(db, first), false);
    assert.equal(await valueOf(db, second), false);
    assert.equal(await valueOf(db, nonConvocati[0]), true);
    assert.equal(await valueOf(db, third), true);
    // Imported values are the starting point, not cambi.
    assert.ok((await readCambi(db)).every(t => t.usati === 0));
    // Later changes are never overwritten by the archived values.
    await set(db, first, true);
    assert.equal(await importLegacy(db, () => store), null);
    assert.equal(await valueOf(db, first), true);
});

test('preparing the database creates the schema, seeds and imports legacy values once', async () => {
    const store = memoryStore([[`player-name/${convocati[0].nome}`, { convocato: false }]]);
    const db = await freshDatabase({ legacy: () => store });
    await prepare(db, { legacy: () => store });
    const { rows } = await db.execute('SELECT azione, valore FROM registro ORDER BY id');
    assert.deepEqual(rows.map(r => [r.azione, r.valore]), [['seed', database.giocatori.length], ['import-blobs', 1]]);
    assert.equal(await valueOf(db, convocati[0]), false);
    const outside = await freshDatabase({ legacy: () => { throw new Error('MissingBlobsEnvironmentError'); } });
    assert.deepEqual((await outside.execute('SELECT chiave FROM meta')).rows.map(r => r.chiave), ['seed']);
    const empty = await freshDatabase({ seed: null });
    assert.deepEqual(await readData(empty), { fantasquadre: [], giocatori: [] });
});

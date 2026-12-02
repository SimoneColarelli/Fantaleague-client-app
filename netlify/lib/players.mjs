export const LIMITE_PREDEFINITO = 2;
export const LIMITE_MASSIMO = 99;

export class RichiestaNonValida extends Error {}

export class LimiteCambiError extends Error {
    constructor(cambi) {
        super(`Limite di cambi raggiunto per ${cambi.nome.trim()} (${cambi.usati}/${cambi.limite}). ` +
            'Annulla un movimento, aumenta il limite o azzera il contatore.');
        this.cambi = cambi;
    }
}

// The fantasquadra whose convocati list includes the player: the borrowing team
// while on loan, otherwise the owner (same rule as the public roster view).
export function rosaTeamId(player) {
    return player.prestito_a_fantasquadra_id ?? player.fantasquadra_id;
}

// Body of PATCH /api/players: { nome, convocato } (or { id, convocato } from older admin pages).
export function convocatoRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 2 ||
        typeof body.convocato !== 'boolean') return null;
    if (typeof body.nome === 'string' && body.nome.length) return { nome: body.nome, convocato: body.convocato };
    if (Number.isSafeInteger(body.id)) return { id: body.id, convocato: body.convocato };
    return null;
}

// Body of POST /api/cambi.
export function cambiRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const allowed = body.azione === 'limite' ? ['azione', 'limite', 'fantasquadra_id']
        : body.azione === 'reset' ? ['azione', 'fantasquadra_id'] : null;
    if (!allowed || Object.keys(body).some(key => !allowed.includes(key))) return null;
    if ('fantasquadra_id' in body && !Number.isSafeInteger(body.fantasquadra_id)) return null;
    if (body.azione === 'limite' && !(Number.isInteger(body.limite) && body.limite >= 0 && body.limite <= LIMITE_MASSIMO)) return null;
    return body;
}

async function activeTeams(db) {
    return (await db.execute('SELECT id, nome FROM fantasquadre WHERE deleted = 0 ORDER BY id')).rows
        .map(row => ({ id: Number(row.id), nome: row.nome }));
}

function summary(team, settings, moves) {
    const uscite = moves.filter(move => Number(move.convocato_iniziale) === 1).map(move => move.nome);
    const entrate = moves.filter(move => Number(move.convocato_iniziale) === 0).map(move => move.nome);
    return {
        fantasquadra_id: team.id,
        nome: team.nome,
        limite: settings ? Number(settings.limite) : LIMITE_PREDEFINITO,
        // A cambio is one player out plus one player in: an unmatched move still uses one.
        usati: Math.max(uscite.length, entrate.length),
        uscite,
        entrate,
        azzerato_il: settings?.azzerato_il ?? null
    };
}

// A move counts only while the player's value still differs from the initial one
// (a data import may have changed it in the meantime).
const ACTIVE_MOVES = `SELECT m.fantasquadra_id, m.nome, m.convocato_iniziale FROM cambi_movimenti m
    JOIN giocatori g ON g.nome = m.nome WHERE g.convocato <> m.convocato_iniziale`;

export async function readCambi(db) {
    const settings = new Map((await db.execute('SELECT fantasquadra_id, limite, azzerato_il FROM cambi_fantasquadre'))
        .rows.map(row => [Number(row.fantasquadra_id), row]));
    const moves = new Map();
    for (const row of (await db.execute(`${ACTIVE_MOVES} ORDER BY m.creato_il, m.nome`)).rows) {
        const id = Number(row.fantasquadra_id);
        if (!moves.has(id)) moves.set(id, []);
        moves.get(id).push(row);
    }
    return (await activeTeams(db)).map(team => summary(team, settings.get(team.id), moves.get(team.id) || []));
}

async function teamCambi(db, team) {
    const settings = (await db.execute({ sql: 'SELECT limite, azzerato_il FROM cambi_fantasquadre WHERE fantasquadra_id = ?', args: [team.id] })).rows[0];
    const moves = (await db.execute({ sql: `${ACTIVE_MOVES} AND m.fantasquadra_id = ? ORDER BY m.creato_il, m.nome`, args: [team.id] })).rows;
    return summary(team, settings, moves);
}

export async function setConvocato(client, { nome, id, convocato }, { now = new Date() } = {}) {
    const at = now.toISOString();
    const tx = await client.transaction('write');
    try {
        const player = (await tx.execute(nome !== undefined
            ? { sql: 'SELECT * FROM giocatori WHERE nome = ?', args: [nome] }
            : { sql: 'SELECT * FROM giocatori WHERE id = ?', args: [id] })).rows[0];
        if (!player || Number(player.deleted) === 1) throw new RichiestaNonValida('Giocatore non trovato.');
        const teamRow = (await tx.execute({ sql: 'SELECT id, nome FROM fantasquadre WHERE id = ? AND deleted = 0', args: [rosaTeamId(player)] })).rows[0];
        if (!teamRow) throw new RichiestaNonValida(`${player.nome} non è in rosa in nessuna fantasquadra.`);
        const team = { id: Number(teamRow.id), nome: teamRow.nome };
        const current = Number(player.convocato) === 1;
        if (current !== convocato) {
            const before = await teamCambi(tx, team);
            const move = (await tx.execute({
                sql: 'SELECT convocato_iniziale FROM cambi_movimenti WHERE fantasquadra_id = ? AND nome = ?',
                args: [team.id, player.nome]
            })).rows[0];
            if (!move) {
                await tx.execute({
                    sql: 'INSERT INTO cambi_movimenti (fantasquadra_id, nome, convocato_iniziale, creato_il) VALUES (?, ?, ?, ?)',
                    args: [team.id, player.nome, current ? 1 : 0, at]
                });
            } else if (Number(move.convocato_iniziale) === (convocato ? 1 : 0)) {
                // Back to the value at the last reset: the move is undone.
                await tx.execute({ sql: 'DELETE FROM cambi_movimenti WHERE fantasquadra_id = ? AND nome = ?', args: [team.id, player.nome] });
            }
            await tx.execute({ sql: 'UPDATE giocatori SET convocato = ? WHERE nome = ?', args: [convocato ? 1 : 0, player.nome] });
            const after = await teamCambi(tx, team);
            if (after.usati > after.limite && after.usati > before.usati) {
                await tx.rollback();
                throw new LimiteCambiError(before);
            }
            await tx.execute({
                sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id, nome, valore) VALUES (?, ?, ?, ?, ?)',
                args: [at, 'convocato', team.id, player.nome, convocato ? 1 : 0]
            });
        }
        const cambi = await teamCambi(tx, team);
        await tx.commit();
        return { nome: player.nome, convocato, cambi };
    } finally {
        tx.close();
    }
}

async function targetTeams(db, fantasquadraId) {
    const teams = await activeTeams(db);
    if (fantasquadraId === undefined) return teams;
    const team = teams.find(candidate => candidate.id === fantasquadraId);
    if (!team) throw new RichiestaNonValida('Fantasquadra non trovata.');
    return [team];
}

export async function setLimite(client, { limite, fantasquadra_id }, { now = new Date() } = {}) {
    const at = now.toISOString();
    await client.batch((await targetTeams(client, fantasquadra_id)).flatMap(team => [
        {
            sql: 'INSERT INTO cambi_fantasquadre (fantasquadra_id, limite) VALUES (?, ?) ' +
                'ON CONFLICT(fantasquadra_id) DO UPDATE SET limite = excluded.limite',
            args: [team.id, limite]
        },
        { sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id, valore) VALUES (?, ?, ?, ?)', args: [at, 'limite', team.id, limite] }
    ]), 'write');
    return readCambi(client);
}

export async function resetCambi(client, { fantasquadra_id }, { now = new Date() } = {}) {
    const at = now.toISOString();
    await client.batch((await targetTeams(client, fantasquadra_id)).flatMap(team => [
        { sql: 'DELETE FROM cambi_movimenti WHERE fantasquadra_id = ?', args: [team.id] },
        {
            sql: 'INSERT INTO cambi_fantasquadre (fantasquadra_id, limite, azzerato_il) VALUES (?, ?, ?) ' +
                'ON CONFLICT(fantasquadra_id) DO UPDATE SET azzerato_il = excluded.azzerato_il',
            args: [team.id, LIMITE_PREDEFINITO, at]
        },
        { sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id) VALUES (?, ?, ?)', args: [at, 'reset', team.id] }
    ]), 'write');
    return readCambi(client);
}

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

const TEAMS = 'SELECT id, nome FROM fantasquadre WHERE deleted = 0 ORDER BY id';

// Each query is a network round trip to the database: related reads go in one batch.
export async function readCambi(db) {
    const [teams, settingsRows, moveRows] = await db.batch([
        TEAMS,
        'SELECT fantasquadra_id, limite, azzerato_il FROM cambi_fantasquadre',
        `${ACTIVE_MOVES} ORDER BY m.creato_il, m.nome`
    ], 'read');
    const settings = new Map(settingsRows.rows.map(row => [Number(row.fantasquadra_id), row]));
    const moves = new Map();
    for (const row of moveRows.rows) {
        const id = Number(row.fantasquadra_id);
        if (!moves.has(id)) moves.set(id, []);
        moves.get(id).push(row);
    }
    return teams.rows.map(row => ({ id: Number(row.id), nome: row.nome }))
        .map(team => summary(team, settings.get(team.id), moves.get(team.id) || []));
}

async function teamCambi(tx, team) {
    const [settings, moves] = await tx.batch([
        { sql: 'SELECT limite, azzerato_il FROM cambi_fantasquadre WHERE fantasquadra_id = ?', args: [team.id] },
        { sql: `${ACTIVE_MOVES} AND m.fantasquadra_id = ? ORDER BY m.creato_il, m.nome`, args: [team.id] }
    ]);
    return summary(team, settings.rows[0], moves.rows);
}

export async function setConvocato(client, { nome, id, convocato }, { now = new Date() } = {}) {
    const at = now.toISOString();
    const value = convocato ? 1 : 0;
    const tx = await client.transaction('write');
    try {
        // Player, rosa team (the borrowing team while on loan) and any move since the last reset.
        const player = (await tx.execute({
            sql: `SELECT g.nome, g.convocato, f.id AS team_id, f.nome AS team_nome, m.convocato_iniziale
                FROM giocatori g
                LEFT JOIN fantasquadre f ON f.id = COALESCE(g.prestito_a_fantasquadra_id, g.fantasquadra_id) AND f.deleted = 0
                LEFT JOIN cambi_movimenti m ON m.fantasquadra_id = f.id AND m.nome = g.nome
                WHERE g.${nome !== undefined ? 'nome' : 'id'} = ? AND g.deleted = 0`,
            args: [nome !== undefined ? nome : id]
        })).rows[0];
        if (!player) throw new RichiestaNonValida('Giocatore non trovato.');
        if (player.team_id === null) throw new RichiestaNonValida(`${player.nome} non è in rosa in nessuna fantasquadra.`);
        const team = { id: Number(player.team_id), nome: player.team_nome };
        if ((Number(player.convocato) === 1) === convocato) {
            const cambi = await teamCambi(tx, team);
            await tx.commit();
            return { nome: player.nome, convocato, cambi };
        }
        const initial = player.convocato_iniziale === null ? null : Number(player.convocato_iniziale);
        const writes = [];
        if (initial === null) {
            writes.push({
                sql: 'INSERT INTO cambi_movimenti (fantasquadra_id, nome, convocato_iniziale, creato_il) VALUES (?, ?, ?, ?)',
                args: [team.id, player.nome, Number(player.convocato), at]
            });
        } else if (initial === value) {
            // Back to the value at the last reset: the move is undone.
            writes.push({ sql: 'DELETE FROM cambi_movimenti WHERE fantasquadra_id = ? AND nome = ?', args: [team.id, player.nome] });
        }
        writes.push(
            { sql: 'UPDATE giocatori SET convocato = ? WHERE nome = ?', args: [value, player.nome] },
            { sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id, nome, valore) VALUES (?, ?, ?, ?, ?)', args: [at, 'convocato', team.id, player.nome, value] }
        );
        await tx.batch(writes);
        const after = await teamCambi(tx, team);
        if (initial !== value) {
            // The player is now a move: it may use a new cambio, never free one.
            const without = list => list.filter(name => name !== player.nome);
            const before = { ...after, uscite: without(after.uscite), entrate: without(after.entrate) };
            before.usati = Math.max(before.uscite.length, before.entrate.length);
            if (after.usati > after.limite && after.usati > before.usati) {
                await tx.rollback();
                throw new LimiteCambiError(before);
            }
        }
        await tx.commit();
        return { nome: player.nome, convocato, cambi: after };
    } finally {
        tx.close();
    }
}

async function targetTeams(db, fantasquadraId) {
    const teams = (await db.execute(TEAMS)).rows.map(row => ({ id: Number(row.id), nome: row.nome }));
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

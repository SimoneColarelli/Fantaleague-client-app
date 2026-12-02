import seed from '../../data.json' with { type: 'json' };

export const LIMITE_PREDEFINITO = 2;
export const LIMITE_MASSIMO = 99;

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

function activeTeams(source) {
    return source.fantasquadre.filter(team => !team.deleted);
}

function activeTeam(id, source) {
    return activeTeams(source).find(team => team.id === id) || null;
}

export function updatePlayer(body, source = seed) {
    if (!body || Object.keys(body).length !== 2 || typeof body.convocato !== 'boolean') return null;
    // Accept IDs from already-open older admin pages, but always persist by name.
    let matching = [];
    if (typeof body.nome === 'string') matching = source.giocatori.filter(player => player.nome === body.nome);
    else if (Number.isSafeInteger(body.id)) matching = source.giocatori.filter(player => player.id === body.id);
    if (matching.length !== 1 || matching[0].deleted) return null;
    const player = matching[0];
    if (source.giocatori.filter(candidate => candidate.nome === player.nome).length !== 1) return null;
    return activeTeam(rosaTeamId(player), source) ? player : null;
}

export function validUpdate(body) {
    return !!updatePlayer(body);
}

export function cambiRequest(body, source = seed) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
    const allowed = body.azione === 'limite' ? ['azione', 'limite', 'fantasquadra_id']
        : body.azione === 'reset' ? ['azione', 'fantasquadra_id'] : null;
    if (!allowed || Object.keys(body).some(key => !allowed.includes(key))) return null;
    if ('fantasquadra_id' in body && !activeTeam(body.fantasquadra_id, source)) return null;
    if (body.azione === 'limite' && !(Number.isInteger(body.limite) && body.limite >= 0 && body.limite <= LIMITE_MASSIMO)) return null;
    return body;
}

export async function readDatabase(db, source = seed) {
    const { rows } = await db.execute('SELECT nome, convocato FROM convocazioni');
    const overrides = new Map(rows.map(row => [row.nome, Number(row.convocato) === 1]));
    return {
        ...source,
        giocatori: source.giocatori.map(player => overrides.has(player.nome)
            ? { ...player, convocato: overrides.get(player.nome) } : { ...player })
    };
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

export async function readCambi(db, source = seed) {
    const settings = new Map((await db.execute('SELECT fantasquadra_id, limite, azzerato_il FROM cambi_fantasquadre'))
        .rows.map(row => [Number(row.fantasquadra_id), row]));
    const moves = new Map();
    for (const row of (await db.execute('SELECT fantasquadra_id, nome, convocato_iniziale FROM cambi_movimenti ORDER BY creato_il, nome')).rows) {
        const id = Number(row.fantasquadra_id);
        if (!moves.has(id)) moves.set(id, []);
        moves.get(id).push(row);
    }
    return activeTeams(source).map(team => summary(team, settings.get(team.id), moves.get(team.id) || []));
}

async function teamCambi(db, team) {
    const settings = (await db.execute({ sql: 'SELECT limite, azzerato_il FROM cambi_fantasquadre WHERE fantasquadra_id = ?', args: [team.id] })).rows[0];
    const moves = (await db.execute({ sql: 'SELECT nome, convocato_iniziale FROM cambi_movimenti WHERE fantasquadra_id = ? ORDER BY creato_il, nome', args: [team.id] })).rows;
    return summary(team, settings, moves);
}

export async function setConvocato(client, player, convocato, { source = seed, now = new Date() } = {}) {
    const team = activeTeam(rosaTeamId(player), source);
    if (!team) throw new Error(`Fantasquadra non trovata per ${player.nome}`);
    const at = now.toISOString();
    const tx = await client.transaction('write');
    try {
        const saved = (await tx.execute({ sql: 'SELECT convocato FROM convocazioni WHERE nome = ?', args: [player.nome] })).rows[0];
        const current = saved ? Number(saved.convocato) === 1 : player.convocato;
        if (current !== convocato) {
            const before = await teamCambi(tx, team);
            const move = (await tx.execute({
                sql: 'SELECT convocato_iniziale FROM cambi_movimenti WHERE fantasquadra_id = ? AND nome = ?',
                args: [team.id, player.nome]
            })).rows[0];
            // Values are booleans, so a player already moved can only go back to the initial value.
            if (move) await tx.execute({ sql: 'DELETE FROM cambi_movimenti WHERE fantasquadra_id = ? AND nome = ?', args: [team.id, player.nome] });
            else await tx.execute({
                sql: 'INSERT INTO cambi_movimenti (fantasquadra_id, nome, convocato_iniziale, creato_il) VALUES (?, ?, ?, ?)',
                args: [team.id, player.nome, current ? 1 : 0, at]
            });
            const after = await teamCambi(tx, team);
            if (after.usati > after.limite && after.usati > before.usati) {
                await tx.rollback();
                throw new LimiteCambiError(before);
            }
            await tx.batch([
                {
                    sql: 'INSERT INTO convocazioni (nome, convocato, aggiornato_il) VALUES (?, ?, ?) ' +
                        'ON CONFLICT(nome) DO UPDATE SET convocato = excluded.convocato, aggiornato_il = excluded.aggiornato_il',
                    args: [player.nome, convocato ? 1 : 0, at]
                },
                {
                    sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id, nome, valore) VALUES (?, ?, ?, ?, ?)',
                    args: [at, 'convocato', team.id, player.nome, convocato ? 1 : 0]
                }
            ]);
        }
        const cambi = await teamCambi(tx, team);
        await tx.commit();
        return { nome: player.nome, convocato, cambi };
    } finally {
        tx.close();
    }
}

function targetTeams(fantasquadraId, source) {
    return fantasquadraId === undefined ? activeTeams(source) : [activeTeam(fantasquadraId, source)];
}

export async function setLimite(client, { limite, fantasquadra_id }, { source = seed, now = new Date() } = {}) {
    const at = now.toISOString();
    await client.batch(targetTeams(fantasquadra_id, source).flatMap(team => [
        {
            sql: 'INSERT INTO cambi_fantasquadre (fantasquadra_id, limite) VALUES (?, ?) ' +
                'ON CONFLICT(fantasquadra_id) DO UPDATE SET limite = excluded.limite',
            args: [team.id, limite]
        },
        { sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id, valore) VALUES (?, ?, ?, ?)', args: [at, 'limite', team.id, limite] }
    ]), 'write');
    return readCambi(client, source);
}

export async function resetCambi(client, { fantasquadra_id }, { source = seed, now = new Date() } = {}) {
    const at = now.toISOString();
    await client.batch(targetTeams(fantasquadra_id, source).flatMap(team => [
        { sql: 'DELETE FROM cambi_movimenti WHERE fantasquadra_id = ?', args: [team.id] },
        {
            sql: 'INSERT INTO cambi_fantasquadre (fantasquadra_id, limite, azzerato_il) VALUES (?, ?, ?) ' +
                'ON CONFLICT(fantasquadra_id) DO UPDATE SET azzerato_il = excluded.azzerato_il',
            args: [team.id, LIMITE_PREDEFINITO, at]
        },
        { sql: 'INSERT INTO registro (creato_il, azione, fantasquadra_id) VALUES (?, ?, ?)', args: [at, 'reset', team.id] }
    ]), 'write');
    return readCambi(client, source);
}

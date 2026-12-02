// The app data (fantasquadre and giocatori) lives in the database. These column
// lists define the tables and the JSON returned to the frontend: keep them in the
// same order as the objects in data.json, because the public tables render
// their columns in key order.
//
// Types: id (integer primary key), text, int, number, bool; a trailing "?" allows null.
export const TABLES = {
    fantasquadre: [
        ['id', 'id'], ['nome', 'text'], ['fm', 'number?'], ['campionati', 'int?'], ['coppe', 'int?'],
        ['supercoppe', 'int?'], ['deleted', 'bool']
    ],
    giocatori: [
        ['id', 'id'], ['nome', 'text'], ['squadra', 'text?'], ['fantasquadra_id', 'int?'], ['spesa', 'number?'],
        ['data_acquisto', 'text?'], ['fascia', 'text?'], ['quotazione', 'number?'], ['dq', 'number?'],
        ['valore_svincolo', 'number?'], ['scadenza_contratto', 'text?'], ['in_prestito_a', 'text?'],
        ['prestito_a_fantasquadra_id', 'int?'], ['inizio_prestito', 'text?'], ['fine_prestito', 'text?'],
        ['convocato', 'bool'], ['in_serie_a', 'bool'], ['deleted', 'bool']
    ]
};

const SQL_TYPES = { id: 'INTEGER PRIMARY KEY', text: 'TEXT', int: 'INTEGER', number: 'REAL', bool: 'INTEGER' };

function columnSql([name, type]) {
    const base = type.replace('?', '');
    const constraints = [SQL_TYPES[base]];
    if (base !== 'id' && !type.endsWith('?')) constraints.push('NOT NULL');
    if (name === 'nome') constraints.push('UNIQUE');
    if (base === 'bool') constraints.push(`CHECK (${name} IN (0, 1))`);
    return `${name} ${constraints.join(' ')}`;
}

export const DATA_SCHEMA = Object.entries(TABLES).map(([table, columns]) =>
    `CREATE TABLE IF NOT EXISTS ${table} (\n    ${columns.map(columnSql).join(',\n    ')}\n)`);

const columnNames = table => TABLES[table].map(([name]) => name);

export function insertStatement(table, row, guard) {
    const names = columnNames(table);
    const args = TABLES[table].map(([name, type]) => type.startsWith('bool') ? (row[name] ? 1 : 0) : row[name]);
    if (!guard) {
        return { sql: `INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, args };
    }
    // Insert only if this run owns the guard value in `meta` (see db.mjs).
    return {
        sql: `INSERT INTO ${table} (${names.join(', ')}) SELECT ${names.map(() => '?').join(', ')} ` +
            'WHERE (SELECT valore FROM meta WHERE chiave = ?) = ?',
        args: [...args, guard.chiave, guard.valore]
    };
}

function fromRow(table, row) {
    const result = {};
    for (const [name, type] of TABLES[table]) {
        const value = row[name];
        result[name] = type.startsWith('bool') ? Number(value) === 1 : value;
    }
    return result;
}

// The whole app data, in the same structure as data.json.
export async function readData(db) {
    const tables = Object.keys(TABLES);
    // One batch: a single round trip to the database.
    const results = await db.batch(tables.map(table => `SELECT ${columnNames(table).join(', ')} FROM ${table} ORDER BY id`), 'read');
    return Object.fromEntries(tables.map((table, index) => [table, results[index].rows.map(row => fromRow(table, row))]));
}

function validValue(value, type) {
    if (value === null) return type.endsWith('?');
    switch (type.replace('?', '')) {
        case 'id': case 'int': return Number.isSafeInteger(value);
        case 'number': return typeof value === 'number' && Number.isFinite(value);
        case 'text': return typeof value === 'string';
        case 'bool': return typeof value === 'boolean';
        default: return false;
    }
}

// Returns a list of problems (empty when the data can be stored).
export function validateData(data) {
    const errors = [];
    if (!data || typeof data !== 'object' || Array.isArray(data)) return ['Il file deve contenere un oggetto JSON.'];
    const tables = Object.keys(TABLES);
    for (const key of Object.keys(data)) if (!tables.includes(key)) errors.push(`Sezione sconosciuta: "${key}".`);
    for (const table of tables) {
        const rows = data[table];
        if (!Array.isArray(rows)) { errors.push(`"${table}" deve essere un elenco.`); continue; }
        const expected = columnNames(table);
        const ids = new Set();
        const names = new Set();
        rows.forEach((row, index) => {
            const where = `${table}[${index}]${row && typeof row.nome === 'string' ? ` (${row.nome})` : ''}`;
            if (!row || typeof row !== 'object' || Array.isArray(row)) { errors.push(`${where}: non è un oggetto.`); return; }
            const extra = Object.keys(row).filter(key => !expected.includes(key));
            const missing = expected.filter(key => !(key in row));
            if (extra.length) errors.push(`${where}: campi non previsti dal database: ${extra.join(', ')}.`);
            if (missing.length) errors.push(`${where}: campi mancanti: ${missing.join(', ')}.`);
            for (const [name, type] of TABLES[table]) {
                if (name in row && !validValue(row[name], type)) errors.push(`${where}: valore non valido per "${name}".`);
            }
            if (ids.has(row.id)) errors.push(`${where}: id ${row.id} duplicato.`);
            ids.add(row.id);
            if (typeof row.nome === 'string' && !row.nome.length) errors.push(`${where}: nome vuoto.`);
            if (names.has(row.nome)) errors.push(`${where}: nome duplicato.`);
            names.add(row.nome);
        });
    }
    if (!errors.length) {
        const teams = new Set(data.fantasquadre.map(team => team.id));
        data.giocatori.forEach((player, index) => {
            for (const key of ['fantasquadra_id', 'prestito_a_fantasquadra_id']) {
                if (player[key] !== null && !teams.has(player[key])) {
                    errors.push(`giocatori[${index}] (${player.nome}): ${key} ${player[key]} non corrisponde a nessuna fantasquadra.`);
                }
            }
        });
    }
    return errors;
}

// Replaces all fantasquadre and giocatori in one atomic batch. Cambi counters
// and limits are kept (moves of players whose value no longer differs stop counting).
export async function replaceData(client, data, { now = new Date() } = {}) {
    const errors = validateData(data);
    if (errors.length) throw new Error(errors.join('\n'));
    const at = now.toISOString();
    await client.batch([
        'DELETE FROM giocatori',
        'DELETE FROM fantasquadre',
        ...data.fantasquadre.map(row => insertStatement('fantasquadre', row)),
        ...data.giocatori.map(row => insertStatement('giocatori', row)),
        {
            sql: 'INSERT INTO meta (chiave, valore) VALUES (?, ?) ON CONFLICT(chiave) DO UPDATE SET valore = excluded.valore',
            args: ['seed', `import ${at}`]
        },
        { sql: 'INSERT INTO registro (creato_il, azione, valore) VALUES (?, ?, ?)', args: [at, 'import-dati', data.giocatori.length] }
    ], 'write');
}

// Summary of what an import would change, for a confirmation before applying it.
export function diffData(before, after) {
    const summary = {};
    for (const table of Object.keys(TABLES)) {
        const old = new Map(before[table].map(row => [row.id, row]));
        const next = new Map(after[table].map(row => [row.id, row]));
        const changed = [...next.values()].filter(row => old.has(row.id) && JSON.stringify(old.get(row.id)) !== JSON.stringify(row));
        summary[table] = {
            aggiunti: [...next.keys()].filter(id => !old.has(id)).length,
            rimossi: [...old.keys()].filter(id => !next.has(id)).length,
            modificati: changed.length
        };
        if (table === 'giocatori') {
            summary[table].convocato_modificato = changed.filter(row => old.get(row.id).convocato !== row.convocato).map(row => row.nome);
        }
    }
    return summary;
}

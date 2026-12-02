// Manage the app data stored in the Turso database.
//
//   npm run db -- export [file.json]         Save all data (data.json structure); without a file, print it.
//   npm run db -- import file.json           Show what would change, without writing anything.
//   npm run db -- import file.json --yes     Replace fantasquadre and giocatori with the file contents.
//
// Reads TURSO_DATABASE_URL and TURSO_AUTH_TOKEN from the environment or from .env.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createClient } from '@libsql/client';
import { prepare } from '../netlify/lib/db.mjs';
import { readData, validateData, replaceData, diffData } from '../netlify/lib/data.mjs';

const [command, file, ...flags] = process.argv.slice(2);
const usage = 'Uso: npm run db -- export [file.json] | npm run db -- import file.json [--yes]';

if (existsSync('.env')) process.loadEnvFile('.env');
if (!['export', 'import'].includes(command) || (command === 'import' && !file)) {
    console.error(usage);
    process.exit(1);
}
if (!process.env.TURSO_DATABASE_URL) {
    console.error('Imposta TURSO_DATABASE_URL (e TURSO_AUTH_TOKEN) nell’ambiente o nel file .env.');
    process.exit(1);
}

const client = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
try {
    if (command === 'export') {
        // An empty database is initialised with data.json, as the first deploy would do.
        await prepare(client, { legacy: null });
        const json = `${JSON.stringify(await readData(client), null, 4)}\n`;
        if (file) {
            await writeFile(file, json);
            console.error(`Dati salvati in ${file}.`);
        } else process.stdout.write(json);
    } else {
        const data = JSON.parse(await readFile(file, 'utf8'));
        const errors = validateData(data);
        if (errors.length) {
            console.error(`Il file non è valido:\n- ${errors.join('\n- ')}`);
            process.exitCode = 1;
        } else {
            await prepare(client, { seed: null, legacy: null });
            const summary = diffData(await readData(client), data);
            for (const [table, changes] of Object.entries(summary)) {
                console.log(`${table}: ${changes.aggiunti} aggiunti, ${changes.rimossi} rimossi, ${changes.modificati} modificati`);
            }
            const convocato = summary.giocatori.convocato_modificato;
            if (convocato.length) console.log(`Convocato cambia per: ${convocato.join(', ')}`);
            if (!flags.includes('--yes')) {
                console.log('Nessuna modifica applicata. Ripeti con --yes per sostituire i dati nel database.');
            } else {
                await replaceData(client, data);
                console.log('Dati importati. Limiti e contatori dei cambi sono invariati.');
            }
        }
    }
} finally {
    client.close();
}

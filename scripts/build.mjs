import { mkdir, copyFile, cp, rm } from 'node:fs/promises';
import database from '../data.json' with { type: 'json' };
import { validateData } from '../netlify/lib/data.mjs';

// data.json only seeds an empty database, but it must still fit the schema.
const errors = validateData(database);
if (errors.length) throw new Error(`data.json non è valido:\n- ${errors.join('\n- ')}`);

// The app data is served by /api/players from the database: data.json is not
// published, so a stale copy can never be read by mistake.
await rm('dist', { recursive: true, force: true });
await mkdir('dist', { recursive: true });
for (const file of ['index.html', 'regolamento.md', 'manifest.webmanifest',
    'pwa.js', 'sw.js', 'admin.html', 'admin.js', 'admin.css']) {
    await copyFile(file, `dist/${file}`);
}
await cp('image', 'dist/image', { recursive: true });

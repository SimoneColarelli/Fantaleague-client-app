// Applica le migrazioni di db/migrations al database di DATABASE_URL.
// Gira nel build di Netlify (produzione o deploy preview, ognuno con il suo
// database) e in locale con `npm run db:migrate`, che legge .env se c'è.

import { Pool } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-serverless';
import { migrate } from 'drizzle-orm/neon-serverless/migrator';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error(
    'DATABASE_URL non è impostata: serve la stringa di connessione di Neon (in locale nel file .env, su Netlify nelle variabili d\'ambiente).',
  );
  process.exit(1);
}

const pool = new Pool({ connectionString: url });
try {
  await migrate(drizzle({ client: pool }), { migrationsFolder: 'db/migrations' });
  console.log('Migrazioni del database applicate.');
} finally {
  await pool.end();
}

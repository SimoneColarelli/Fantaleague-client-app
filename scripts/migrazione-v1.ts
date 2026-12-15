// Migra i dati dell'app v1 nel database di DATABASE_URL (docs/progettazione-v2.md §10).
//
//   npm run db:migra-v1                 dati live da magicleaguemanager.netlify.app
//   npm run db:migra-v1 -- --azzera     svuota prima il database (solo se dopo la
//                                       migrazione precedente non è cambiato niente)
//   npm run db:migra-v1 -- --sorgente legacy/data.json   dati da un file
//
// Tutto avviene in una transazione: se la verifica finale non torna, il
// database resta com'era.

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readSheet } from 'read-excel-file/node';
import { dataNelFuso } from '../src/domain/date';
import { leggiListone } from '../src/domain/listone';
import { creaDbTransazionale } from '../server/db';
import {
  azzeraDatabase,
  databaseVuoto,
  ErroreMigrazione,
  leggiDatiV1,
  migraDatiV1,
  valoriSquadreV1,
  verificaMigrazioneV1,
  type RiepilogoMigrazione,
} from '../server/migrazione/v1';

const { values: opzioni } = parseArgs({
  options: {
    sorgente: { type: 'string', default: 'https://magicleaguemanager.netlify.app/api/players' },
    listone: { type: 'string', default: 'dati fanta/listone.xlsx' },
    asta: { type: 'string', default: 'dati fanta/file rose inizio stagione post asta 26-27.csv' },
    regolamento: { type: 'string', default: 'legacy/regolamento.md' },
    azzera: { type: 'boolean', default: false },
  },
});

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL non è impostata: serve la stringa di connessione di Neon (in locale nel file .env).');
  process.exit(1);
}

async function leggiSorgente(sorgente: string): Promise<unknown> {
  if (!/^https?:\/\//.test(sorgente)) return JSON.parse(readFileSync(sorgente, 'utf8'));
  const risposta = await fetch(sorgente, { headers: { accept: 'application/json' } });
  if (!risposta.ok) throw new Error(`Dati v1 non disponibili da ${sorgente}: HTTP ${risposta.status}.`);
  return risposta.json();
}

const oggi = dataNelFuso(new Date());
console.log(`Database: ${new URL(url).host}`);
console.log(`Dati v1:  ${opzioni.sorgente}`);

const datiV1 = leggiDatiV1(await leggiSorgente(opzioni.sorgente!));
const input = {
  datiV1,
  listone: {
    tutti: leggiListone((await readSheet(opzioni.listone!, 'Tutti')) as unknown[][]).giocatori,
    ceduti: leggiListone((await readSheet(opzioni.listone!, 'Ceduti')) as unknown[][]).giocatori,
  },
  fileAsta: readFileSync(opzioni.asta!, 'utf8'),
  regolamento: readFileSync(opzioni.regolamento!, 'utf8'),
  oggi,
};

const { db, chiudi } = creaDbTransazionale(url);
try {
  const riepilogo: RiepilogoMigrazione = await db.transaction(async (tx) => {
    if (!(await databaseVuoto(tx))) {
      if (!opzioni.azzera) {
        throw new ErroreMigrazione([
          'Il database non è vuoto. Per ripartire da capo usa --azzera (funziona solo se dopo la migrazione non è cambiato niente).',
        ]);
      }
      await azzeraDatabase(tx);
      console.log('Database azzerato.');
    }
    const r = await migraDatiV1(tx, input);
    const differenze = await verificaMigrazioneV1(tx, datiV1, oggi);
    if (differenze.length > 0) throw new ErroreMigrazione(['La verifica finale non torna:', ...differenze]);
    return r;
  });

  console.log(`\nMigrazione completata: ${riepilogo.fantasquadre} fantasquadre, ${riepilogo.giocatori} giocatori, ${riepilogo.convocati} convocati.`);
  for (const scambio of riepilogo.scambi) {
    const prezzi = scambio.acquisti.map((a) => `${a.nome} ${a.prezzo}`).join(', ');
    console.log(`Scambio del ${scambio.data} (operazione ${scambio.operazioneId}): ${prezzi}.`);
  }
  for (const avviso of riepilogo.avvisi) console.log(`Avviso: ${avviso}`);
  console.log('\nVerifica superata: ogni squadra e ogni contratto coincidono con l\'app v1.');
  console.table(valoriSquadreV1(datiV1));
} catch (errore) {
  if (errore instanceof ErroreMigrazione) {
    console.error('\nMigrazione annullata, il database non è stato modificato:');
    for (const problema of errore.problemi) console.error(`- ${problema}`);
    process.exitCode = 1;
  } else {
    throw errore;
  }
} finally {
  await chiudi();
}

# Magic Fantaleague

App di supporto alla Magic Fantalega: rose, contratti, valori di svincolo, mercato e storico delle operazioni.

- Progettazione e regole di gioco: [docs/progettazione-v2.md](docs/progettazione-v2.md)
- App attuale (v1), come riferimento: [legacy/](legacy/)

## Stack

React + TypeScript + Vite (PWA) per il client, Netlify Functions con Hono per le API, Postgres su Neon con Drizzle ORM. Le regole di gioco stanno in `src/domain`: solo funzioni pure, coperte da test.

## Comandi

| Comando | A cosa serve |
|---|---|
| `npm install` | installa le dipendenze (Node 22) |
| `npm run dev` | avvia il client in locale su http://localhost:5173 |
| `npm run dev:prova` | come `dev`, ma con un database in memoria con i dati reali: si può provare l'area admin (password `prova-admin-locale`) senza toccare Neon; ogni riavvio riparte da capo |
| `npm test` | esegue tutti i test |
| `npm run typecheck` | controlla i tipi TypeScript |
| `npm run build` | compila il client in `dist/` |
| `npm run db:generate` | crea una migrazione dopo una modifica a `db/schema.ts` |
| `npm run db:migrate` | applica le migrazioni al database di `DATABASE_URL` |
| `npm run db:migra-v1` | porta i dati della v1 nel database di `DATABASE_URL` (solo su database vuoto, oppure con `-- --azzera`) |

Per il database in locale copia `.env.example` in `.env` e inserisci la stringa di connessione del ramo `dev` di Neon. Per l'area admin servono anche `ADMIN_PASSWORD` (almeno 16 caratteri) e `ADMIN_SESSION_SECRET` (almeno 32). Il file `.env` non va su git.

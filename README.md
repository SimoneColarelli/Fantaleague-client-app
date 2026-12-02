# Magic Fantaleague — backend, admin e PWA

L'app pubblica legge `/api/players`, che restituisce la stessa struttura di `data.json` (`fantasquadre` e `giocatori`). I dati di base restano in `data.json`; il valore `convocato` salvato dall'admin è conservato in un database **SQLite su cloud (Turso / libSQL)** e prevale su quello del JSON. Gli altri campi non sono modificabili tramite API.

Il backend è composto da Netlify Functions:

| Endpoint | Accesso | Funzione |
| --- | --- | --- |
| `GET /api/players` | pubblico | Dati per l'app (data.json + convocazioni salvate) |
| `PATCH /api/players` | admin | Cambia `convocato` di un giocatore (`{ nome, convocato }`), rispettando il limite di cambi |
| `GET /api/cambi` | admin | Contatori, limiti e movimenti di ogni fantasquadra |
| `POST /api/cambi` | admin | `{ azione: "limite", limite, fantasquadra_id? }` oppure `{ azione: "reset", fantasquadra_id? }`; senza `fantasquadra_id` vale per tutte |
| `GET/POST/DELETE /api/admin-session` | — | Accesso admin con password (sessione di 8 ore in cookie firmato) |

## Cambi di convocazione

Un **cambio** è un giocatore tolto dai convocati più un altro aggiunto, nella stessa fantasquadra (quella in cui il giocatore è in rosa: la squadra che lo ha in prestito, altrimenti il proprietario).

- Ogni fantasquadra ha un limite, **2** se non impostato diversamente. L'admin può cambiarlo (da 0 a 99) per una sola squadra o per tutte, da **Admin → Limiti e contatori cambi**.
- Il contatore conta i movimenti dall'ultimo azzeramento: cambi usati = il maggiore tra giocatori usciti e giocatori entrati. Una sola uscita (o una sola entrata) occupa già un cambio, che si completa con il movimento opposto.
- Riportare un giocatore al valore che aveva all'ultimo azzeramento annulla il movimento e libera il cambio.
- Superato il limite, il salvataggio viene rifiutato (HTTP 409) e nulla viene scritto. Abbassare il limite sotto i cambi già usati blocca solo nuovi movimenti.
- **Azzera** riporta il contatore a zero (per una squadra o per tutte) senza toccare le convocazioni: da quel momento i valori attuali diventano il punto di partenza.

Ogni modifica (convocazione, limite, azzeramento, import) è registrata nella tabella `registro` con data e ora.

## Attivazione

### 1. Database Turso

1. Crea un account su [turso.tech](https://turso.tech) (il piano gratuito è sufficiente) e installa la [CLI](https://docs.turso.tech/cli/introduction), oppure usa la dashboard web.
2. `turso db create fantaleague` — scegli una regione vicina (es. Europa).
3. `turso db show fantaleague --url` → copia l'URL `libsql://…`.
4. `turso db tokens create fantaleague` → copia il token.

Le tabelle vengono create automaticamente alla prima richiesta.

### 2. Variabili d'ambiente su Netlify

Nelle variabili del sito, con scope **Functions** (mai in Git o nel frontend):

| Variabile | Valore |
| --- | --- |
| `TURSO_DATABASE_URL` | URL `libsql://…` del database |
| `TURSO_AUTH_TOKEN` | Token del database |
| `ADMIN_PASSWORD` | Password admin, almeno 16 caratteri |
| `ADMIN_SESSION_SECRET` | Segreto casuale di almeno 32 caratteri: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

Configura le variabili **prima** del deploy: senza database `/api/players` risponde 503 e l'app pubblica non carica i dati. Per i deploy di preview usa, se possibile, un database diverso (Netlify permette valori diversi per contesto): altrimenti le preview scrivono sui dati di produzione.

### 3. Deploy e migrazione da Netlify Blobs

Pubblica con un deploy che esegua il build e includa le Functions (collegamento Git oppure Netlify CLI; il solo trascinamento dei file statici non basta). `netlify.toml` configura build `npm run build`, cartella pubblica `dist` e Functions in `netlify/functions`.

Alla prima richiesta in produzione le convocazioni salvate dalla versione precedente in Netlify Blobs (chiavi `player-name/…` dello store `CONVOCATI_STORE`, predefinito `fantaleague-convocati`) vengono copiate nel database **una sola volta**, senza sostituire valori già presenti e senza consumare cambi. L'esito è visibile nel `registro` (`azione = 'import'`, `valore` = numero di giocatori importati). Lo store Blobs non viene modificato: dopo aver verificato i dati puoi eliminarlo e rimuovere la dipendenza `@netlify/blobs` (usata solo per questa migrazione). In `netlify dev` l'import non viene mai eseguito.

### 4. Verifica

Apri `/admin.html`, accedi, scegli una squadra, togli un convocato e aggiungine un altro: il riquadro mostra "Cambi usati: 1 di 2". Ricarica l'app pubblica per verificare badge e conteggi.

## Note

- Mantieni i nomi dei giocatori univoci e identici quando aggiorni `data.json`: le convocazioni salvate sono associate al nome (il build blocca nomi vuoti o duplicati). Una rinomina richiede di aggiornare anche la riga nella tabella `convocazioni`.
- Le convocazioni salvate prevalgono sul valore nel JSON anche nei deploy successivi.
- Backup del database: `turso db shell fantaleague .dump > backup.sql`.
- Accesso admin: password unica, sessione di 8 ore. Ruotare la password o il segreto invalida le sessioni esistenti.

## Smartphone

Il sito HTTPS è installabile come PWA. Su iPhone usa Safari → Condividi → Aggiungi alla schermata Home; su Android usa il menu di Chrome → Installa app/Aggiungi alla schermata Home. La PWA apre l'app pubblica, da cui si entra in **Admin**. La shell può essere memorizzata offline; lettura dati, accesso e salvataggio richiedono Internet. Le API e `data.json` non sono memorizzati dal service worker.

## Sviluppo locale

`npm ci`, `npm test`, `npm run build`. I test usano un database SQLite su file temporaneo.

Per provare le Functions usa Netlify Dev con un database locale: `turso dev --db-file local.db` avvia un server libSQL su `http://127.0.0.1:8080`; imposta `TURSO_DATABASE_URL=http://127.0.0.1:8080` (nessun token) e le variabili admin in un file `.env` non versionato. Un server statico permette solo l'anteprima dell'app pubblica, che in assenza dell'endpoint (404) legge il JSON originale.

Riferimenti: [Turso](https://docs.turso.tech), [libSQL client](https://docs.turso.tech/sdk/ts/reference), [Netlify Functions](https://docs.netlify.com/build/functions/overview/), [variabili d'ambiente](https://docs.netlify.com/build/environment-variables/overview/).

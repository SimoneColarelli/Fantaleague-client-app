# Magic Fantaleague — backend, admin e PWA

Tutti i dati dell'app (fantasquadre e giocatori) sono salvati in un database **SQLite su cloud (Turso / libSQL)**, che è la fonte unica dei dati. L'app pubblica legge `/api/players`, che restituisce la stessa struttura di sempre (`{ "fantasquadre": [...], "giocatori": [...] }`, stessi campi nello stesso ordine), quindi il frontend non cambia.

`data.json` serve solo a **riempire il database la prima volta** che è vuoto (al primo deploy). Dopo, modificare `data.json` e fare un deploy non cambia i dati dell'app: per aggiornarli usa lo script `npm run db` descritto sotto. `data.json` non viene più pubblicato sul sito.

Il backend è composto da Netlify Functions:

| Endpoint | Accesso | Funzione |
| --- | --- | --- |
| `GET /api/players` | pubblico | Tutti i dati dell'app, letti dal database |
| `PATCH /api/players` | admin | Cambia `convocato` di un giocatore (`{ nome, convocato }`), rispettando il limite di cambi |
| `GET /api/cambi` | admin | Contatori, limiti e movimenti di ogni fantasquadra |
| `POST /api/cambi` | admin | `{ azione: "limite", limite, fantasquadra_id? }` oppure `{ azione: "reset", fantasquadra_id? }`; senza `fantasquadra_id` vale per tutte |
| `GET/POST/DELETE /api/admin-session` | — | Accesso admin con password (sessione di 8 ore in cookie firmato) |

## Database

| Tabella | Contenuto |
| --- | --- |
| `fantasquadre` | Una riga per fantasquadra, con tutti i campi di `data.json` |
| `giocatori` | Una riga per giocatore, con tutti i campi di `data.json` (nome univoco) |
| `cambi_fantasquadre` | Limite di cambi e data dell'ultimo azzeramento di ogni fantasquadra |
| `cambi_movimenti` | Giocatori la cui convocazione è cambiata dall'ultimo azzeramento, con il valore di partenza |
| `registro` | Storico di ogni modifica: convocazioni, limiti, azzeramenti, import |
| `meta` | Operazioni una tantum già eseguite (seed iniziale, import da Netlify Blobs) |

Le tabelle sono create automaticamente alla prima richiesta. Le colonne di `fantasquadre` e `giocatori` sono definite in `netlify/lib/data.mjs`: per aggiungere un nuovo campo ai dati va aggiunto anche lì (l'import rifiuta campi sconosciuti, così nessun dato viene perso in silenzio).

## Aggiornare i dati

Lo script lavora sul database indicato da `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` (dall'ambiente o da un file `.env` non versionato):

```sh
npm run db -- export dati.json            # scarica tutti i dati attuali (stesso formato di data.json)
# ... modifica dati.json ...
npm run db -- import dati.json            # anteprima: mostra cosa cambierebbe, non scrive nulla
npm run db -- import dati.json --yes      # sostituisce fantasquadre e giocatori con il contenuto del file
```

Parti sempre da un export recente: l'import sostituisce tutti i dati, comprese le convocazioni modificate dall'admin. L'anteprima elenca i giocatori a cui cambierebbe `convocato`. Il file viene validato (campi, tipi, nomi e id univoci, riferimenti alle fantasquadre) e la sostituzione avviene in un'unica operazione atomica. Limiti e contatori dei cambi restano invariati; i movimenti annullati dall'import smettono di contare. L'export serve anche come backup.

## Cambi di convocazione

Un **cambio** è un giocatore tolto dai convocati più un altro aggiunto, nella stessa fantasquadra (quella in cui il giocatore è in rosa: la squadra che lo ha in prestito, altrimenti il proprietario).

- Ogni fantasquadra ha un limite, **2** se non impostato diversamente. L'admin può cambiarlo (da 0 a 99) per una sola squadra o per tutte, da **Admin → Limiti e contatori cambi**.
- Il contatore conta i movimenti dall'ultimo azzeramento: cambi usati = il maggiore tra giocatori usciti e giocatori entrati. Una sola uscita (o una sola entrata) occupa già un cambio, che si completa con il movimento opposto.
- Riportare un giocatore al valore che aveva all'ultimo azzeramento annulla il movimento e libera il cambio.
- Superato il limite, il salvataggio viene rifiutato (HTTP 409) e nulla viene scritto. Abbassare il limite sotto i cambi già usati blocca solo nuovi movimenti.
- **Azzera** riporta il contatore a zero (per una squadra o per tutte) senza toccare le convocazioni: da quel momento i valori attuali diventano il punto di partenza.

## Attivazione

### 1. Database Turso

1. Crea un account su [turso.tech](https://turso.tech) (il piano gratuito è sufficiente) e installa la [CLI](https://docs.turso.tech/cli/introduction), oppure usa la dashboard web.
2. `turso db create fantaleague` — scegli una regione vicina (es. Europa).
3. `turso db show fantaleague --url` → copia l'URL `libsql://…`.
4. `turso db tokens create fantaleague` → copia il token.

### 2. Variabili d'ambiente su Netlify

Nelle variabili del sito, con scope **Functions** (mai in Git o nel frontend):

| Variabile | Valore |
| --- | --- |
| `TURSO_DATABASE_URL` | URL `libsql://…` del database |
| `TURSO_AUTH_TOKEN` | Token del database |
| `ADMIN_PASSWORD` | Password admin, almeno 16 caratteri |
| `ADMIN_SESSION_SECRET` | Segreto casuale di almeno 32 caratteri: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |

Configura le variabili **prima** del deploy: senza database `/api/players` risponde 503 e l'app pubblica non carica i dati. Per i deploy di preview usa, se possibile, un database diverso (Netlify permette valori diversi per contesto): altrimenti le preview scrivono sui dati di produzione.

### 3. Deploy e migrazione

Pubblica con un deploy che esegua il build e includa le Functions (collegamento Git oppure Netlify CLI; il solo trascinamento dei file statici non basta). `netlify.toml` configura build `npm run build`, cartella pubblica `dist` e Functions in `netlify/functions`.

Alla prima richiesta in produzione, una sola volta e senza intervento:

1. il database vuoto viene riempito con `data.json` (`registro`: `azione = 'seed'`);
2. le convocazioni salvate dalla versione precedente in Netlify Blobs (chiavi `player-name/…` dello store `CONVOCATI_STORE`, predefinito `fantaleague-convocati`) vengono applicate ai giocatori, senza consumare cambi (`registro`: `azione = 'import-blobs'`, `valore` = convocazioni lette).

Se due richieste arrivano insieme, solo una esegue ciascun passaggio. Lo store Blobs non viene modificato: dopo aver verificato i dati puoi eliminarlo e rimuovere la dipendenza `@netlify/blobs` (usata solo per questa migrazione). In `netlify dev` l'import da Blobs non viene mai eseguito.

### 4. Verifica

Apri l'app pubblica e controlla che squadre e giocatori siano quelli attesi (puoi confrontarli con `npm run db -- export`). Poi apri `/admin.html`, accedi, scegli una squadra, togli un convocato e aggiungine un altro: il riquadro mostra "Cambi usati: 1 di 2".

## Note

- I nomi dei giocatori devono essere univoci: contatori e movimenti dei cambi sono associati al nome.
- Accesso admin: password unica, sessione di 8 ore. Ruotare la password o il segreto invalida le sessioni esistenti.
- Backup: `npm run db -- export backup.json`, oppure `turso db shell fantaleague .dump > backup.sql` per l'intero database.

## Smartphone

Il sito HTTPS è installabile come PWA. Su iPhone usa Safari → Condividi → Aggiungi alla schermata Home; su Android usa il menu di Chrome → Installa app/Aggiungi alla schermata Home. La PWA apre l'app pubblica, da cui si entra in **Admin**. La shell può essere memorizzata offline; lettura dati, accesso e salvataggio richiedono Internet. Le API non sono memorizzate dal service worker.

## Sviluppo locale

`npm ci`, `npm test`, `npm run build`. I test usano database SQLite su file temporanei.

Per provare le Functions usa Netlify Dev con un database locale: `turso dev --db-file local.db` avvia un server libSQL su `http://127.0.0.1:8080`; imposta `TURSO_DATABASE_URL=http://127.0.0.1:8080` (nessun token) e le variabili admin in un file `.env` non versionato. Anche lo script `npm run db` accetta un database su file (`TURSO_DATABASE_URL=file:local.db`).

Riferimenti: [Turso](https://docs.turso.tech), [libSQL client](https://docs.turso.tech/sdk/ts/reference), [Netlify Functions](https://docs.netlify.com/build/functions/overview/), [variabili d'ambiente](https://docs.netlify.com/build/environment-variables/overview/).

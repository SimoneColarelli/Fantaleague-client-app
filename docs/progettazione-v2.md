# Magic Fantaleague v2 — Progettazione

> Versione del 14/12/2026, approvata; branch `feature/v2`.
> Fonti: `Specifications.txt`, `regolamento.md`, risposte del 14/12/2026.
> Le voci **[DA DEFINIRE]** si decidono più avanti: l'elenco è in §13.

## 1. Obiettivo

Riscrivere l'app di supporto alla Magic Fantalega mantenendo l'indirizzo attuale (magicleaguemanager.netlify.app) e i dati esistenti:

- **client pubblico** (mobile first, installabile come PWA): Fantasquadre, Giocatori, Operazioni, Simulatori; il Regolamento passa in una posizione secondaria; resta l'accesso Admin;
- **client admin**, protetto da password;
- **backend** (API) e **database** relazionale.

Restano fuori: il gioco vero e proprio (formazioni, voti, calendari), che resta su Leghe Fantacalcio, e le operazioni con più di due squadre, che l'admin gestisce a monte.

## 2. Decisioni prese

| Tema | Decisione |
|---|---|
| Scadenza contratto | Acquisto tra agosto e dicembre: 30/06 dell'anno + 4. Acquisto tra gennaio e febbraio: 30/06 dell'anno + 3. Assunzione per i mesi non coperti: luglio come agosto–dicembre, marzo–giugno come gennaio–febbraio. In pratica: 30/06 dell'anno di fine stagione + 3. |
| Valore di svincolo | Port fedele della funzione Java, adattato alla tabella fasce modificabile. |
| Prestiti negli aggiornamenti | Si aggiornano quotazione e stato in Serie A; dq e valore restano invariati. |
| Stato in Serie A | È in Serie A solo chi compare nel foglio "Tutti" del file 1. Per chi non c'è non si calcola nulla. |
| Convocazioni | Nei periodi di non mercato ogni ingresso in lista conta come un cambio e le uscite sono libere. Il contatore si azzera a ogni periodo; massimo predefinito 2. Nei periodi di mercato i cambi sono illimitati. |
| Simulatore del valore | Unici input: il giocatore e un'ipotetica nuova quotazione. |
| Import dell'asta | Il file 2 contiene le rose complete esportate da Leghe; sono nuovi i giocatori che non sono già di quella squadra. Un valore 0 blocca l'import. |
| Violazioni | Ogni violazione di una regola blocca l'operazione con un messaggio. |
| Vincoli dal regolamento | Bloccano anche le operazioni di mercato e i prolungamenti che porterebbero gli FM sotto zero, e le cessioni, gli svincoli e i nuovi prestiti di giocatori già in prestito. Le regole legate alla "stessa sessione" non si implementano: le gestisce l'admin a monte. |
| Import dell'asta, incongruenze | Se un giocatore di proprietà di una squadra manca dal suo blocco nel file di Leghe, l'import si blocca e il giocatore viene segnalato. |
| Export per Leghe | Tutti i giocatori di proprietà (quelli in prestito restano nella rosa del proprietario, come in asta), con il prezzo d'acquisto nella terza colonna. |
| Cambi convocati | Vale solo il massimo globale, senza rettifiche per singola squadra. |
| Storico iniziale | Lo stato dopo l'asta del 07/09/2026 è un seed, non un'operazione. Come operazioni si caricano solo i due scambi di settembre. |
| Database | Neon Free, con un account gratuito separato da Netlify. |
| Cache dei dati | Il database si interroga solo quando i dati sono cambiati. Le API pubbliche stanno nella cache della CDN di Netlify, invalidata a ogni modifica; l'app tiene una copia locale dei dati e all'apertura controlla solo la versione (§3.5). |
| Operazioni | Solo tra due squadre. |
| Regolamento | Upload di un file .md; niente immagini, i contenuti vengono resi in HTML. |
| Admin | Una sola password. |
| Costi | Tutto gratuito, nessun dominio custom. |
| Tempi | Versione minima pronta per la sessione invernale (gennaio 2027). |
| Grafica | Tema scuro attuale, UX/UI rifatta mobile first. |

## 3. Architettura

### 3.1 Componenti

```text
Browser (PWA, React)
  ├─ copia locale dei dati   IndexedDB, con la versione
  ├─ client pubblico         /        bundle principale
  └─ client admin            /admin   bundle separato, caricato solo su /admin
          │  HTTPS + JSON
CDN Netlify   cache durevole delle API pubbliche, invalidata a ogni modifica
          │  solo se la risposta non è in cache
Netlify Functions (Node 22, TypeScript)
  └─ api   /api/*   un'unica function con router (Hono)
          │  driver serverless di Neon
Neon Postgres (piano Free)
```

### 3.2 Vincolo "tutto gratuito"

- **Netlify.** Il team è sul piano **Free a crediti**: 300 crediti al mese. Quando finiscono, il sito va in pausa fino al mese successivo. Ogni deploy di produzione costa 15 crediti; i deploy preview sono gratuiti.
- **Netlify Database: scartato.** Consuma crediti per il compute (10 crediti per GB-ora) e per la banda. Con il database acceso anche solo un'ora al giorno si arriverebbe a circa 300 crediti al mese, e il sito andrebbe in pausa.
- **Neon Free: scelto.** È un account separato, gratuito e senza carta. Limiti mensili per progetto, verificati il 14/12/2026:
  - 100 CU-ore di compute, condivise da tutti i rami, quindi anche da `dev`;
  - 1 GB di storage;
  - 5 GB di trasferimento dati.

  Dopo 5 minuti di inattività il database si sospende e non consuma; il primo accesso dopo la pausa è più lento di circa mezzo secondo. Oltre i limiti non addebita nulla: sospende il database fino al mese successivo, senza perdere dati.
  - **Soglia del compute:** il consumo dipende dal tempo di accensione, non dal numero di richieste. Alla dimensione minima (0,25 CU), 100 CU-ore sono 400 ore di accensione al mese. Ogni risveglio tiene acceso il database almeno 5 minuti, quindi servirebbero circa 4.800 risvegli al mese, uno ogni 9 minuti giorno e notte. Con la cache (§3.5) il database si sveglia solo dopo una modifica: i consumi stimati vanno da circa 2 CU-ore in un mese fuori mercato a 15 nel mese di mercato più intenso.
  - **Sviluppo:** il ramo `dev` consuma dalle stesse 100 CU-ore. I test usano un Postgres in memoria (PGlite) e non toccano Neon.
- **Regole operative:**
  - si sviluppa in locale e sui deploy preview, che sono gratuiti;
  - si fa un deploy di produzione solo per i rilasci (indicativamente al massimo 8 al mese);
  - quando non è cambiato niente, aprire l'app costa una sola richiesta minima servita dalla CDN, senza function né database (§3.5).

### 3.3 Stack

- **Frontend:** React + TypeScript + Vite, React Router, TanStack Query, Tailwind CSS, vite-plugin-pwa. I file xlsx si leggono nel browser con `read-excel-file`.
- **Backend:** Netlify Functions in TypeScript con il router Hono. Gli input si validano con schemi Zod condivisi con il client.
- **Database:** Postgres su Neon con Drizzle ORM. Le migrazioni (drizzle-kit) vengono applicate nel build di Netlify sul database del contesto: produzione oppure preview.
- **Progetto Neon:** `magic-fantaleague` (id `square-lab-94009757`), Postgres 18, creato il 14/12/2026.
- **Rami Neon:** `production` (il ramo principale) per la produzione, `dev` per lo sviluppo locale e i deploy preview. Il ramo `production` resta vuoto fino al primo deploy della v2, che crea le tabelle.
- **Regione Neon:** AWS US East 2 (Ohio), la stessa delle Netlify Functions, che sul piano Free girano lì. Ogni pagina fa più query tra function e database, quindi conviene tenerli vicini.
- **Logica di gioco:** un modulo `src/domain` di sole funzioni pure, senza I/O. Lo usano i simulatori, le anteprime e le API. È testato con Vitest.

### 3.4 Struttura del repository

```text
src/domain/          regole di gioco (funzioni pure + test)
src/shared/          tipi delle API condivisi tra client e server; lega.ts calcola la vista
                     della lega (rosa, convocati, avvisi, medie) dai dati grezzi
src/dati/            cache dei dati nel client: query, copia locale, controllo della versione
src/public/          client pubblico
src/admin/           client admin (bundle separato)
src/ui/              layout e componenti condivisi
server/              app Hono con le rotte /api, accesso al DB, import; scritture.ts è il
                     percorso comune di ogni scrittura (§3.5); admin/ ha sessione, schemi
                     di validazione e rotte dell'area admin; migrazione/v1.ts porta i dati
                     della v1 nel database
netlify/functions/   api.mts (router /api/*)
db/                  schema.ts, migrazioni e test dello schema
scripts/             db-migrate.ts; migrazione-v1.ts (npm run db:migra-v1)
legacy/              l'app attuale, come riferimento
dati fanta/          file reali della stagione, usati anche nei test
docs/                questo documento
```

### 3.5 Cache dei dati

**Obiettivo:** i dati cambiano solo con le scritture dell'admin (operazioni, import, impostazioni), rare fuori dal mercato. Il database si interroga solo quando i dati sono cambiati; il resto del tempo i dati arrivano dalla copia locale dell'app o dalla cache della CDN.

**Tre livelli:**

| Livello | Cosa conserva | Quando si aggiorna |
|---|---|---|
| App (IndexedDB) | gli ultimi dati scaricati, con la loro versione e l'ora del download | quando la versione sul server è diversa |
| CDN di Netlify (cache durevole) | le risposte delle API pubbliche | si svuota a ogni modifica e a ogni deploy |
| Database | i dati veri | viene letto solo quando la CDN non ha la risposta |

**Apertura dell'app:**
1. L'app mostra subito i dati locali, anche offline.
2. Chiede `GET /api/versione` (circa 50 byte). Risponde la CDN, senza function né database.
3. Se la versione è uguale a quella locale, finisce qui. Se è diversa, scarica `GET /api/dati` e gli altri dati che l'utente sta guardando, e li salva in locale.

Il controllo della versione si ripete quando si torna sull'app o torna la connessione (al massimo una volta al minuto). È del tutto automatico: per scelta dell'utente (15/12/2026) non ci sono indicatori "Dati aggiornati al …" né un pulsante "Aggiorna". Se il server non risponde, l'app continua con i dati locali senza avvisi.

**Intestazioni delle API pubbliche** (tutte GET):
- per la CDN: `Netlify-CDN-Cache-Control: public, durable, s-maxage=31536000`, cioè fino a nuova modifica;
- per il browser: `Cache-Control: public, max-age=0, must-revalidate`, così il browser chiede sempre alla CDN;
- tag di cache: `dati` per tutto tranne il regolamento, che ha il tag `regolamento`;
- `Netlify-Vary: query=stagione` su `/api/operazioni`, così gli altri parametri non moltiplicano le copie in cache.

**Invalidazione:**
- Ogni scrittura passa da `server/scritture.ts`: una transazione che blocca la riga dei parametri, controlla la versione vista dall'admin, chiude i prestiti scaduti (§5.7), applica la modifica e incrementa `parametri.versione`. Dopo il commit l'API chiama `purgeCache({ tags: ['dati', 'regolamento'] })` di `@netlify/cache`, una volta per richiesta, su tutti i deploy del sito.
- Netlify accetta al massimo 2 svuotamenti ogni 5 secondi per tag. Se risponde con un errore (per esempio 429) l'API riprova due volte, a 2 secondi di distanza. Per questo l'admin salva i cambi dei convocati in blocco, con un solo "Salva".
- Se lo svuotamento fallisce, la modifica resta salvata e l'admin vede un avviso con "Aggiorna il sito" (`POST /api/admin/cache`); lo stesso pulsante c'è nella home dell'admin.
- Un deploy svuota la cache in automatico.
- Le API admin non passano dalla cache (`Cache-Control: no-store`): l'admin vede sempre lo stato del database.

**Dati indipendenti dalla data:** le API restituiscono dati grezzi (contratti, prestiti con le date, periodi). Prestiti attivi, rosa, convocati, avvisi e medie li calcola il client con `src/domain`, usando la data di oggi. Così una risposta rimasta in cache per settimane resta giusta anche quando un prestito finisce. Per lo stesso motivo non serve un job giornaliero (§5.7).

**Costi stimati fuori mercato:** ogni apertura costa una richiesta alla CDN e nessuna al database, quindi Neon resta sospeso. Per esempio 10 utenti che aprono l'app 5 volte al giorno fanno circa 1.500 richieste al mese, cioè 0,3 crediti Netlify (2 crediti ogni 10.000 richieste). Dopo una modifica, il primo che apre l'app risveglia il database (circa mezzo secondo in più); per tutti gli altri risponde la CDN.

**Vincoli:**
- Non attivare mai la protezione con password di Netlify (basic auth): disattiva la cache della CDN su tutto il sito.
- `netlify dev` non simula la cache della CDN: il comportamento si verifica su un deploy preview, con l'intestazione `Cache-Status`.
- Il service worker mette in cache solo la shell dell'app; i dati li gestisce l'app.

**Come è fatto nel client** (`src/dati`):
- TanStack Query con `staleTime: Infinity`: i dati non scadono mai per tempo, li rinnova solo il controllo della versione.
- La copia locale è salvata in IndexedDB con il persister di TanStack Query: dura al massimo 30 giorni e si scarta se cambia il formato dei dati (`FORMATO_DATI`).
- `gcTime: Infinity`: le query non si eliminano mai dalla memoria. Un valore sopra i 24,8 giorni supera il massimo di `setTimeout`: il timer scatterebbe subito e la libreria cancellerebbe i dati appena ripresi dalla copia locale, riscaricandoli a ogni avvio. Lo verifica `src/dati/client.test.ts`.
- La richiesta della versione usa `cache: 'no-cache'`, così il browser chiede sempre alla CDN.

## 4. Modello dati

Convenzioni: FM, valori e quotazioni sono interi; date in formato `date`, istanti in `timestamptz`.

### parametri (riga unica)

| Campo | Default | Note |
|---|---|---|
| max_rosa | 35 | |
| min_rosa | 23 | |
| max_convocati | 30 | |
| min_convocati | 23 | |
| min_portieri | 2 | vale sia in rosa sia tra i convocati |
| max_cambi_non_mercato | 2 | |
| versione | | contatore per la concorrenza ottimistica |

### fasce

| Fascia | Valore | dq+ | dq− |
|---|---|---|---|
| 1 | 1–49 | 21,5 | −3 |
| 2 | 50–99 | 18 | −8 |
| 3 | 100–199 | 12 | −12 |
| 4 | 200–399 | 8 | −18 |
| 5 | 400–599 | 3 | −21,5 |
| 6 | ≥ 600 | 1 | −30 |

Campi: `numero`, `valore_min`, `valore_max` (vuoto = senza limite), `dq_piu`, `dq_meno`. Gli intervalli devono partire da 1, essere contigui, senza buchi né sovrapposizioni.

### fantasquadre

`id`, `nome` (unico), `nome_leghe` (nome usato nei file di Leghe, solo se diverso da `nome`: U.S. Cremonegre è «curatta» e DeLorean FC è «Delorian FC»), `campionati`, `coppe`, `supercoppe`, `attiva`.
Gli FM non sono una colonna: sono la somma dei movimenti FM.

### giocatori (anagrafica)

`id`, `id_fantacalcio` (unico), `nome`, `ruoli` (ruoli Mantra, per esempio `{E,W}`), `ruolo` (P/D/C/A), `squadra_serie_a`, `in_serie_a`.

### contratti (proprietà di un giocatore)

`id`, `giocatore_id`, `fantasquadra_id` (proprietaria), `operazione_acquisto_id`, `data_acquisto`, `prezzo_acquisto` (immutabile), `fascia` (assegnata all'acquisto), `quotazione` (di riferimento), `dq`, `valore_svincolo`, `scadenza`, `prolungato`, `prolungabile`, `convocato`, `chiuso_il`, `motivo_chiusura` (ceduto | svincolato | scaduto), `operazione_chiusura_id`.

- Ogni giocatore ha al massimo un contratto aperto.
- `convocato` si riferisce alla lista della squadra in cui il giocatore è in rosa: quella che lo ha in prestito, se c'è un prestito, altrimenti la proprietaria.

### prestiti

`id`, `contratto_id`, `fantasquadra_id` (squadra che riceve il giocatore), `operazione_id`, `data_inizio`, `data_fine`, `chiuso_il`, `motivo_chiusura` (scadenza | anticipata | riscatto).

- Ogni contratto ha al massimo un prestito aperto.
- `data_fine` non può superare la scadenza del contratto.

### operazioni

`id`, `tipo`, `data`, `stagione` (per esempio `2026-27`), `periodo_id`, `fantasquadra_a_id`, `fantasquadra_b_id`, `fm_importo`, `fm_pagato_da`, `clausole_dettagli`, `etichetta` (per i movimenti manuali), `creata_il`, `annullata_il`.

Tipi:
- operazioni di mercato: `asta`, `scambio_definitivo`, `scambio_prestiti`, `svincolo`;
- eventi su contratti e FM: `prolungamento`, `fine_prestito`, `movimento_fm`, `scadenze_contratti`;
- aggiornamenti dal file 1: `aggiornamento_totale`, `aggiornamento_quotazioni`, `aggiornamento_serie_a`.

Il seed iniziale non è un'operazione: i suoi contratti non hanno un'operazione d'acquisto, e gli FM partono da un movimento "Saldo iniziale" senza operazione.

### righe_operazione

`id`, `operazione_id`, `giocatore_id`, `da_fantasquadra_id`, `a_fantasquadra_id`, `contratto_prima_id`, `contratto_dopo_id`, `prestito_id`, `prima` (jsonb), `dopo` (jsonb), `dettagli` (jsonb: quotazione usata, T e così via).

Servono per tre cose: lo storico leggibile con i valori prima → dopo, il filtro per giocatore e l'annullamento.

### movimenti_fm

`id`, `fantasquadra_id`, `operazione_id`, `importo` (positivo o negativo), `causale`, `data`.
Gli FM di una squadra sono la somma dei suoi `importo`.

### periodi

`id`, `tipo` (mercato | non_mercato), `inizio`, `fine` (vuota per il periodo corrente).
Quando l'admin apre o chiude il mercato, il periodo corrente si chiude e se ne apre uno nuovo.

### cambi_convocati

`id`, `contratto_id`, `fantasquadra_id`, `periodo_id`, `azione` (entrata | uscita), `conteggiato`, `creato_il`.

### regolamento

`id`, `markdown`, `caricato_il`. Si conservano tutte le versioni.

### backup

`id`, `motivo`, `dati` (jsonb), `creato_il`. Si crea in automatico prima di un ripristino e di ogni import massivo; si tengono gli ultimi 10.

## 5. Regole di gioco

Questa sezione è la specifica per l'implementazione e per i test.

### 5.1 Stagione e date

- **Stagione** di una data d: inizia il 1° luglio. Esempi: 07/09/2026 → `2026-27`; 15/01/2027 → `2026-27`.
- **Scadenza** per un acquisto in data d:
  - se il mese di d va da luglio a dicembre: 30/06 dell'anno di d + 4;
  - altrimenti: 30/06 dell'anno di d + 3.

  Esempi: 07/09/2026 → 30/06/2030; 20/01/2027 → 30/06/2030.
- Non si possono registrare operazioni con data futura.

### 5.2 Rosa, convocati e avvisi

- **Prestito attivo:** prestito aperto con data_inizio ≤ oggi ≤ data_fine.
- **In rosa nella squadra S** in due casi:
  - contratto aperto di S, giocatore in Serie A, nessun prestito attivo;
  - contratto aperto di un'altra squadra, prestito attivo verso S, giocatore in Serie A.
- **Convocabile** = in rosa. **Convocati** = giocatori in rosa con `convocato` vero.
- `convocato` torna falso quando cambia la squadra in cui il giocatore è in rosa: acquisto, inizio o fine di un prestito, svincolo, scadenza del contratto. Il passaggio fuori o dentro la Serie A non lo modifica: il giocatore semplicemente smette di essere contato, o torna a esserlo.
- Un prestito finito per data ma non ancora chiuso nel database (§5.7) rende il giocatore non convocato: lo stato si riferiva alla lista della squadra che lo aveva in prestito.
- **Avvisi**, solo nei periodi di non mercato, sia nel client pubblico sia nell'admin. Non bloccano nulla:
  - rosa sopra `max_rosa` o sotto `min_rosa`;
  - convocati sopra `max_convocati` o sotto `min_convocati`;
  - portieri (ruolo P) in rosa o tra i convocati sotto `min_portieri`.

### 5.3 Fasce e valore di svincolo

- **fascia(v)** è la fascia il cui intervallo contiene v. Viene assegnata all'acquisto in base al prezzo e non si ricalcola più, nemmeno se la tabella cambia.
- **valoreSvincolo(prezzo, dq)**, port della funzione Java:

```text
v = prezzo
se dq = 0: restituisci v
se dq > 0: ripeti dq volte
               f = fascia(v)           (fascia del valore corrente)
               v = tronca(v + f.dq_piu)
se dq < 0: f = fascia(v)               (cioè la fascia del prezzo)
           v = tronca(v + f.dq_meno × |dq|)
restituisci il maggiore tra v e 1
```

  `tronca` toglie i decimali andando verso lo zero, come il cast `(int)` di Java.
  I dq delle fasce hanno al più due decimali e i conti si fanno in centesimi interi, così il risultato è esatto anche dove la virgola mobile sbaglierebbe (per esempio 1,1 × 10).

- **Casi di test:**

  | Prezzo | dq | Valore |
  |---|---|---|
  | 40 | +2 | 79 |
  | 190 | +5 | 234 |
  | 1 | +1 | 22 |
  | 520 | +5 | 535 |
  | 520 | −1 | 498 |
  | 520 | −2 | 477 |
  | 45 | −20 | 1 |

  Esempio del regolamento (David): prezzo 520, con dq +5 vale 535, poi con dq −2 vale 477.

### 5.4 Aggiornamenti dal file 1 (foglio "Tutti")

**Aggiornamento totale**, per ogni contratto aperto:

| Caso | in_serie_a | quotazione | dq e valore |
|---|---|---|---|
| assente da "Tutti" | falso | invariata | invariati |
| presente, in prestito | vero | Qt.A M | invariati |
| presente, non in prestito | vero | Qt.A M | dq += Qt.A M − quotazione precedente; valore = valoreSvincolo(prezzo, dq), ricalcolato per tutti, così un cambio della tabella fasce vale dal primo aggiornamento |

Le altre due varianti:
- **aggiornamento quotazioni e Serie A:** si applicano solo le colonne in_serie_a e quotazione, a tutti i giocatori presenti;
- **aggiornamento Serie A:** si aggiorna solo in_serie_a.

Regole comuni:
- una quotazione vuota o pari a 0 vale 1;
- a ogni import, di qualunque tipo, si aggiornano anche nome, ruolo (P/D/C/A), ruoli Mantra e squadra di Serie A nell'anagrafica dei giocatori presenti nel foglio "Tutti";
- **controllo dei ruoli:** l'anteprima elenca i giocatori con contratto che cambiano ruolo, in due avvisi separati (ruolo classico e ruoli Mantra, perché le sigle si somigliano). A mercato chiuso avvisa anche se l'aggiornamento porta una squadra fuori regola (§5.2), per esempio un portiere che diventa difensore e lascia la squadra sotto i portieri minimi, o troppe uscite dalla Serie A; i problemi che c'erano già non si ripetono. Sono avvisi, non blocchi;
- il flusso è sempre: carico il file → riepilogo → conferma → operazione registrata, annullabile;
- **riepilogo prima della conferma** (*29/12/2026*), uguale per i tre tipi: tutti i giocatori della lega, anche quelli che non cambiano. In cima, in una sezione in evidenza, i **non trovati** nel foglio "Tutti": prima chi con l'aggiornamento esce dalla Serie A, poi chi ne era già fuori. Sotto, tutti i **trovati**, divisi per squadra, con i valori nuovi o, più spenti, quelli rimasti uguali;
- se più del 10% dei giocatori con contratto risulterebbe fuori dalla Serie A, l'anteprima avvisa di controllare il file (per esempio un foglio sbagliato).

Come funziona:
- il file si legge nel browser: l'admin sceglie l'xlsx, la pagina legge il foglio "Tutti" e manda al server solo le sue righe; il server le confronta con l'anagrafica e con i contratti aperti;
- si confrontano solo i giocatori già nell'anagrafica della lega; gli altri del listone si ignorano (i nuovi arrivano con l'import dell'asta);
- l'operazione ha una riga per ogni giocatore che cambia: per chi ha un contratto i valori prima e dopo, per tutti i cambi di Serie A e di anagrafica (in `dettagli`);
- l'anteprima si blocca se la data è futura, se un id compare due volte o se il listone non cambia niente;
- prima di registrare si salva un backup automatico; le righe si scrivono con poche istruzioni, così anche centinaia di giocatori stanno nei tempi della function.

### 5.5 Scambio definitivo (squadre A e B)

**Input:** giocatori ceduti da A e da B; conguaglio FM facoltativo (importo e squadra che paga); data; clausole e dettagli. Per ogni giocatore acquistato: quotazione q_i (di default quella nel DB, modificabile) e stato in Serie A (di default vero).

**Vincoli bloccanti:**
- due squadre diverse e almeno un giocatore;
- ogni giocatore ceduto ha un contratto aperto della squadra che lo cede e nessun prestito attivo. Unica eccezione è il **riscatto**: il giocatore è in prestito proprio alla squadra che lo acquista, e il prestito si chiude con motivo "riscatto";
- se cede giocatori una sola squadra, l'altra paga un conguaglio strettamente maggiore della somma dei valori di svincolo dei giocatori che riceve;
- gli FM di chi paga il conguaglio non possono andare sotto zero.

**Calcolo**, per la squadra X che riceve i giocatori g_1…g_n:
- T_X = somma dei valori di svincolo dei giocatori ceduti da X + conguaglio pagato da X;
- prezzo_i = arrotonda(T_X × q_i / Σq), all'intero più vicino con ,5 per eccesso, minimo 1.

**Nuovo contratto:** prezzo come sopra, valore di svincolo uguale al prezzo, fascia(prezzo), quotazione q_i, dq 0, non convocato, data dell'operazione, scadenza(data), prolungabile. Nel riscatto il giocatore resta nella lista della stessa squadra, quindi mantiene lo stato di convocato.

**Verifica sui dati reali (scambio del 17/09/2026):**
- Bayern Muten cede Kessié (16) e Mina (3), quindi T = 19. Riceve Laurienté (q 16) e Vitinha O. (q 8): 19 × 16/24 = 12,67 → 13 e 19 × 8/24 = 6,33 → 6.
- U.S. Cremonegre cede Laurienté (56) e Vitinha O. (2), quindi T = 58. Riceve Kessié (q 11) e Mina (q 7): 35,44 → 35 e 22,56 → 23.

### 5.6 Prolungamento

- Si può fare una sola volta per contratto e sposta la scadenza di 1 anno.
- **Costo:** arrotonda(prezzo × 35%) se la data d'acquisto è tra luglio e dicembre, altrimenti arrotonda(prezzo × 30%). Esempi: 35% di 56 = 19,6 → 20; 30% di 13 = 3,9 → 4.
- È bloccato se gli FM della squadra non bastano. Gli FM spesi non entrano nel valore di svincolo.
- Si può fare finché il contratto è "prolungabile". **Chiudere il mercato** (§5.11) chiude i prolungamenti: tutti i contratti aperti che lo erano ancora diventano non prolungabili, per sempre. Riaprire il mercato non li riapre, e nemmeno l'annullamento di un'operazione registrata prima della chiusura. I contratti acquistati dopo nascono prolungabili e si possono prolungare fino alla chiusura successiva.

### 5.7 Scambio di prestiti

- **Input:** giocatori prestati da A a B e/o da B ad A (anche a senso unico); FM facoltativi (importo e squadra che paga); data; data di fine per ogni giocatore; clausole e dettagli.
- **Vincoli:**
  - il giocatore ha un contratto aperto della squadra che lo presta e nessun prestito attivo;
  - la data di fine è successiva alla data dell'operazione e non supera la scadenza del contratto;
  - gli FM di chi paga non vanno sotto zero.
- **Effetti:** si apre un prestito dalla data dell'operazione alla data di fine; il giocatore diventa non convocato; valori e proprietà non cambiano.
- **Fine del prestito:** automatica dopo la data di fine, oppure anticipata dall'admin in qualsiasi momento. Al rientro il giocatore diventa non convocato.
  - Il client applica la fine del prestito subito, leggendo le date.
  - Nel database il prestito si chiude con motivo "scadenza" alla prima scrittura successiva: ogni transazione di scrittura chiude per prima cosa i prestiti scaduti e registra la relativa operazione `fine_prestito`.
  - Niente job giornaliero, che risveglierebbe il database ogni giorno anche quando non cambia niente.

### 5.8 Svincolo

- **Vincoli:** contratto aperto della squadra, nessun prestito attivo.
- **Effetti:** la squadra riceve FM pari al valore di svincolo; il contratto si chiude con motivo "svincolato"; il giocatore resta nello storico.

### 5.9 Asta (file 1 + file 2)

**Input:** file 1, file 2 esportato da Leghe (rose complete), data dell'asta, associazione tra il nome della squadra nel file e la fantasquadra (salvata in `nome_leghe`).

Per ogni riga (squadra X, id, valore) del file 2:
- valore minore di 1 → errore, su qualsiasi riga;
- giocatore con un contratto aperto di X → è già suo, la riga si ignora;
- giocatore con un contratto aperto di un'altra squadra → errore;
- altrimenti è un nuovo acquisto: deve essere presente nel foglio "Tutti", altrimenti errore.

Altri errori:
- un giocatore di proprietà di X nel DB, presente nel foglio "Tutti", manca dal blocco di X: l'import si blocca e il giocatore viene segnalato. Chi è fuori dalla Serie A può mancare;
- lo stesso id compare due volte;
- un nome squadra del file non è associato a una fantasquadra attiva, due nomi sono associati alla stessa fantasquadra, o manca il blocco di una fantasquadra;
- gli FM di una squadra andrebbero sotto zero.

**Nuovo contratto:** prezzo = valore, valore di svincolo = valore, fascia, quotazione = Qt.A M, dq 0, in Serie A, non convocato, data dell'asta, scadenza(data), prolungabile. Gli FM della squadra scendono del valore.

Basta un solo errore e l'import non parte; l'anteprima elenca tutti gli errori.

### 5.10 Convocazioni

- **Periodi di mercato:** cambi illimitati e non conteggiati.
- **Periodi di non mercato:** ogni passaggio di un giocatore a convocato conta come un cambio per la squadra; le uscite non contano. Il contatore riparte a ogni nuovo periodo di non mercato.
- **Massimo:** `max_cambi_non_mercato`, uguale per tutte le squadre. Oltre il massimo il cambio è bloccato.
- Si può convocare solo un giocatore convocabile, cioè in rosa.
- **A video:** "Cambi convocati x / max" nei periodi di non mercato, "Mercato aperto: cambi liberi" altrimenti.
- **Elenco dei cambi del periodo** (deciso il 17/12/2026): toccando il contatore dei cambi, nella pagina della fantasquadra del sito e nella casella «Cambi» delle Rose dell'admin, si apre un pannello con i cambi della squadra nel periodo in corso, di mercato o no. Sono divisi per salvataggio, dal più recente: giorno e ora, chi esce e chi entra con i ruoli Mantra, e quanti cambi ha contato quel salvataggio.
- **Cambi finiti** (deciso il 17/12/2026): a mercato chiuso, quando una squadra ha usato tutti i cambi, il contatore dei cambi, nel sito e nell'admin, diventa arancione con la scritta «cambi finiti». Il contatore conta i cambi usati sul massimo, uguale nel sito e nell'admin.

### 5.11 Stato del mercato

- L'admin apre o chiude il mercato: si chiude il periodo corrente e se ne apre uno nuovo.
- Chiudere il mercato chiude per sempre anche i prolungamenti (§5.6). Se c'è ancora almeno un contratto prolungabile serve la doppia conferma, con la parola CONFERMO; altrimenti basta la conferma semplice.
- Le operazioni si possono registrare anche a mercato chiuso, con un avviso.

### 5.12 Movimenti FM manuali

Importo positivo o negativo ed etichetta obbligatoria. Sono visibili nelle Operazioni pubbliche. Sono l'unica eccezione al divieto di FM sotto zero (pensata per le multe): compare un avviso, non un blocco.

### 5.13 Scadenze naturali

L'azione admin **Processa scadenze**, con anteprima, chiude i contratti con scadenza passata (svincolo a 0 FM) e i relativi prestiti.

### 5.14 Annullamento

**Annulla ultima operazione** vale solo per l'operazione più recente; si può ripetere per tornare indietro un passo alla volta.
- Ripristina i valori salvati in `righe_operazione`, riapre o chiude contratti e prestiti, cancella i movimenti FM.
- Non tocca i cambi di stato manuali fatti nel frattempo (convocato, Serie A): convocato e Serie A tornano come prima solo se nessuno li ha cambiati dopo l'operazione.
- L'operazione non si cancella: riceve `annullata_il` e sparisce dalle Operazioni pubbliche e dallo storico dei giocatori.
- Le fini automatiche dei prestiti (motivo "scadenza") non contano come ultima operazione: si annulla quella prima.
- Uno scambio di prestiti non si può più annullare quando uno dei suoi prestiti è già finito.
- Se il mercato è stato chiuso dopo l'operazione, i contratti che l'annullamento riapre restano non prolungabili (§5.6).
- Si possono annullare scambi definitivi, scambi di prestiti, svincoli, prolungamenti, fini anticipate dei prestiti, movimenti FM e aggiornamenti dal file 1. Annullando un aggiornamento tornano quotazione, dq, valore e anagrafica di prima; la Serie A torna come prima solo se nessuno l'ha cambiata a mano dopo.

### 5.15 Medie e scostamenti (scheda fantasquadra)

- **Valore rosa:** somma dei valori di svincolo dei contratti aperti della squadra, compresi quelli in prestito altrove o fuori Serie A.
- **Patrimonio:** FM + valore rosa.
- **Media di lega:** su tutte le squadre attive, compresa quella mostrata. Scostamento = (valore − media) / media × 100, mostrato con segno e colore.

### 5.16 Simulatori

- **Scambio:** stessa logica e stessi vincoli dello scambio definitivo (§5.5), con gli stessi messaggi di errore; il conguaglio può pagarlo A o B.
- **Valore giocatore:** si sceglie un giocatore e un'ipotetica nuova quotazione, e si ottengono il nuovo dq e il nuovo valore secondo §5.4. Se il giocatore è in prestito il valore non cambia, e lo si dice a video.

### 5.17 Export per Leghe

- **Formato:** lo stesso del file 2. Ogni squadra apre il suo blocco con la riga `$,$,$`, seguita da righe `nome squadra,id_fantacalcio,prezzo d'acquisto`.
- **Contenuto:** tutti i contratti aperti di ogni squadra. I giocatori in prestito restano nella rosa del proprietario, come in asta.
- **Nome squadra:** `nome_leghe`, se c'è, altrimenti `nome`.
- **Giocatori fuori Serie A:** esclusi, perché Leghe non li accetterebbe; l'admin li vede elencati a parte.

## 6. Formati dei file

- **File 1** (xlsx da Fantacalcio.it): si usa il foglio "Tutti", con il titolo nella riga 1 e le intestazioni nella riga 2. Colonne usate: Id, R, RM (ruoli separati da ";"), Nome, Squadra, Qt.A M. Il foglio "Ceduti" si ignora.
- **File 2** (csv da Leghe): la riga `$,$,$` separa i blocchi, poi seguono righe `nome squadra,id,valore`. Gli spazi finali nei nomi squadra vanno normalizzati.

## 7. API

**Pubbliche** (GET, senza login, servite dalla cache della CDN: §3.5):

| Endpoint | Contenuto |
|---|---|
| `/api/versione` | versione dei dati: l'app la confronta con quella della sua copia locale |
| `/api/dati` | versione, periodo corrente e stato del mercato, parametri, fasce, fantasquadre con FM e palmarès, contratti aperti con anagrafica e prestiti, cambi convocati del periodo (uno per giocatore entrato o uscito, con nome, ruoli, se conta e l'istante del salvataggio). Niente valori che dipendono dalla data di oggi: li calcola il client |
| `/api/operazioni` | operazioni non annullate di una stagione (`stagione`, per esempio `2026-27`; senza, la più recente che ha operazioni), dalla più recente, con l'elenco delle stagioni. Le operazioni con più di 20 righe arrivano senza righe, con il loro numero e gli id dei giocatori. I filtri per squadra, giocatore e tipo li applica il client. In cache con `Netlify-Vary: query=stagione` |
| `/api/operazioni/:id` | dettaglio di un'operazione, con tutte le righe |
| `/api/giocatori/:id/storico` | operazioni di un giocatore |
| `/api/regolamento` | markdown corrente (tag di cache `regolamento`) |

**Admin** (cookie di sessione e controllo dell'Origin). Ogni operazione ha un'anteprima (`?anteprima=1`) e una conferma. Le risposte admin non vanno mai in cache; ogni scrittura svuota la cache pubblica (§3.5). Ogni scrittura riuscita risponde con la nuova versione, `cacheSvuotata` e gli avvisi; gli errori con un messaggio e l'elenco di tutte le regole violate.

| Endpoint | Funzione |
|---|---|
| `/api/admin/sessione` | stato (GET), login (POST), logout (DELETE) |
| `/api/admin/dati` | gli stessi dati di `/api/dati`, letti sempre dal database, più i nomi delle squadre nei file di Leghe |
| `/api/admin/cache` | svuota a mano la cache della CDN (POST), se lo svuotamento automatico è fallito |
| `/api/admin/rose` | convocati e Serie A di più giocatori in un solo salvataggio (POST): prima la Serie A, poi le uscite, poi le entrate; se una regola non torna non si salva niente |
| `/api/admin/operazioni/{scambio-definitivo, scambio-prestiti, svincolo, movimento-fm}` | registrazione delle operazioni (POST) |
| `/api/admin/operazioni` | ultime 30 operazioni non annullate, dalla più recente, e quella annullabile con gli eventuali motivi di blocco (GET) |
| `/api/admin/prestiti/:id/termina` | fine anticipata di un prestito |
| `/api/admin/contratti/:id/prolunga` | prolungamento |
| `/api/admin/import/{asta, aggiornamento-totale, aggiornamento-quotazioni, aggiornamento-serie-a}` | import |
| `/api/admin/scadenze` | scadenze naturali |
| `/api/admin/mercato` | apri o chiudi il mercato (POST): chiude il periodo corrente e ne apre uno nuovo; la chiusura chiude anche i prolungamenti |
| `/api/admin/parametri`, `/api/admin/fasce` | PUT, con doppia conferma |
| `/api/admin/fantasquadre/:id` | nomi e palmarès (PUT) |
| `/api/admin/regolamento` | upload del .md (POST) |
| `/api/admin/backup`, `/api/admin/backup/salvati[/:id]`, `/api/admin/ripristino` | download di tutti i dati in JSON; copie automatiche; ripristino con doppia conferma |
| `/api/admin/export-leghe` | export per Leghe |
| `/api/admin/operazioni/ultima/annulla` | annullamento (POST con l'id dell'operazione vista: se nel frattempo l'ultima è cambiata, risponde 409) |

**Concorrenza:** ogni conferma porta con sé la versione dei dati vista nell'anteprima. Se nel frattempo è cambiata, la conferma viene rifiutata.

## 8. Interfaccia

### Client pubblico (mobile first, tema scuro attuale rinnovato)

- **Navigazione:** barra in basso con quattro voci: Fantasquadre, Giocatori, Operazioni, Simulatori. In alto: nome della lega, stagione, badge "Mercato aperto" o "Mercato chiuso", icona del Regolamento e pulsante Admin.
- **Marchio:** gli originali dell'utente sono in `public/icons` (`magic-league-pittogramma`, `-logotipo`, `-completo`). `npm run marchio` ne ricava le versioni per il tema scuro (segno chiaro, «Fantacalcio manageriale» nel blu dei dati) e le icone dell'app, del telefono e della scheda del browser. Pittogramma nelle barre in alto, logotipo nella barra laterale, marchio completo nell'accesso admin. Il nome mostrato dall'app è «Magic League», come nel logotipo.
- **Dati locali:** l'app si apre subito con i dati salvati, anche offline, e controlla da sola se ce ne sono di nuovi (§3.5). Nessun indicatore né pulsante di aggiornamento.
- **Fantasquadre:**
  - selettore a schede scorrevoli;
  - card con FM, valore rosa e patrimonio, ciascuno con lo scostamento dalla media;
  - contatori di rosa e convocati con gli avvisi, cambi convocati, palmarès;
  - rosa in card (nome, ruoli, valore, dq, scadenza, badge prestito / fuori Serie A / non convocato) e una sezione "In prestito altrove".
- **Giocatori:** ricerca, filtri (fantasquadra, ruolo, stato) e ordinamento. Card su mobile, tabella su desktop. Il dettaglio si apre in un pannello dal basso con tutti i dati e lo storico delle operazioni del giocatore.
- **Operazioni:** elenco cronologico di card, filtrabile per stagione, squadra, giocatore e tipo. Ogni card mostra squadre, giocatori con i valori prima → dopo, FM, clausole e dettagli.
- **Simulatori:** due schede, Scambio e Valore giocatore.
- **Regolamento:** indice, ricerca, tabelle in HTML. La tabella fasce si genera dai parametri tramite un segnaposto nel .md.

### Client admin (mobile first)

Stesso tema e stessa struttura del client pubblico (barra in basso sul telefono, barra laterale sugli schermi larghi) con quattro voci: Home, Rose, Operazioni, Impostazioni. I suoi file hanno il prefisso `admin-` e il service worker non li scarica in anticipo: l'area admin funziona solo online.

- **Home:** stato del mercato (apri/chiudi, con conferma; la chiusura chiude anche i prolungamenti, con doppia conferma se ce ne sono ancora), avvisi sulle rose, scorciatoie, "Aggiorna il sito".
- **Operazioni:** procedura guidata per ogni tipo, con l'anteprima dei calcoli e i messaggi di blocco; elenco con "Annulla ultima operazione".
- **Rose:** per ogni squadra, interruttori per convocato (con il contatore dei cambi) e Serie A, salvati in blocco con un solo "Salva". Toccando un giocatore compaiono "Prolunga il contratto", "Svincola" o "Termina il prestito", che aprono il modulo dell'operazione già compilato.
- **Import:** nella pagina Operazioni, accanto agli altri tipi, sempre con il flusso carica → anteprima → conferma. Con la M4 c'è l'aggiornamento dal listone (con una scorciatoia nella Home); l'asta e le scadenze arrivano con la M5.
- **Impostazioni:** parametri e fasce (con doppia conferma), fantasquadre e palmarès, regolamento, backup e ripristino, export per Leghe.

## 9. Sicurezza

- **Accesso admin:** password unica in una variabile d'ambiente (`ADMIN_PASSWORD`, almeno 16 caratteri) e segreto di firma (`ADMIN_SESSION_SECRET`, almeno 32); se mancano, l'area admin risponde 503. Sessione in un cookie `__Host-` firmato HMAC (HttpOnly, Secure, SameSite=Strict) di 8 ore, come nell'app attuale; cambiando la password le sessioni aperte scadono. Rate limit sul login: dopo 10 password sbagliate in 15 minuti lo stesso indirizzo è bloccato (per istanza della function).
- **Modifiche:** solo con una sessione valida e l'Origin corretto; tutti gli input sono validati con Zod.
- **Doppia conferma lato server** per parametri, fasce e ripristino: bisogna digitare una parola di conferma (`CONFERMO`, `RIPRISTINA` per il ripristino).
- **Backup automatico** prima di ogni ripristino e di ogni import massivo.
- **Credenziali separate** per deploy preview e produzione.
- **Cache pubblica:** nelle risposte in cache della CDN vanno solo dati pubblici; quelle admin hanno sempre `Cache-Control: no-store`. Non si usa la protezione con password di Netlify, che disattiverebbe la cache su tutto il sito.

## 10. Migrazione dei dati attuali

1. Leggo i dati live da `/api/players`: `data.json` più i convocati salvati su Netlify Blobs.
2. Abbino gli id_fantacalcio per nome con il listone (fogli "Tutti" e "Ceduti"). Vanno sistemati a mano solo Tornquist → Tornqvist e "Fini" (che nel listone ha uno spazio finale).
3. Prendo ruoli, ruolo classico e squadra di Serie A dal listone. Salvo in `nome_leghe` i nomi delle due squadre che su Leghe si chiamano diversamente (§13).
4. **Seed** = stato dopo l'asta del 07/09/2026:
   - 280 contratti con i prezzi d'asta, presi dal file post asta;
   - per i 6 giocatori scambiati si usa come quotazione quella usata negli scambi, l'unica nota;
   - FM come movimento "Saldo iniziale" per squadra.

   Poi si registrano con il motore delle operazioni i due scambi del 17/09 e del 29/09, senza conguaglio. Infine si applicano i convocati live.
5. Carico parametri, fasce, il periodo corrente (non mercato) e il regolamento, sostituendo l'immagine della tabella con il segnaposto della tabella fasce.
6. Controllo finale: per ogni squadra FM, valore rosa, patrimonio, rosa e convocati devono coincidere con l'app attuale.
7. Il passaggio in produzione ripete la migrazione sui dati più recenti. Lo store Blobs attuale resta come archivio.

Eseguita il 14/12/2026 sul ramo `dev` con `npm run db:migra-v1` (sorgente predefinita: i dati live). La verifica è passata: 8 fantasquadre, 280 giocatori, 240 convocati e i due scambi. Lo script lavora in un'unica transazione e annulla tutto se il controllo finale trova differenze. Su un database già popolato va lanciato con `--azzera`.

Eseguita il 17/12/2026 sul ramo `production`, con i dati live di quel giorno, per il passaggio in produzione. La verifica è passata con gli stessi numeri; FM, valore rosa, patrimonio, rosa e convocati di ogni squadra coincidono con la v1. La rete della sessione non lasciava passare i WebSocket. Per questo le migrazioni dello schema e `migraDatiV1` sono girate con il driver HTTP di Neon, senza la transazione unica, su un database vuoto che nessuno usava; la verifica finale si è fatta sul database stesso. Prima è stata fatta la stessa migrazione, con la verifica, su un Postgres in memoria.

## 11. Test

- Unit test del modulo di dominio con i casi di questo documento: valore di svincolo, scambio del 17/09, scadenze, prolungamenti, rosa, cambi.
- Test sui file reali in `dati fanta/`: lettura del listone e dei csv di Leghe, e ricostruzione dell'asta del 07/09/2026, che deve dare gli FM attuali di tutte le squadre.
- Test dello schema del database su un Postgres in memoria (PGlite): migrazioni e vincoli.
- Test d'integrazione delle API su un database locale (PGlite con i dati reali migrati): accesso, scritture, convocati, mercato, FM, impostazioni, backup e ripristino (`server/admin.test.ts`).
- Prova manuale dell'area admin con `npm run dev:prova`: stesse API su un Postgres in memoria con i dati reali e una password di prova, senza toccare Neon.
- Prova completa su deploy preview prima del passaggio in produzione, compresa la cache. L'intestazione `Cache-Status` deve dare:
  - un hit della CDN quando non cambia niente;
  - un miss subito dopo una modifica;
  - di nuovo un hit dalla richiesta seguente.

## 12. Piano di sviluppo

| Fase | Contenuto | Obiettivo |
|---|---|---|
| M0 | Setup del progetto, database, modulo di dominio con test | fatto il 14/12/2026, comprese le tabelle sul ramo `dev` di Neon |
| M1 | Migrazione dei dati, client pubblico in sola lettura (Fantasquadre, Giocatori, Regolamento), cache dei dati: copia locale, versione e cache della CDN | fatta il 15/12/2026. Cache della CDN provata sul deploy preview della PR #2: dalla seconda richiesta `/api/versione`, `/api/dati` e `/api/regolamento` arrivano dalla cache durevole senza invocare la function |
| M2 | Admin base: login, convocati e cambi, Serie A, mercato, parametri e fasce, FM manuali, backup, svuotamento della cache a ogni modifica | fatta il 15/12/2026, provata in locale con `npm run dev:prova`. Per provarla sul deploy preview servono le credenziali admin di quel contesto (§13) |
| M3 | Operazioni (scambi, prestiti, svincoli, prolungamenti), Operazioni pubbliche, simulatori, annullamento | fatta il 15/12/2026, provata in locale con `npm run dev:prova` |
| M4 | Aggiornamenti dal file 1 | fatti il 15/12/2026, con il controllo dei ruoli, provati in locale con `npm run dev:prova` sul listone reale |
| UX | Riprogettazione UX/UI | decisa dall'utente il 15/12/2026: viene prima del passaggio in produzione |
| Test | Test delle funzionalità sui casi indicati dall'utente | fatto il 17/12/2026: convocati e Serie A, operazioni di mercato, backup (`server/collaudo.test.ts`) |
| Produzione | Passaggio in produzione (§13) | fatto il 17/12/2026 |
| M5 | Import dell'asta, export per Leghe, scadenze | prima dell'asta invernale (febbraio) |

## 13. Punti aperti

1. **[FATTO il 15/12/2026] Credenziali admin del deploy preview:** `ADMIN_PASSWORD` e `ADMIN_SESSION_SECRET` sono impostate su Netlify per il solo contesto deploy-preview; quelle di produzione saranno diverse (§9).
2. **[FATTO il 17/12/2026] Nomi delle squadre su Leghe** (`nome_leghe`): indicati dall'utente. Su Leghe U.S. Cremonegre si chiama «curatta» e DeLorean FC «Delorian FC»; le altre squadre hanno lo stesso nome. La migrazione li salva in `nome_leghe`, e si cambiano nelle Impostazioni, alla voce Fantasquadre.
3. **[FATTO il 17/12/2026] Passaggio in produzione (§12):** tabelle e dati live più recenti sul ramo `production` di Neon (§10); variabili del contesto di produzione su Netlify (`DATABASE_URL` del ramo `production`, `ADMIN_SESSION_SECRET` nuovo, `ADMIN_PASSWORD` scelta dall'utente), diverse da quelle del deploy preview; poi il merge della PR #2 in `main`. L'app v1 resta in `legacy/` e i suoi dati restano come archivio su Netlify Blobs.

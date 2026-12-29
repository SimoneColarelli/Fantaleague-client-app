# Riprogettazione UX/UI: analisi e proposte

Analisi del 16/12/2026 per la fase «UX» del piano (§12 di `progettazione-v2.md`). Parte da tre cose:

- le indicazioni dell'utente in `restyling ux-ui.txt`;
- gli screen di riferimento delle app di Fantacalcio.it (`screen home`, `screen lista giocatori`) e di Leghe Fantacalcio (`screen leghefantacalcio 1–5`);
- un giro di tutte le pagine attuali, sito pubblico e area admin, sul telefono (375 px), con `npm run dev:prova`.

L'app resta pensata prima per il telefono. Il desktop usa gli stessi componenti, più larghi (§5).

Niente di questo documento è ancora nel codice: si parte dopo l'ok dell'utente, un passo alla volta (§7).

## 1. Cosa prendiamo dai riferimenti

| Elemento | Dove si vede | Come lo usiamo |
|---|---|---|
| Selettore a tutta larghezza, scuro e arrotondato, con la freccia | Leghe 1 («Campionato 26/27») | Scelta della fantasquadra, al posto delle schede; filtri delle pagine |
| Barra dei numeri: riquadro scuro, colonne divise da righe verticali, numero grande e etichetta sotto | Leghe 1 (Posizione, Punti, Partite, Pt. Totali) | FM, valore rosa e patrimonio; i numeri della rosa nell'admin |
| Righe dei giocatori: nome in grassetto, squadra in grigio, ruoli in cerchietti colorati; a destra colonne di numeri con l'ultima in blu e in evidenza | Fantacalcio.it, lista giocatori | Tutte le liste di giocatori, senza la foto |
| Intestazione delle colonne in piccolo e in grigio, con la freccia sulla colonna ordinata | Fantacalcio.it, lista giocatori | Liste dei giocatori, ordinabili toccando la colonna |
| Controllo a segmenti: pillola con la voce attiva piena in blu | Fantacalcio.it, lista giocatori | Scelte a 2–3 voci: stato dei giocatori, Scambio/Valore nei simulatori |
| Elenco di impostazioni a gruppi: riquadri molto arrotondati, icona colorata in un quadrato, etichetta e valore a destra | Leghe 5 (Opzioni di lega) | Impostazioni e scorciatoie dell'area admin |
| Pagina di dettaglio con freccia indietro, voci in riquadri, interruttori e «Salva» a pillola in fondo | Leghe 2 (Calcolo) | Ogni sezione delle Impostazioni |
| Riga squadra con FM a destra (rosso se 0) e pulsanti − / + | Leghe 3–4 (Gestione crediti) | Movimento FM nell'admin |
| Navigazione in basso con icona ed etichetta, la voce attiva in blu | Tutti | Navigazione del sito e dell'admin |

## 2. Base grafica comune

Va fatta per prima, perché tutte le pagine la usano.

- **Colori.** Restano il fondo blu notte e il blu dei dati. Come in Leghe, i riquadri e le barre diventano *più scuri* del fondo, quasi neri, invece che più chiari come oggi. Il blu acceso di Fantacalcio.it segna la voce attiva, il segmento scelto e il numero più importante di ogni riga.
- **Pulsanti principali** a pillola, pieni in azzurro chiaro con il testo blu notte, come «Modifica crediti a tutti» in Leghe. I pulsanti secondari sono pillole scure.
- **Riquadri** con angoli molto arrotondati (circa 24 px), senza bordi.
- **Titoli** più grandi e in grassetto: il titolo della pagina passa da 22 a circa 28 px.
- **Navigazione in basso:** icona con etichetta, la voce attiva in blu invece che in bianco.
- **Ruoli Mantra in cerchietti colorati**, con i colori di Fantacalcio.it:
  - Por in giallo;
  - Dc, Dd, Ds e B in verde;
  - E, M e C in blu;
  - T e W in viola;
  - A e Pc in rosso.

  Un giocatore ha da 1 a 3 ruoli: oggi 141 ne hanno uno, 129 due e 10 tre. Il ruolo classico (P, D, C, A) sparisce dalle pagine pubbliche e dalle liste dell'admin.
- **Scheda dal basso** (quella che oggi si apre sul giocatore), usata anche per il selettore della fantasquadra.

## 3. Sito pubblico

### 3.1 Fantasquadre (la home)

Dall'alto in basso, sul telefono:

```
┌─────────────────────────────────────┐
│ ⚽ Magic League              📖  🔒  │  barra in alto (com'è oggi)
│ ┌─────────────────────────────────┐ │
│ │ Zarro Team                    ⌄ │ │  selettore della fantasquadra
│ └─────────────────────────────────┘ │
│ Zarro Team ✓ Rosa in reg. 2/2 cambi │  nome, esito, cambi
│                         disponibili │
│ ┌──────────┬───────────┬──────────┐ │
│ │   6 fm   │  994 fm   │ 1000 fm  │ │  barra dei valori
│ │ Crediti  │ Valore r. │ Patrim.  │ │
│ └──────────┴───────────┴──────────┘ │
│ Rosa e convocati              35/35 │
│ ▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▮▯▯▯▯▯ │  una sola fila, senza ruoli
│ ■ 30 convocati  ■ 5 non conv.  □ 0  │
│                                     │
│ Convocati 30                        │  poi «Non convocati»
│ Giocatore          Quot.  Dq Valore │  intestazione delle colonne
│ Thuram               31   +3   210  │
│ Inter                               │
│ (T)(A)                              │
│ ─────────────────────────────────── │
└─────────────────────────────────────┘
```

**Indicazioni dell'utente, come le realizzo:**

- **Selettore al posto delle schede.** Il riquadro a tutta larghezza mostra la squadra scelta. Toccandolo si apre dal basso l'elenco delle 6 fantasquadre. L'app continua a riaprirsi sull'ultima squadra guardata.
- **Sotto il nome non c'è più la frase sulla rosa.** L'esito diventa un'etichetta accanto al nome:
  - ✓ verde «Rosa in regola»;
  - ⚠ gialla «Rosa in eccesso» se i giocatori in rosa superano il massimo, oggi 35. Il limite si prende dai parametri, così segue un eventuale cambio.
- **Cambi dei convocati a destra, sulla riga del nome,** ben visibili: i cambi usati sul massimo, «0/2», «1/2» o «2/2», con «cambi usati» a destra del numero (sul telefono su due righe corte), come nella casella «Cambi» dell'admin (*17/12/2026*; prima contava i cambi rimasti). Durante il mercato mostra «∞ cambi liberi». Sul telefono, con i nomi più lunghi, l'etichetta dell'esito va sotto il nome. Toccando la pillola (ha una freccia) si apre dal basso l'elenco dei cambi del periodo (*17/12/2026*): un riquadro per salvataggio con giorno e ora, «Esce» in rosso e «Entra» in verde accanto al nome, i ruoli Mantra a destra e in alto quanti cambi ha contato. A mercato chiuso, con i cambi finiti, la pillola diventa ambra con il triangolo e «cambi finiti», senza altri avvisi; nel pannello diventa ambra il conteggio in alto (*17/12/2026*).
- **Crediti, valore rosa e patrimonio** vanno nella barra come in Leghe 1, con l'unità «fm» accanto a ogni numero. (Modifica del 16/12/2026: «FM» è diventato «Crediti».)
- **Rosa e convocati.** Resta la grafica a caselle, in una sola fila senza la divisione per ruolo:
  - prima i convocati in blu, poi i non convocati in grigio, poi i posti liberi tratteggiati;
  - restano il conteggio «35/35» e la legenda;
  - spariscono cambi dei convocati, portieri, limiti della rosa e limiti dei convocati.
- **Lista divisa in «Convocati» e «Non convocati»** (modifica del 16/12/2026), non più per ruolo:
  - ci sono i giocatori di proprietà, cioè con un contratto con la squadra, e quelli presi in prestito da altre squadre;
  - fra i non convocati ci sono anche quelli fuori dalla Serie A e quelli prestati ad altre squadre;
  - i conteggi dei due titoli tornano con quelli della rosa a caselle;
  - un solo ordinamento vale per entrambe le liste.
- **Righe come nella lista di Fantacalcio.it, senza foto.** A sinistra il nome, sotto la squadra di Serie A, sotto i ruoli Mantra. A destra tre colonne:
  - quotazione (modifica del 16/12/2026: prima c'era la scadenza, che resta nella scheda del giocatore);
  - dq;
  - valore di svincolo, in blu e in grassetto, centrato nella colonna.

**Le mie proposte per quello che le indicazioni non dicono:**

- **Etichette solo per i prestiti,** accanto al nome (modifica del 16/12/2026): «In prestito a Bayern Muten» per chi è prestato, «In prestito da Zarro Team» per chi è preso in prestito. Se accanto al nome non c'è posto, l'etichetta va a capo sotto il nome. Chi è fuori dalla Serie A non ha etichetta: lo dice la riga della squadra («Milan · Fuori Serie A»).
- **Ordine della lista:**
  - di base, per ruolo Mantra (Por, Dc, Dd, Ds, B, E, M, C, T, W, A, Pc, guardando il primo ruolo), poi per valore;
  - toccando Quot., Dq o Valore si ordina per quella colonna, con la freccia come nel riferimento.
- **Toccare una riga** apre la scheda del giocatore, come oggi.

Le altre domande sono nel §6: i giocatori presi in prestito, gli altri avvisi sulla rosa, la media della lega e il palmarès.

### 3.2 Giocatori

- Le righe sono le stesse della home. Sotto il nome c'è anche la fantasquadra: «Roma · Zarro Team».
- **Filtri:**
  - Tutti/Convocati/Non convocati/In prestito diventa un controllo a segmenti;
  - fantasquadra e ruolo diventano selettori a pillola;
  - il filtro del ruolo usa i ruoli Mantra al posto di P/D/C/A.
- L'ordinamento si sceglie toccando la colonna; il menu «Valore più alto» sparisce.
- La ricerca resta in alto, a pillola.

*Fatta il 16/12/2026, con questi dettagli:*

- niente conteggio dei giocatori sotto il titolo;
- i segmenti sono Tutti / In scadenza / In prestito (modifica del 16/12/2026: convocati e non convocati non servivano). «In scadenza» mostra i contratti che scadono alla fine della stagione in corso: nella 2026-27, quelli del 30/06/2027;
- la fantasquadra, sotto il nome, è più in evidenza della squadra di Serie A;
- il filtro del ruolo trova un giocatore se ha quel ruolo fra i suoi (Dc trova anche chi è Dd/Dc); l'elenco dei ruoli mostra i cerchietti colorati e i nomi completi;
- di base la lista è ordinata per valore; su desktop si ordina anche per prezzo d'acquisto;
- l'intestazione delle colonne resta in vista mentre si scorre, anche nella home.

### 3.3 Scheda del giocatore

- In alto: nome, squadra di Serie A e ruoli Mantra in cerchietti.
- Sotto, una barra come quella della home con valore di svincolo, quotazione e dq.
- Poi i dettagli del contratto in un riquadro a voci (fantasquadra, acquisto, fascia, scadenza, prolungamento) e lo storico, come oggi.

*Fatta il 16/12/2026.* Fra le voci c'è anche la convocazione; un giocatore prestato ha l'etichetta «In prestito a …» accanto ai ruoli.

### 3.4 Operazioni

- I filtri diventano selettori a pillola: stagione, squadra e tipo.
- Le card restano divise per mese. Il ruolo classico accanto al nome diventa i cerchietti Mantra, e «valore → prezzo» si allinea alle colonne come nelle liste.

*Fatta il 16/12/2026, con le richieste dell'utente:*

- Niente sottotitolo sotto il titolo.
- La stagione è un selettore grande in alto, come «Campionato» in Leghe. Sotto ci sono la ricerca e i selettori piccoli per squadra e tipo.
- Card: in alto il tipo di operazione in grande a sinistra e la data a destra. Sotto, una colonna per fantasquadra, a sinistra e a destra, divise da una linea. La colonna di destra è allineata a destra, a specchio: il valore sta a sinistra del nome. Ogni colonna ha:
  - il nome della squadra e cosa fa («riceve», «riceve in prestito», «svincola», «prolunga»…);
  - i giocatori in colonna, con il nuovo valore subito accanto al nome e, sotto, i ruoli Mantra e la quotazione («Q. 14»). Valori e quotazioni sono allineati tra loro, a fianco del nome più lungo della colonna; i nomi troppo lunghi si accorciano con i puntini. Negli aggiornamenti la quotazione resta nel valore o nella nota;
  - sotto i giocatori, gli FM della squadra: pagati con il meno in rosso, ricevuti con il più in verde.
- Con una sola squadra (svincolo, prolungamento) la colonna resta a metà larghezza, così il valore sta accanto al nome. Movimenti FM e aggiornamenti vanno a tutta larghezza.
- Le clausole stanno in un riquadro in fondo alla card.
- I ruoli Mantra arrivano ora dal server insieme alle righe delle operazioni.

### 3.5 Simulatori

- Scambio/Valore giocatore diventa il controllo a segmenti blu.
- I campi diventano selettori a pillola.
- Il risultato della simulazione va in una barra come quella della home: FM prima e dopo, valore prima e dopo.

*Fatta il 16/12/2026, con le richieste dell'utente:*

- Niente sottotitolo. «Non si registra niente» è scritto nel suggerimento sotto il simulatore.
- Sui desktop larghi la pagina resta in una colonna di 768 px.
- Scambio, con un layout come quello delle card degli scambi in Operazioni:
  - due colonne, una per squadra, senza le scritte «Squadra A» e «Squadra B»: si distinguono perché una sta a sinistra e una a destra. Quella di destra è a specchio;
  - in cima a ogni colonna il nome della squadra, con una freccia per cambiarla; si può scegliere solo una squadra diversa dall'altra;
  - sotto, i giocatori che la squadra cede, con valore, ruoli Mantra e quotazione modificabile;
  - un cerchio con il + e la scritta «Aggiungi giocatore», sempre visibile. Apre un elenco dove se ne scelgono più insieme (con la spunta) e si chiude con «Fatto». Ogni riga ha nome e ruoli a sinistra, valore e quotazione a destra; la stessa riga si usa nella scelta del giocatore di Valore giocatore;
  - un altro + con la scritta «Aggiungi conguaglio»: toccandolo, la pillola del + si allarga (animazione) e fa posto al campo dei crediti; il + ruota e diventa la × che la richiude e azzera i crediti. Il conguaglio si può aggiungere da tutte e due le parti, ma quando una ha crediti diversi da 0 quello dell'altra si disattiva;
  - il risultato è la stessa card delle Operazioni, con titolo «Risultato», senza altro: niente saldo dei crediti dopo lo scambio e niente nota sulle regole usate.
- Negli scambi la card delle Operazioni mostra sempre le due squadre; se una non riceve niente, lo dice.
- Valore giocatore, più snella: due pillole (fantasquadra e giocatore) e una sola barra di numeri. Nella barra si scrive la nuova quotazione e si vedono dq e valore prima → dopo, con la differenza colorata.

### 3.6 Regolamento

- Funziona già bene: ricerca e indice diventano pillole come nelle altre pagine.
- Il testo resta com'è.

*Fatta il 16/12/2026:*

- la ricerca è la stessa pillola delle altre pagine; accanto, sul telefono, c'è la pillola «Indice»;
- «Indice» apre l'elenco delle sezioni in un pannello dal basso, come i selettori. Toccando una voce il pannello si chiude e la pagina va alla sezione;
- sui desktop l'indice resta di lato e fermo mentre il testo scorre, come prima;
- sotto la ricerca c'è il numero delle sezioni (o in quante compare la parola cercata). Quando non ne trova nessuna lo dice in un riquadro scuro, senza bordo tratteggiato;
- riquadri della tabella delle fasce e dei blocchi centrati con gli angoli più tondi, come le card;
- tutti i pannelli dal basso (selettori, scelta dei giocatori nei simulatori, indice) hanno ora la stessa testata, che resta in vista mentre l'elenco scorre.

## 4. Area admin

- **Accesso:** com'è oggi, con il marchio completo e il pulsante a pillola.
- **Colori:** ogni azione ha una sua tinta e una sua icona, uguali dappertutto (home, scelta del tipo di operazione, card delle operazioni registrate), per distinguerle a colpo d'occhio: Convocati fucsia, Scambio blu, Prestiti ciano, Svincolo rosso, Prolungamento viola, Fine prestito verde acqua, Movimento FM verde, Aggiornamenti arancio, Asta oro. Anche le voci delle Impostazioni hanno la loro: Parametri azzurro, Fasce lilla, Fantasquadre rosa, Regolamento verde smeraldo, Backup ambra.
- **Navigazione:** Home, Rose, Mercato (icona del negozio, al posto di Operazioni) e Impostazioni. I vecchi indirizzi /admin/operazioni portano al Mercato.
- **Stato del mercato sempre in vista** (*17/12/2026*): in Rose, Mercato e Impostazioni, sulla riga del titolo a destra, c'è l'etichetta «Mercato aperto» (verde, con il pallino) o «Mercato chiuso» (grigia). Nella Home c'è già l'interruttore del mercato; le pagine interne delle Impostazioni non ce l'hanno.
- **Home** (*fatta il 16/12/2026*):
  - titolo «Stagione 2026-27»; sulla stessa riga, a destra, l'interruttore del mercato con accanto «Chiuso» (testo spento) o «Aperto» (verde acceso). Aprire o chiudere passa da un pannello di conferma, con la parola CONFERMO se si chiudono dei prolungamenti;
  - sotto il titolo «Mercato chiuso dal …» o «Mercato aperto dal …»;
  - le rose in un'etichetta: verde «Rose in regola», arancione «N rose fuori regola» (toccandola si apre l'elenco delle squadre con gli avvisi, ognuna porta alla sua rosa), grigia a mercato aperto perché gli avvisi sono sospesi;
  - azioni rapide a gruppi, con l'icona colorata: «Rose» con Convocati e Serie A; «Mercato» con Operazioni, Aggiornamenti e Asta, che portano alle schede del Mercato;
  - tolte la card del sito pubblico e le scorciatoie per Backup e Regolamento (restano nelle Impostazioni).
- **Rose** (*fatta il 16/12/2026*):
  - titolo senza sottotitolo; la squadra si sceglie con la stessa pillola grande della home pubblica (nell'elenco, sotto il nome, «modifiche da salvare» per le squadre toccate);
  - una sola barra con In rosa, Convocati e Cambi (con i limiti sotto; rosso se fuori dai limiti, «Liberi» a mercato aperto). Il numero dei portieri non c'è più: se mancano, lo dice l'avviso arancione sotto la barra. La casella «Cambi» ha una freccia e apre lo stesso elenco dei cambi del periodo del sito (*17/12/2026*). Con i cambi finiti, anche contando le modifiche ancora da salvare, il numero diventa arancione con «cambi finiti» sotto, senza altri avvisi. Oltre il limite il numero resta rosso con «troppi: non si salva»;
  - un solo elenco in ordine di ruolo Mantra, senza i gruppi per ruolo: nome, squadra di Serie A e sotto i ruoli; gli interruttori Serie A e Conv. in azzurro chiaro come in Leghe 2.
- **Mercato** (*fatto il 16/12/2026*): segmenti Operazioni, Aggiornamenti e Asta; quello scelto si accende della tinta della sua azione.
  - **Operazioni:** la scelta del tipo è una griglia di riquadri con l'icona colorata (3 colonne sul telefono, 6 sui desktop) al posto delle pillole che scorrono di lato. Sotto, le ultime operazioni con l'icona del tipo e «Annulla» sulla più recente;
  - ogni riquadro apre una **modale** (*17/12/2026*) con l'aspetto della card delle Operazioni: sale dal basso sul telefono, sta al centro sui desktop. In alto l'icona, il tipo e la data a destra; sotto le colonne delle squadre come nella card, la destra a specchio: il nome si sceglie come un titolo, sotto «cede», «presta», «svincola»…, poi i giocatori con valore, ruoli e quotazione. I giocatori si aggiungono con il + del simulatore (più insieme; uno solo per prolungamento e fine prestito), i crediti con il + del conguaglio; gli FM pagati o incassati in rosso o verde, le clausole nel riquadro in fondo. «Controlla» mostra al posto del modulo l'anteprima, cioè la card come comparirà nello storico; «Registra» chiude la modale e l'esito compare nella pagina. Il clic sullo sfondo non la chiude, per non perdere il modulo;
  - il movimento FM prende la riga di Leghe 3–4: la squadra con i suoi FM a destra, sotto l'importo con − e +; il segno dice se è un addebito o un accredito;
  - i link della pagina Rose (svincola, prolunga, termina il prestito) aprono la modale già compilata;
  - **Aggiornamenti:** la spiegazione dell'aggiornamento dal listone con tre riquadri, come le Operazioni: Totale, Quotazioni e In listone (la Serie A), nella tinta arancione degli aggiornamenti e ognuno con la sua icona, che torna anche nelle card degli ultimi aggiornamenti. Ogni riquadro apre la modale (*17/12/2026*): la spiegazione del tipo, il riquadro grande per scegliere il listone (sui desktop ci si può trascinare il file) e, scelto il file, la sua riga con i giocatori letti e la × per cambiarlo. Il riepilogo prima della conferma (*29/12/2026*) ha in cima gli avvisi, poi il riquadro rosso «Non trovati nel listone» e sotto «Trovati nel listone» con tutti i giocatori, anche quelli che non cambiano (valore grigio). Sotto i riquadri, gli ultimi aggiornamenti;
  - **Asta:** la spiegazione dell'import e l'avviso che arriva con la M5, prima dell'asta invernale.
- **Impostazioni** (*fatte il 17/12/2026*):
  - un elenco come «Opzioni di lega», in tre gruppi: Parametri e Fasce, Fantasquadre e Regolamento, Backup e ripristino. Ogni voce ha la sua icona colorata e a destra il riassunto in azzurro: «Rosa 23–35», «6 fasce», «8 in lega», la data del regolamento in uso;
  - ognuna apre la sua pagina (/admin/impostazioni/parametri, …) con la freccia indietro e «Salva» a pillola in fondo, come Leghe 2: resta in vista sopra la barra di navigazione, spenta finché non c'è niente da salvare; accanto compare «Annulla» per tornare ai valori salvati. I vecchi indirizzi come /admin/impostazioni#backup portano alla pagina della voce;
  - **Parametri:** due gruppi, Rosa e Convocati; ogni parametro è una riga con − e + a destra e sotto, se cambiato, il valore salvato. «Salva» apre il pannello di conferma con le modifiche e la parola CONFERMO;
  - **Fasce:** un riquadro per fascia con l'intervallo di valore in azzurro e i tre campi (valore fino a, dq positivo, dq negativo); sotto «Aggiungi una fascia» e «Togli l'ultima». Anche qui si conferma con CONFERMO;
  - **Fantasquadre:** l'elenco delle squadre in lega (e di quelle uscite, se ce ne sono) con il palmarès sotto il nome; ognuna apre la sua pagina con i due nomi e il palmarès con − e +;
  - **Regolamento:** la riga che apre il regolamento con la data della versione in uso, poi il riquadro grande per scegliere il file .md (lo stesso del listone) e «Pubblica» in fondo;
  - **Backup e ripristino:** «Scarica il backup», le copie automatiche da scaricare (salvate prima di ogni aggiornamento dal listone e di ogni ripristino) e il ripristino: scelto il file, «Ripristina» in rosso apre il pannello con la parola RIPRISTINA.

## 5. Desktop

- Resta la barra laterale con il logotipo.
- Le pagine usano gli stessi componenti, centrati e più larghi.
- Le liste dei giocatori diventano tabelle con le stesse colonne, più quotazione e acquisto, che sul telefono non ci stanno.
- Nella home, barra dei valori e rosa stanno affiancate.

## 6. Punti da decidere

Per ognuno c'è una proposta. L'utente le ha accettate tutte il 16/12/2026.

1. **Giocatori presi in prestito da altre squadre.** Sono nella rosa e nei convocati, ma non sono di proprietà, quindi non entrano nella lista.
   *Proposta:* una sezione corta «In prestito da altre squadre» sotto la lista, con le stesse righe e la squadra proprietaria.
   *Superata il 16/12/2026:* con la lista divisa in convocati e non convocati, stanno nella loro parte con l'etichetta «In prestito da …».
2. **Altri problemi della rosa** oltre all'eccesso: rosa sotto il minimo, convocati fuori dai limiti, pochi portieri.
   *Proposta:* stessa etichetta gialla con un testo corto per il primo problema («Rosa incompleta», «Convocati da sistemare», «Pochi portieri»). Toccandola si legge l'avviso completo.
3. **Etichetta durante il mercato.** Le regole della rosa valgono solo a mercato chiuso.
   *Proposta:* nessuna etichetta a mercato aperto; i cambi mostrano «∞».
4. **Confronto con la media di lega** (oggi «−75,5% sulla media di 24,5»).
   *Proposta:* tenerlo nella barra, piccolo e colorato sotto l'etichetta, senza la media.
5. **Prestiti e palmarès.** Il riquadro di oggi sparisce: i prestiti si vedono già nella lista.
   *Proposta:* il palmarès diventa una riga in fondo alla pagina («0 campionati · 0 coppe · 0 supercoppe»).
6. **Movimento FM nell'admin.** In Leghe si cambiano i crediti di tutte le squadre insieme; oggi il nostro movimento riguarda una squadra alla volta.
   *Proposta:* prendere solo l'aspetto della riga, senza cambiare cosa fa l'operazione.

## 7. Ordine di lavoro

Un passo alla volta. Ogni passo si prova sul server di prova, su telefono e desktop, e si fa vedere all'utente prima del commit.

1. Base grafica comune (§2). *Fatta il 16/12/2026.*
2. Fantasquadre (§3.1). *Fatta il 16/12/2026.*
3. Giocatori e scheda del giocatore (§3.2–3.3). *Fatta il 16/12/2026.*
4. Operazioni, Simulatori e Regolamento (§3.4–3.6). *Fatto il 16/12/2026.*
5. Area admin (§4). *Home, Mercato e Rose fatti il 16/12/2026, Impostazioni il 17/12/2026.*

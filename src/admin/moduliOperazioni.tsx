// Moduli guidati delle operazioni (§8 "Operazioni"): scambio definitivo,
// scambio di prestiti, svincolo, prolungamento e fine anticipata di un
// prestito. Le regole le controlla il server; qui il modulo propone solo
// le scelte sensate.

import { useState } from 'react';
import { formattaData, stagioneDi } from '../domain/date';
import { costoProlungamento } from '../domain/prolungamento';
import type {
  GiocatoreDaPrestareRichiesta,
  GiocatoreDaScambiareRichiesta,
  RichiestaFinePrestito,
  RichiestaProlungamento,
  RichiestaScambioDefinitivo,
  RichiestaScambioPrestiti,
  RichiestaSvincolo,
} from '../shared/admin';
import type { VistaGiocatore, VistaLega } from '../shared/lega';
import { numero } from '../ui/formato';
import { IconaGiu } from '../ui/Icone';
import { Campo, CLASSE_CAMPO, CLASSE_CAMPO_RIALZATO, Interruttore } from './componenti';
import {
  AggiungiGiocatore,
  CampoClausole,
  CampoData,
  CampoNumeroRialzato,
  CampoPagamento,
  Flusso,
  GiocatoreScelto,
  NESSUN_PAGAMENTO,
  pagamentoRichiesta,
  SceltaSquadra,
  type ValorePagamento,
} from './flusso';

const trovaContratto = (lega: VistaLega, id: number) => lega.giocatori.find((g) => g.contratto.id === id);

/**
 * Solo i giocatori ancora sotto contratto. Dopo una registrazione i dati
 * della lega si aggiornano subito: un contratto appena chiuso sparisce
 * dalla scelta invece di rompere il modulo.
 */
const esistenti = <T extends { contrattoId: number }>(lega: VistaLega, lista: T[]) =>
  lista.filter((x) => trovaContratto(lega, x.contrattoId));
const meseAnno = (d: string) => d.slice(5, 7) + '/' + d.slice(0, 4);
const clausole = (testo: string) => testo.trim() || null;

/** Le prime due squadre, come coppia di partenza. */
function coppiaIniziale(lega: VistaLega): [number, number] {
  return [lega.squadre[0]?.squadra.id ?? 0, lega.squadre[1]?.squadra.id ?? 0];
}

// ——— Scambio definitivo (§5.5) ———

interface Ceduto {
  contrattoId: number;
  /** Vuota: quella del contratto. */
  quotazione: string;
  inSerieA: boolean;
}

export function ModuloScambio({ lega }: { lega: VistaLega }) {
  const [[a, b], setSquadre] = useState(() => coppiaIniziale(lega));
  const [sceltiA, setDaA] = useState<Ceduto[]>([]);
  const [sceltiB, setDaB] = useState<Ceduto[]>([]);
  const daA = esistenti(lega, sceltiA);
  const daB = esistenti(lega, sceltiB);
  const [conguaglio, setConguaglio] = useState<ValorePagamento>(NESSUN_PAGAMENTO);
  const [data, setData] = useState(lega.oggi);
  const [testo, setTesto] = useState('');

  const cambiaSquadre = (nuove: [number, number]) => {
    setSquadre(nuove);
    setDaA([]);
    setDaB([]);
    setConguaglio(NESSUN_PAGAMENTO);
  };

  const scelti = new Set([...daA, ...daB].map((c) => c.contrattoId));
  // Un giocatore in prestito si cede solo alla squadra che lo ha (riscatto).
  const cedibili = (cedente: number, acquirente: number) =>
    lega.giocatori.filter(
      (g) =>
        g.contratto.fantasquadraId === cedente &&
        (!g.inPrestito || g.listaId === acquirente) &&
        !scelti.has(g.contratto.id),
    );

  const pagamento = pagamentoRichiesta(conguaglio);
  const verso = (c: Ceduto): GiocatoreDaScambiareRichiesta => ({
    contrattoId: c.contrattoId,
    ...(c.quotazione !== '' ? { quotazione: Number(c.quotazione) } : {}),
    inSerieA: c.inSerieA,
  });
  const richiesta: RichiestaScambioDefinitivo | null =
    a && b && a !== b && daA.length + daB.length > 0 && pagamento !== undefined && data
      ? {
          versione: lega.versione,
          squadraAId: a,
          squadraBId: b,
          cedutiDaA: daA.map(verso),
          cedutiDaB: daB.map(verso),
          conguaglio: pagamento,
          data,
          clausoleDettagli: clausole(testo),
        }
      : null;

  const lato = (cedente: number, acquirente: number, ceduti: Ceduto[], imposta: (c: Ceduto[]) => void) => (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm text-secondario">
        {lega.nomi.get(cedente)} cede a {lega.nomi.get(acquirente)}
      </legend>
      {ceduti.length > 0 && (
        <ul className="space-y-2">
          {ceduti.map((c, i) => {
            const g = trovaContratto(lega, c.contrattoId)!;
            const aggiorna = (modifica: Partial<Ceduto>) =>
              imposta(ceduti.map((x, j) => (j === i ? { ...x, ...modifica } : x)));
            return (
              <GiocatoreScelto
                key={c.contrattoId}
                g={g}
                dettaglio={`valore ${numero(g.contratto.valoreSvincolo)}${g.inPrestito ? ' · riscatto dal prestito' : ''}`}
                onTogli={() => imposta(ceduti.filter((_, j) => j !== i))}
              >
                <CampoNumeroRialzato
                  etichetta="Quotazione"
                  valore={c.quotazione}
                  segnaposto={String(g.contratto.quotazione)}
                  onCambia={(quotazione) => aggiorna({ quotazione })}
                />
                <div>
                  <span className="mb-1.5 block text-sm text-secondario">In Serie A</span>
                  <Interruttore
                    acceso={c.inSerieA}
                    etichetta={`${g.contratto.giocatore.nome} in Serie A dopo lo scambio`}
                    onCambia={(inSerieA) => aggiorna({ inSerieA })}
                  />
                </div>
              </GiocatoreScelto>
            );
          })}
        </ul>
      )}
      <AggiungiGiocatore
        etichetta="Aggiungi un giocatore"
        opzioni={cedibili(cedente, acquirente)}
        onAggiungi={(g) => imposta([...ceduti, { contrattoId: g.contratto.id, quotazione: '', inSerieA: true }])}
      />
    </fieldset>
  );

  return (
    <Flusso
      percorso="/api/admin/operazioni/scambio-definitivo"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra lo scambio"
      testoEsito="Scambio registrato."
      onRegistrata={() => {
        setDaA([]);
        setDaB([]);
        setConguaglio(NESSUN_PAGAMENTO);
        setTesto('');
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SceltaSquadra etichetta="Squadra A" valore={a} lega={lega} onCambia={(id) => cambiaSquadre([id, b])} />
        <SceltaSquadra etichetta="Squadra B" valore={b} lega={lega} onCambia={(id) => cambiaSquadre([a, id])} />
      </div>
      {a === b ? (
        <p className="text-sm text-negativo">Scegli due squadre diverse.</p>
      ) : (
        <>
          {lato(a, b, daA, setDaA)}
          {lato(b, a, daB, setDaB)}
          <p className="text-xs text-tenue">
            La quotazione serve a ripartire il totale tra i giocatori ricevuti: se la lasci vuota vale quella attuale.
          </p>
          <CampoPagamento
            etichetta="Conguaglio"
            aiuto="Se cede giocatori una sola squadra, l'altra deve pagare più della somma dei loro valori."
            squadre={[a, b]}
            valore={conguaglio}
            onCambia={setConguaglio}
            lega={lega}
          />
        </>
      )}
      <CampoData valore={data} onCambia={setData} lega={lega} />
      <CampoClausole valore={testo} onCambia={setTesto} />
    </Flusso>
  );
}

// ——— Scambio di prestiti (§5.7) ———

interface Prestato {
  contrattoId: number;
  dataFine: string;
}

/** Fine della stagione dell'operazione (30/06), senza superare la scadenza del contratto. */
function fineStagione(data: string, scadenza: string): string {
  const fine = `${Number(stagioneDi(data).slice(0, 4)) + 1}-06-30`;
  return fine < scadenza ? fine : scadenza;
}

export function ModuloPrestiti({ lega }: { lega: VistaLega }) {
  const [[a, b], setSquadre] = useState(() => coppiaIniziale(lega));
  const [sceltiA, setDaA] = useState<Prestato[]>([]);
  const [sceltiB, setDaB] = useState<Prestato[]>([]);
  const daA = esistenti(lega, sceltiA);
  const daB = esistenti(lega, sceltiB);
  const [pagamento, setPagamento] = useState<ValorePagamento>(NESSUN_PAGAMENTO);
  const [data, setData] = useState(lega.oggi);
  const [testo, setTesto] = useState('');

  const cambiaSquadre = (nuove: [number, number]) => {
    setSquadre(nuove);
    setDaA([]);
    setDaB([]);
    setPagamento(NESSUN_PAGAMENTO);
  };

  const scelti = new Set([...daA, ...daB].map((c) => c.contrattoId));
  const prestabili = (prestatore: number) =>
    lega.giocatori.filter(
      (g) => g.contratto.fantasquadraId === prestatore && !g.inPrestito && !scelti.has(g.contratto.id),
    );

  const pag = pagamentoRichiesta(pagamento);
  const verso = (p: Prestato): GiocatoreDaPrestareRichiesta => ({ contrattoId: p.contrattoId, dataFine: p.dataFine });
  const tutti = [...daA, ...daB];
  const richiesta: RichiestaScambioPrestiti | null =
    a && b && a !== b && tutti.length > 0 && tutti.every((p) => p.dataFine) && pag !== undefined && data
      ? {
          versione: lega.versione,
          squadraAId: a,
          squadraBId: b,
          prestatiDaA: daA.map(verso),
          prestatiDaB: daB.map(verso),
          pagamento: pag,
          data,
          clausoleDettagli: clausole(testo),
        }
      : null;

  const lato = (prestatore: number, ricevente: number, prestati: Prestato[], imposta: (p: Prestato[]) => void) => (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm text-secondario">
        {lega.nomi.get(prestatore)} presta a {lega.nomi.get(ricevente)}
      </legend>
      {prestati.length > 0 && (
        <ul className="space-y-2">
          {prestati.map((p, i) => {
            const g = trovaContratto(lega, p.contrattoId)!;
            return (
              <GiocatoreScelto
                key={p.contrattoId}
                g={g}
                dettaglio={`contratto fino al ${formattaData(g.contratto.scadenza)}`}
                onTogli={() => imposta(prestati.filter((_, j) => j !== i))}
              >
                <Campo etichetta="Fino al" className="col-span-2 sm:col-span-1">
                  <input
                    type="date"
                    value={p.dataFine}
                    min={data}
                    max={g.contratto.scadenza}
                    onChange={(e) =>
                      imposta(prestati.map((x, j) => (j === i ? { ...x, dataFine: e.target.value } : x)))
                    }
                    className={CLASSE_CAMPO_RIALZATO}
                  />
                </Campo>
              </GiocatoreScelto>
            );
          })}
        </ul>
      )}
      <AggiungiGiocatore
        etichetta="Aggiungi un giocatore"
        opzioni={prestabili(prestatore)}
        onAggiungi={(g) =>
          imposta([...prestati, { contrattoId: g.contratto.id, dataFine: fineStagione(data, g.contratto.scadenza) }])
        }
      />
    </fieldset>
  );

  return (
    <Flusso
      percorso="/api/admin/operazioni/scambio-prestiti"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra i prestiti"
      testoEsito="Scambio di prestiti registrato."
      onRegistrata={() => {
        setDaA([]);
        setDaB([]);
        setPagamento(NESSUN_PAGAMENTO);
        setTesto('');
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <SceltaSquadra etichetta="Squadra A" valore={a} lega={lega} onCambia={(id) => cambiaSquadre([id, b])} />
        <SceltaSquadra etichetta="Squadra B" valore={b} lega={lega} onCambia={(id) => cambiaSquadre([a, id])} />
      </div>
      {a === b ? (
        <p className="text-sm text-negativo">Scegli due squadre diverse.</p>
      ) : (
        <>
          {lato(a, b, daA, setDaA)}
          {lato(b, a, daB, setDaB)}
          <p className="text-xs text-tenue">
            I giocatori prestati diventano non convocati. Il prestito finisce da solo dopo la data indicata.
          </p>
          <CampoPagamento
            etichetta="Pagamento"
            squadre={[a, b]}
            valore={pagamento}
            onCambia={setPagamento}
            lega={lega}
          />
        </>
      )}
      <CampoData valore={data} onCambia={setData} lega={lega} />
      <CampoClausole valore={testo} onCambia={setTesto} />
    </Flusso>
  );
}

// ——— Svincolo (§5.8) ———

export function ModuloSvincolo({
  lega,
  squadraIniziale,
  contrattoIniziale,
}: {
  lega: VistaLega;
  squadraIniziale?: number;
  contrattoIniziale?: number;
}) {
  const [squadra, setSquadra] = useState(squadraIniziale ?? lega.squadre[0]?.squadra.id ?? 0);
  const [ids, setIds] = useState<number[]>(() => {
    const g = contrattoIniziale ? trovaContratto(lega, contrattoIniziale) : undefined;
    return g && g.contratto.fantasquadraId === squadra && !g.inPrestito ? [g.contratto.id] : [];
  });
  const [data, setData] = useState(lega.oggi);
  const [testo, setTesto] = useState('');

  const svincolabili = lega.giocatori.filter(
    (g) => g.contratto.fantasquadraId === squadra && !g.inPrestito && !ids.includes(g.contratto.id),
  );
  const scelti = ids.flatMap((id) => trovaContratto(lega, id) ?? []);
  const incasso = scelti.reduce((t, g) => t + g.contratto.valoreSvincolo, 0);

  const richiesta: RichiestaSvincolo | null =
    squadra && scelti.length > 0 && data
      ? {
          versione: lega.versione,
          fantasquadraId: squadra,
          contrattoIds: scelti.map((g) => g.contratto.id),
          data,
          clausoleDettagli: clausole(testo),
        }
      : null;

  return (
    <Flusso
      percorso="/api/admin/operazioni/svincolo"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra lo svincolo"
      testoEsito="Svincolo registrato."
      onRegistrata={() => {
        setIds([]);
        setTesto('');
      }}
    >
      <SceltaSquadra
        etichetta="Fantasquadra"
        valore={squadra}
        lega={lega}
        onCambia={(id) => {
          setSquadra(id);
          setIds([]);
        }}
      />
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm text-secondario">Giocatori da svincolare</legend>
        {scelti.length > 0 && (
          <ul className="space-y-2">
            {scelti.map((g) => (
              <GiocatoreScelto
                key={g.contratto.id}
                g={g}
                dettaglio={`incasso ${numero(g.contratto.valoreSvincolo)} FM`}
                onTogli={() => setIds(ids.filter((id) => id !== g.contratto.id))}
              />
            ))}
          </ul>
        )}
        <AggiungiGiocatore
          etichetta="Aggiungi un giocatore"
          opzioni={svincolabili}
          onAggiungi={(g) => setIds([...ids, g.contratto.id])}
        />
        {scelti.length > 1 && <p className="num text-sm text-secondario">Incasso totale: {numero(incasso)} FM</p>}
      </fieldset>
      <CampoData valore={data} onCambia={setData} lega={lega} />
      <CampoClausole valore={testo} onCambia={setTesto} />
    </Flusso>
  );
}

// ——— Prolungamento (§5.6) ———

function statoProlungamento(g: VistaGiocatore): string {
  const c = g.contratto;
  if (c.prolungato) return 'già prolungato';
  if (!c.prolungabile) return 'prolungamenti chiusi';
  return `costo ${numero(costoProlungamento(c.prezzoAcquisto, c.dataAcquisto).costo)} FM`;
}

export function ModuloProlungamento({ lega, contrattoIniziale }: { lega: VistaLega; contrattoIniziale?: number }) {
  const iniziale = contrattoIniziale ? trovaContratto(lega, contrattoIniziale) : undefined;
  const [squadra, setSquadra] = useState(iniziale?.contratto.fantasquadraId ?? lega.squadre[0]?.squadra.id ?? 0);
  const [contrattoId, setContrattoId] = useState(iniziale?.contratto.id ?? 0);
  const [data, setData] = useState(lega.oggi);

  const contratti = lega.giocatori
    .filter((g) => g.contratto.fantasquadraId === squadra)
    .sort((x, y) => x.contratto.giocatore.nome.localeCompare(y.contratto.giocatore.nome, 'it'));
  const scelto = trovaContratto(lega, contrattoId);
  const richiesta: (RichiestaProlungamento & { contrattoId: number }) | null =
    scelto && data ? { versione: lega.versione, contrattoId, data } : null;

  return (
    <Flusso
      percorso={`/api/admin/contratti/${contrattoId}/prolunga`}
      richiesta={richiesta}
      lega={lega}
      testoConferma="Prolunga il contratto"
      testoEsito="Contratto prolungato."
      onRegistrata={() => setContrattoId(0)}
    >
      <SceltaSquadra
        etichetta="Fantasquadra"
        valore={squadra}
        lega={lega}
        onCambia={(id) => {
          setSquadra(id);
          setContrattoId(0);
        }}
      />
      <Campo
        etichetta="Giocatore"
        aiuto="Una sola volta per contratto: la scadenza si sposta di un anno. Costa il 35% del prezzo per gli acquisti tra luglio e dicembre, il 30% per gli altri."
      >
        <span className="relative block">
          <select
            value={contrattoId}
            onChange={(e) => setContrattoId(Number(e.target.value))}
            className={`${CLASSE_CAMPO} appearance-none pr-10`}
          >
            <option value={0}>Scegli un giocatore…</option>
            {contratti.map((g) => {
              const c = g.contratto;
              const possibile = c.prolungabile && !c.prolungato;
              return (
                <option key={c.id} value={c.id} disabled={!possibile}>
                  {c.giocatore.nome} · scade {meseAnno(c.scadenza)} · {statoProlungamento(g)}
                </option>
              );
            })}
          </select>
          <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
        </span>
      </Campo>
      <CampoData valore={data} onCambia={setData} lega={lega} />
    </Flusso>
  );
}

// ——— Fine anticipata di un prestito (§5.7) ———

export function ModuloFinePrestito({ lega, prestitoIniziale }: { lega: VistaLega; prestitoIniziale?: number }) {
  const inPrestito = lega.giocatori
    .filter((g) => g.inPrestito && g.contratto.prestito)
    .sort((x, y) => x.contratto.giocatore.nome.localeCompare(y.contratto.giocatore.nome, 'it'));
  const [prestitoId, setPrestitoId] = useState(
    inPrestito.some((g) => g.contratto.prestito!.id === prestitoIniziale) ? prestitoIniziale! : 0,
  );
  const [data, setData] = useState(lega.oggi);
  const scelto = inPrestito.find((g) => g.contratto.prestito!.id === prestitoId);
  const richiesta: (RichiestaFinePrestito & { prestitoId: number }) | null =
    scelto && data ? { versione: lega.versione, prestitoId, data } : null;

  if (inPrestito.length === 0) {
    return <p className="text-sm text-secondario">Nessun giocatore è in prestito in questo momento.</p>;
  }

  return (
    <Flusso
      percorso={`/api/admin/prestiti/${prestitoId}/termina`}
      richiesta={richiesta}
      lega={lega}
      testoConferma="Termina il prestito"
      testoEsito="Prestito terminato."
      onRegistrata={() => setPrestitoId(0)}
    >
      <Campo etichetta="Prestito" aiuto="Il giocatore torna alla squadra proprietaria come non convocato.">
        <span className="relative block">
          <select
            value={prestitoId}
            onChange={(e) => setPrestitoId(Number(e.target.value))}
            className={`${CLASSE_CAMPO} appearance-none pr-10`}
          >
            <option value={0}>Scegli un prestito…</option>
            {inPrestito.map((g) => {
              const p = g.contratto.prestito!;
              return (
                <option key={p.id} value={p.id}>
                  {g.contratto.giocatore.nome} · da {lega.nomi.get(g.contratto.fantasquadraId)} a{' '}
                  {lega.nomi.get(p.fantasquadraId)}, fino al {formattaData(p.dataFine)}
                </option>
              );
            })}
          </select>
          <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
        </span>
      </Campo>
      <CampoData
        etichetta="Torna dal"
        valore={data}
        onCambia={setData}
        lega={lega}
        min={scelto?.contratto.prestito?.dataInizio}
      />
    </Flusso>
  );
}

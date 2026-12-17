// Moduli delle operazioni (§8 "Operazioni"), dentro la modale del Mercato con
// l'aspetto della card: scambio definitivo, scambio di prestiti, svincolo,
// prolungamento, fine anticipata di un prestito e movimento FM. Le regole le
// controlla il server; qui il modulo propone solo le scelte sensate.

import { useId, useState } from 'react';
import { formattaData, stagioneDi } from '../domain/date';
import { costoProlungamento } from '../domain/prolungamento';
import type {
  AnteprimaMovimentoFmApi,
  GiocatoreDaPrestareRichiesta,
  GiocatoreDaScambiareRichiesta,
  PagamentoRichiesta,
  RichiestaFinePrestito,
  RichiestaMovimentoFm,
  RichiestaProlungamento,
  RichiestaScambioDefinitivo,
  RichiestaScambioPrestiti,
  RichiestaSvincolo,
} from '../shared/admin';
import type { VistaGiocatore, VistaLega } from '../shared/lega';
import { numero } from '../ui/formato';
import { IconaMeno, IconaPiu } from '../ui/Icone';
import { perRuoloMantra } from '../ui/RuoliMantra';
import { AggiungiGiocatori, Conguaglio } from '../ui/sceltaGiocatori';
import { Avvisi } from './componenti';
import {
  CAMPO_RIGA,
  CampoQuotazione,
  ColonnaSquadra,
  DueColonne,
  FlussoModale,
  NotaModulo,
  NotaRiga,
  RigaFm,
  RigaScelta,
  RigheScelte,
  RiquadroTesto,
} from './modale';

/** Tipi di operazione da registrare, nel parametro `nuova` dell'indirizzo. */
export const TIPI = [
  {
    id: 'scambio',
    etichetta: 'Scambio',
    titolo: 'Scambio definitivo',
    descrizione: 'I giocatori cambiano proprietario a un prezzo nuovo, ricavato dai valori ceduti e dal conguaglio.',
  },
  {
    id: 'prestiti',
    etichetta: 'Prestiti',
    titolo: 'Scambio di prestiti',
    descrizione: 'Anche a senso unico. Proprietà e valori non cambiano.',
  },
  {
    id: 'svincolo',
    etichetta: 'Svincolo',
    titolo: 'Svincolo',
    descrizione: 'La squadra incassa il valore di svincolo e il contratto si chiude.',
  },
  {
    id: 'prolungamento',
    etichetta: 'Prolungamento',
    titolo: 'Prolungamento',
    descrizione: 'Una sola volta per contratto: la scadenza si sposta di un anno.',
  },
  {
    id: 'fine-prestito',
    etichetta: 'Fine prestito',
    titolo: 'Fine del prestito',
    descrizione: 'Il giocatore torna prima alla squadra proprietaria, come non convocato.',
  },
  {
    id: 'movimento-fm',
    etichetta: 'Movimento FM',
    titolo: 'Movimento FM',
    descrizione: "Premi, multe e correzioni. È l'unica operazione che può portare gli FM sotto zero.",
  },
] as const;
export type TipoNuova = (typeof TIPI)[number]['id'];
type InfoTipo = (typeof TIPI)[number];

/** Il modulo del tipo scelto, con i dati di partenza arrivati dall'indirizzo (per esempio dalla pagina Rose). */
export function ModuloNuova({
  tipo,
  lega,
  contratto,
  prestito,
  squadra,
}: {
  tipo: InfoTipo;
  lega: VistaLega;
  contratto?: number;
  prestito?: number;
  squadra?: number;
}) {
  switch (tipo.id) {
    case 'scambio':
      return <ModuloScambio tipo={tipo} lega={lega} />;
    case 'prestiti':
      return <ModuloPrestiti tipo={tipo} lega={lega} />;
    case 'svincolo':
      return <ModuloSvincolo tipo={tipo} lega={lega} squadraIniziale={squadra} contrattoIniziale={contratto} />;
    case 'prolungamento':
      return <ModuloProlungamento tipo={tipo} lega={lega} contrattoIniziale={contratto} />;
    case 'fine-prestito':
      return <ModuloFinePrestito tipo={tipo} lega={lega} prestitoIniziale={prestito} />;
    case 'movimento-fm':
      return <ModuloMovimentoFm tipo={tipo} lega={lega} />;
  }
}

const trovaContratto = (lega: VistaLega, id: number) => lega.giocatori.find((g) => g.contratto.id === id);

/**
 * Solo i giocatori ancora sotto contratto. Dopo una registrazione i dati
 * della lega si aggiornano subito: un contratto appena chiuso sparisce
 * dalla scelta invece di rompere il modulo.
 */
const esistenti = <T extends { contrattoId: number }>(lega: VistaLega, lista: T[]) =>
  lista.filter((x) => trovaContratto(lega, x.contrattoId));
const clausole = (testo: string) => testo.trim() || null;
const intero = (v: string) => Number(v) || 0;
const anno = (d: string) => Number(d.slice(0, 4));

/** Le prime due squadre, come coppia di partenza. */
function coppiaIniziale(lega: VistaLega): [number, number] {
  return [lega.squadre[0]?.squadra.id ?? 0, lega.squadre[1]?.squadra.id ?? 0];
}

/** I crediti scritti nelle due colonne: li paga la squadra della colonna, una sola delle due. */
function pagamentoDa(crediti: [string, string], [a, b]: [number, number]): PagamentoRichiesta | null {
  if (intero(crediti[0]) > 0) return { importo: intero(crediti[0]), pagatoDa: a };
  if (intero(crediti[1]) > 0) return { importo: intero(crediti[1]), pagatoDa: b };
  return null;
}

/** Le parti comuni ai due scambi: le due squadre, i giocatori scelti per lato e i crediti. */
function useDueLati<T extends { contrattoId: number }>(lega: VistaLega) {
  const [squadre, setSquadre] = useState(() => coppiaIniziale(lega));
  const [sceltiA, setDaA] = useState<T[]>([]);
  const [sceltiB, setDaB] = useState<T[]>([]);
  const [crediti, setCrediti] = useState<[string, string]>(['', '']);
  return {
    squadre,
    lati: [esistenti(lega, sceltiA), esistenti(lega, sceltiB)] as const,
    imposta: [setDaA, setDaB] as const,
    crediti,
    /** Cambiando la squadra di una colonna, i suoi giocatori si tolgono. */
    cambiaSquadra: (destra: boolean, id: number) => {
      setSquadre(destra ? [squadre[0], id] : [id, squadre[1]]);
      (destra ? setDaB : setDaA)([]);
    },
    cambiaCrediti: (destra: boolean, v: string) => setCrediti(destra ? [crediti[0], v] : [v, crediti[1]]),
  };
}

// ——— Scambio definitivo (§5.5) ———

interface Ceduto {
  contrattoId: number;
  /** Vuota: quella del contratto. */
  quotazione: string;
  inSerieA: boolean;
}

function ModuloScambio({ tipo, lega }: { tipo: InfoTipo; lega: VistaLega }) {
  const lati = useDueLati<Ceduto>(lega);
  const [a, b] = lati.squadre;
  const [daA, daB] = lati.lati;
  const [data, setData] = useState(lega.oggi);
  const [testo, setTesto] = useState('');

  // Un giocatore in prestito si cede solo alla squadra che lo ha (riscatto).
  const cedibili = (cedente: number, acquirente: number) =>
    lega.giocatori
      .filter((g) => g.contratto.fantasquadraId === cedente && (!g.inPrestito || g.listaId === acquirente))
      .sort(perRuoloMantra);

  const verso = (c: Ceduto): GiocatoreDaScambiareRichiesta => ({
    contrattoId: c.contrattoId,
    ...(c.quotazione !== '' ? { quotazione: Number(c.quotazione) } : {}),
    inSerieA: c.inSerieA,
  });
  const richiesta: RichiestaScambioDefinitivo | null =
    a && b && a !== b && daA.length + daB.length > 0 && data
      ? {
          versione: lega.versione,
          squadraAId: a,
          squadraBId: b,
          cedutiDaA: daA.map(verso),
          cedutiDaB: daB.map(verso),
          conguaglio: pagamentoDa(lati.crediti, lati.squadre),
          data,
          clausoleDettagli: clausole(testo),
        }
      : null;

  const lato = (destra: boolean) => {
    const mia = destra ? b : a;
    const altra = destra ? a : b;
    const ceduti = destra ? daB : daA;
    const imposta = lati.imposta[destra ? 1 : 0];
    const nome = lega.nomi.get(mia) ?? '';
    return (
      <ColonnaSquadra
        lega={lega}
        squadra={mia}
        escludi={altra}
        onSquadra={(id) => lati.cambiaSquadra(destra, id)}
        azione="cede"
        destra={destra}
      >
        {ceduti.length > 0 && (
          <RigheScelte>
            {ceduti.map((c, i) => {
              const g = trovaContratto(lega, c.contrattoId)!;
              const aggiorna = (modifica: Partial<Ceduto>) =>
                imposta(ceduti.map((x, j) => (j === i ? { ...x, ...modifica } : x)));
              return (
                <RigaScelta
                  key={c.contrattoId}
                  g={g}
                  destra={destra}
                  onTogli={() => imposta(ceduti.filter((_, j) => j !== i))}
                  campo={
                    <CampoQuotazione g={g} valore={c.quotazione} onCambia={(quotazione) => aggiorna({ quotazione })} />
                  }
                >
                  {g.inPrestito && <NotaRiga>riscatto dal prestito</NotaRiga>}
                  <InSerieA g={g} acceso={c.inSerieA} onCambia={(inSerieA) => aggiorna({ inSerieA })} />
                </RigaScelta>
              );
            })}
          </RigheScelte>
        )}
        <div className="mt-3 space-y-2">
          <AggiungiGiocatori
            sottotitolo={`ceduti da ${nome}`}
            giocatori={cedibili(mia, altra)}
            scelti={ceduti.map((c) => c.contrattoId)}
            // Chi era già scelto tiene quello che è stato scritto; i nuovi partono dal contratto.
            onScegli={(ids) =>
              imposta(
                ids.map(
                  (id) =>
                    ceduti.find((c) => c.contrattoId === id) ?? { contrattoId: id, quotazione: '', inSerieA: true },
                ),
              )
            }
            destra={destra}
          />
          <Conguaglio
            squadra={nome}
            crediti={lati.crediti[destra ? 1 : 0]}
            onCrediti={(v) => lati.cambiaCrediti(destra, v)}
            bloccato={intero(lati.crediti[destra ? 0 : 1]) > 0}
            destra={destra}
          />
        </div>
      </ColonnaSquadra>
    );
  };

  return (
    <FlussoModale
      azione="scambio"
      titolo={tipo.titolo}
      descrizione={tipo.descrizione}
      data={data}
      onData={setData}
      percorso="/api/admin/operazioni/scambio-definitivo"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra lo scambio"
      testoEsito="Scambio registrato."
    >
      <DueColonne>
        {lato(false)}
        {lato(true)}
      </DueColonne>
      {daA.length + daB.length > 0 && (
        <NotaModulo>
          Q. è la quotazione che ripartisce il totale tra i giocatori ricevuti: vuota, vale quella attuale. Se cede
          giocatori una sola squadra, l'altra paga più della somma dei loro valori.
        </NotaModulo>
      )}
      <RiquadroTesto
        etichetta="Clausole e dettagli"
        valore={testo}
        onCambia={setTesto}
        segnaposto="Facoltativo: compare nello storico pubblico."
      />
    </FlussoModale>
  );
}

/** Se il giocatore resta in Serie A dopo lo scambio: tocca per cambiare. */
function InSerieA({ g, acceso, onCambia }: { g: VistaGiocatore; acceso: boolean; onCambia: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={acceso}
      aria-label={`${g.contratto.giocatore.nome} in Serie A dopo lo scambio`}
      onClick={() => onCambia(!acceso)}
      className={`mt-2 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors ${
        acceso ? 'bg-rialzo text-secondario hover:bg-attivo' : 'bg-negativo-fondo text-negativo hover:opacity-90'
      }`}
    >
      <span aria-hidden="true" className={`size-1.5 rounded-full ${acceso ? 'bg-positivo' : 'bg-negativo'}`} />
      {acceso ? 'In Serie A' : 'Fuori Serie A'}
    </button>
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

function ModuloPrestiti({ tipo, lega }: { tipo: InfoTipo; lega: VistaLega }) {
  const lati = useDueLati<Prestato>(lega);
  const [a, b] = lati.squadre;
  const [daA, daB] = lati.lati;
  const [data, setData] = useState(lega.oggi);
  const [testo, setTesto] = useState('');

  const prestabili = (prestatore: number) =>
    lega.giocatori.filter((g) => g.contratto.fantasquadraId === prestatore && !g.inPrestito).sort(perRuoloMantra);

  const verso = (p: Prestato): GiocatoreDaPrestareRichiesta => ({ contrattoId: p.contrattoId, dataFine: p.dataFine });
  const tutti = [...daA, ...daB];
  const richiesta: RichiestaScambioPrestiti | null =
    a && b && a !== b && tutti.length > 0 && tutti.every((p) => p.dataFine) && data
      ? {
          versione: lega.versione,
          squadraAId: a,
          squadraBId: b,
          prestatiDaA: daA.map(verso),
          prestatiDaB: daB.map(verso),
          pagamento: pagamentoDa(lati.crediti, lati.squadre),
          data,
          clausoleDettagli: clausole(testo),
        }
      : null;

  const lato = (destra: boolean) => {
    const mia = destra ? b : a;
    const prestati = destra ? daB : daA;
    const imposta = lati.imposta[destra ? 1 : 0];
    const nome = lega.nomi.get(mia) ?? '';
    return (
      <ColonnaSquadra
        lega={lega}
        squadra={mia}
        escludi={destra ? a : b}
        onSquadra={(id) => lati.cambiaSquadra(destra, id)}
        azione="presta"
        destra={destra}
      >
        {prestati.length > 0 && (
          <RigheScelte>
            {prestati.map((p, i) => {
              const g = trovaContratto(lega, p.contrattoId)!;
              return (
                <RigaScelta
                  key={p.contrattoId}
                  g={g}
                  destra={destra}
                  onTogli={() => imposta(prestati.filter((_, j) => j !== i))}
                >
                  <label className="mt-2 block">
                    <span className="block text-xs text-tenue">fino al</span>
                    <input
                      type="date"
                      value={p.dataFine}
                      min={data}
                      max={g.contratto.scadenza}
                      onChange={(e) =>
                        imposta(prestati.map((x, j) => (j === i ? { ...x, dataFine: e.target.value } : x)))
                      }
                      className={`${CAMPO_RIGA} mt-1 w-full max-w-40 px-3 text-sm font-medium`}
                    />
                  </label>
                </RigaScelta>
              );
            })}
          </RigheScelte>
        )}
        <div className="mt-3 space-y-2">
          <AggiungiGiocatori
            sottotitolo={`prestati da ${nome}`}
            giocatori={prestabili(mia)}
            scelti={prestati.map((p) => p.contrattoId)}
            onScegli={(ids) =>
              imposta(
                ids.map((id) => {
                  const g = trovaContratto(lega, id)!;
                  return (
                    prestati.find((p) => p.contrattoId === id) ?? {
                      contrattoId: id,
                      dataFine: fineStagione(data, g.contratto.scadenza),
                    }
                  );
                }),
              )
            }
            nota={(g) => `contratto fino al ${formattaData(g.contratto.scadenza)}`}
            destra={destra}
          />
          <Conguaglio
            squadra={nome}
            crediti={lati.crediti[destra ? 1 : 0]}
            onCrediti={(v) => lati.cambiaCrediti(destra, v)}
            bloccato={intero(lati.crediti[destra ? 0 : 1]) > 0}
            destra={destra}
            testo="Aggiungi pagamento"
          />
        </div>
      </ColonnaSquadra>
    );
  };

  return (
    <FlussoModale
      azione="prestiti"
      titolo={tipo.titolo}
      descrizione={tipo.descrizione}
      data={data}
      onData={setData}
      percorso="/api/admin/operazioni/scambio-prestiti"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra i prestiti"
      testoEsito="Scambio di prestiti registrato."
    >
      <DueColonne>
        {lato(false)}
        {lato(true)}
      </DueColonne>
      <NotaModulo>
        I giocatori prestati diventano non convocati. Il prestito finisce da solo dopo la data indicata.
      </NotaModulo>
      <RiquadroTesto
        etichetta="Clausole e dettagli"
        valore={testo}
        onCambia={setTesto}
        segnaposto="Facoltativo: compare nello storico pubblico."
      />
    </FlussoModale>
  );
}

// ——— Svincolo (§5.8) ———

function ModuloSvincolo({
  tipo,
  lega,
  squadraIniziale,
  contrattoIniziale,
}: {
  tipo: InfoTipo;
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

  const svincolabili = lega.giocatori
    .filter((g) => g.contratto.fantasquadraId === squadra && !g.inPrestito)
    .sort(perRuoloMantra);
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
    <FlussoModale
      azione="svincolo"
      titolo={tipo.titolo}
      descrizione={tipo.descrizione}
      data={data}
      onData={setData}
      percorso="/api/admin/operazioni/svincolo"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra lo svincolo"
      testoEsito="Svincolo registrato."
    >
      <ColonnaSquadra
        lega={lega}
        squadra={squadra}
        onSquadra={(id) => {
          setSquadra(id);
          setIds([]);
        }}
        azione="svincola"
      >
        {scelti.length > 0 && (
          <RigheScelte>
            {scelti.map((g) => (
              <RigaScelta
                key={g.contratto.id}
                g={g}
                onTogli={() => setIds(ids.filter((id) => id !== g.contratto.id))}
              />
            ))}
          </RigheScelte>
        )}
        <div className="mt-3">
          <AggiungiGiocatori
            sottotitolo={`da svincolare per ${lega.nomi.get(squadra) ?? ''}`}
            giocatori={svincolabili}
            scelti={ids}
            onScegli={setIds}
            nota={(g) => `incasso ${numero(g.contratto.valoreSvincolo)} fm`}
          />
        </div>
        <RigaFm importo={incasso} />
      </ColonnaSquadra>
      <RiquadroTesto
        etichetta="Clausole e dettagli"
        valore={testo}
        onCambia={setTesto}
        segnaposto="Facoltativo: compare nello storico pubblico."
      />
    </FlussoModale>
  );
}

// ——— Prolungamento (§5.6) ———

const costo = (g: VistaGiocatore) => costoProlungamento(g.contratto.prezzoAcquisto, g.contratto.dataAcquisto).costo;

function ModuloProlungamento({
  tipo,
  lega,
  contrattoIniziale,
}: {
  tipo: InfoTipo;
  lega: VistaLega;
  contrattoIniziale?: number;
}) {
  const iniziale = contrattoIniziale ? trovaContratto(lega, contrattoIniziale) : undefined;
  const [squadra, setSquadra] = useState(iniziale?.contratto.fantasquadraId ?? lega.squadre[0]?.squadra.id ?? 0);
  const [contrattoId, setContrattoId] = useState(iniziale?.contratto.id ?? 0);
  const [data, setData] = useState(lega.oggi);

  const prolungabili = lega.giocatori
    .filter((g) => g.contratto.fantasquadraId === squadra && g.contratto.prolungabile && !g.contratto.prolungato)
    .sort(perRuoloMantra);
  const scelto = trovaContratto(lega, contrattoId);
  const richiesta: (RichiestaProlungamento & { contrattoId: number }) | null =
    scelto && data ? { versione: lega.versione, contrattoId, data } : null;

  return (
    <FlussoModale
      azione="prolungamento"
      titolo={tipo.titolo}
      descrizione={tipo.descrizione}
      data={data}
      onData={setData}
      percorso={`/api/admin/contratti/${contrattoId}/prolunga`}
      richiesta={richiesta}
      lega={lega}
      testoConferma="Prolunga il contratto"
      testoEsito="Contratto prolungato."
    >
      <ColonnaSquadra
        lega={lega}
        squadra={squadra}
        onSquadra={(id) => {
          setSquadra(id);
          setContrattoId(0);
        }}
        azione="prolunga"
      >
        {scelto ? (
          <>
            <RigheScelte>
              <RigaScelta g={scelto} onTogli={() => setContrattoId(0)}>
                <NotaRiga>
                  scadenza {anno(scelto.contratto.scadenza)} → {anno(scelto.contratto.scadenza) + 1}
                  {(scelto.contratto.prolungato || !scelto.contratto.prolungabile) && ' · non si può prolungare'}
                </NotaRiga>
              </RigaScelta>
            </RigheScelte>
            <RigaFm importo={-costo(scelto)} />
          </>
        ) : (
          <div className="mt-3">
            <AggiungiGiocatori
              singolo
              testo="Scegli il giocatore"
              sottotitolo={`contratti di ${lega.nomi.get(squadra) ?? ''} da prolungare`}
              giocatori={prolungabili}
              scelti={[]}
              onScegli={([id]) => setContrattoId(id ?? 0)}
              nota={(g) => `scade il ${formattaData(g.contratto.scadenza)} · costo ${numero(costo(g))} fm`}
            />
          </div>
        )}
      </ColonnaSquadra>
      <NotaModulo>
        Costa il 35% del prezzo per gli acquisti tra luglio e dicembre, il 30% per gli altri. Nell'elenco ci sono solo i
        contratti che si possono ancora prolungare.
      </NotaModulo>
    </FlussoModale>
  );
}

// ——— Fine anticipata di un prestito (§5.7) ———

function ModuloFinePrestito({
  tipo,
  lega,
  prestitoIniziale,
}: {
  tipo: InfoTipo;
  lega: VistaLega;
  prestitoIniziale?: number;
}) {
  const inPrestito = lega.giocatori.filter((g) => g.inPrestito && g.contratto.prestito).sort(perRuoloMantra);
  const prestitoDi = (g: VistaGiocatore) => g.contratto.prestito!;
  const [prestitoId, setPrestitoId] = useState(
    inPrestito.some((g) => prestitoDi(g).id === prestitoIniziale) ? prestitoIniziale! : 0,
  );
  const [data, setData] = useState(lega.oggi);
  const scelto = inPrestito.find((g) => prestitoDi(g).id === prestitoId);
  const richiesta: (RichiestaFinePrestito & { prestitoId: number }) | null =
    scelto && data ? { versione: lega.versione, prestitoId, data } : null;
  const daA = (g: VistaGiocatore) =>
    `da ${lega.nomi.get(g.contratto.fantasquadraId)} a ${lega.nomi.get(prestitoDi(g).fantasquadraId)}`;

  return (
    <FlussoModale
      azione="fine-prestito"
      titolo={tipo.titolo}
      descrizione={tipo.descrizione}
      data={data}
      onData={setData}
      minData={scelto ? prestitoDi(scelto).dataInizio : undefined}
      etichettaData="Torna dal"
      percorso={`/api/admin/prestiti/${prestitoId}/termina`}
      richiesta={richiesta}
      lega={lega}
      testoConferma="Termina il prestito"
      testoEsito="Prestito terminato."
    >
      {inPrestito.length === 0 ? (
        <p className="text-sm text-secondario">Nessun giocatore è in prestito in questo momento.</p>
      ) : scelto ? (
        <ColonnaSquadra lega={lega} squadra={scelto.contratto.fantasquadraId} azione="riprende">
          <RigheScelte>
            <RigaScelta g={scelto} onTogli={() => setPrestitoId(0)}>
              <NotaRiga>
                dal prestito a {lega.nomi.get(prestitoDi(scelto).fantasquadraId)}, previsto fino al{' '}
                {formattaData(prestitoDi(scelto).dataFine)}
              </NotaRiga>
            </RigaScelta>
          </RigheScelte>
        </ColonnaSquadra>
      ) : (
        <AggiungiGiocatori
          singolo
          testo="Scegli il prestito"
          titolo="Scegli il prestito"
          sottotitolo="giocatori in prestito"
          giocatori={inPrestito}
          scelti={[]}
          onScegli={([id]) => setPrestitoId(inPrestito.find((g) => g.contratto.id === id)?.contratto.prestito?.id ?? 0)}
          nota={(g) => `${daA(g)}, fino al ${formattaData(prestitoDi(g).dataFine)}`}
        />
      )}
    </FlussoModale>
  );
}

// ——— Movimento FM ———

/** Importo con il segno: solo cifre e un meno davanti. */
const pulisciImporto = (v: string) => v.replace(/[^\d-]/g, '').replace(/(?!^)-/g, '');

/**
 * Movimento FM con la riga di Leghe: la squadra con i suoi FM a destra, sotto
 * l'importo con − e +. Il segno dice se è un addebito o un accredito.
 */
function ModuloMovimentoFm({ tipo, lega }: { tipo: InfoTipo; lega: VistaLega }) {
  const [squadraId, setSquadraId] = useState(lega.squadre[0]?.squadra.id ?? 0);
  const [importo, setImporto] = useState('');
  const [etichetta, setEtichetta] = useState('');
  const [data, setData] = useState(lega.oggi);
  const idImporto = useId();

  const valore = Number(importo);
  const squadra = lega.squadre.find((s) => s.squadra.id === squadraId)?.squadra;
  const richiesta: RichiestaMovimentoFm | null =
    /^-?\d+$/.test(importo) && valore !== 0 && etichetta.trim() !== '' && squadraId && data
      ? { versione: lega.versione, fantasquadraId: squadraId, importo: valore, etichetta, data }
      : null;
  const passo = (d: number) => setImporto(String((Number(importo) || 0) + d));

  return (
    <FlussoModale<RichiestaMovimentoFm, AnteprimaMovimentoFmApi>
      azione="movimento-fm"
      titolo={tipo.titolo}
      descrizione={tipo.descrizione}
      data={data}
      onData={setData}
      etichettaData="Data"
      percorso="/api/admin/operazioni/movimento-fm"
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra il movimento"
      testoEsito="Movimento registrato."
      anteprima={(a) => (
        <div className="space-y-4" aria-live="polite">
          <Avvisi avvisi={a.avvisi} />
          <div>
            <p className="text-[15px] leading-5 font-semibold">{a.squadra}</p>
            <p className="mt-1 text-sm text-secondario">{etichetta}</p>
            <RigaFm importo={valore} />
          </div>
          <p className="flex items-baseline justify-between gap-3 rounded-2xl bg-rialzo px-4 py-3 text-sm">
            <span className="min-w-0 truncate">FM di {a.squadra}</span>
            <span className="num flex-none">
              <span className="text-secondario">{numero(a.fmPrima)} → </span>
              <span className={`font-semibold ${a.fmDopo < 0 ? 'text-negativo' : ''}`}>{numero(a.fmDopo)}</span>
            </span>
          </p>
        </div>
      )}
    >
      <ColonnaSquadra
        lega={lega}
        squadra={squadraId}
        onSquadra={setSquadraId}
        accanto={
          squadra && (
            <p className="num flex-none text-lg leading-5 font-semibold">
              <span className={squadra.fm < 0 ? 'text-negativo' : ''}>{numero(squadra.fm)}</span>{' '}
              <span className="text-sm font-normal text-tenue">fm</span>
            </p>
          )
        }
      >
        <div className="mt-4 flex items-center justify-end gap-2">
          <label htmlFor={idImporto} className="mr-auto text-sm text-secondario">
            {valore < 0 ? 'Addebito' : valore > 0 ? 'Accredito' : 'Importo'}
          </label>
          <input
            id={idImporto}
            inputMode="numeric"
            value={importo}
            onChange={(e) => setImporto(pulisciImporto(e.target.value))}
            placeholder="0"
            className={`num h-11 w-24 rounded-xl bg-rialzo px-3 text-center text-lg font-semibold outline-none hover:bg-attivo focus-visible:outline-2 focus-visible:outline-testo ${
              valore < 0 ? 'text-negativo' : valore > 0 ? 'text-positivo' : ''
            }`}
          />
          <div className="flex items-center gap-1 rounded-full bg-rialzo p-1">
            <button
              type="button"
              aria-label="Togli 1 FM"
              onClick={() => passo(-1)}
              className="grid size-9 place-items-center rounded-full text-secondario transition-colors hover:bg-attivo hover:text-testo"
            >
              <IconaMeno className="size-5" />
            </button>
            <button
              type="button"
              aria-label="Aggiungi 1 FM"
              onClick={() => passo(1)}
              className="grid size-9 place-items-center rounded-full bg-primario text-su-primario transition-[filter] hover:brightness-110"
            >
              <IconaPiu className="size-5" />
            </button>
          </div>
        </div>
      </ColonnaSquadra>
      <RiquadroTesto
        riga
        etichetta="Causale"
        valore={etichetta}
        onCambia={setEtichetta}
        maxLength={200}
        segnaposto="Es. multa per formazione non inserita"
      />
    </FlussoModale>
  );
}

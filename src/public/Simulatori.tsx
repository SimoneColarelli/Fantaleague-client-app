import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { useLega } from '../dati/useLega';
import { calcolaScambioDefinitivo, type GiocatoreCeduto } from '../domain/scambio';
import type { ContrattoOperazione } from '../domain/tipi';
import { simulaValore } from '../domain/valore';
import type { ContrattoApi, OperazioneApi } from '../shared/api';
import type { VistaGiocatore, VistaLega } from '../shared/lega';
import { BarraNumeri } from '../ui/BarraNumeri';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { conSegno, data, numero } from '../ui/formato';
import { IconaAttenzione, IconaChiudi } from '../ui/Icone';
import { CardOperazione } from '../ui/operazioni';
import { posizioneMantra, RuoliMantra } from '../ui/RuoliMantra';
import { Segmenti } from '../ui/Segmenti';
import { Selettore, type OpzioneSelettore } from '../ui/Selettore';
import { AggiungiGiocatori, Conguaglio, VoceGiocatore } from '../ui/sceltaGiocatori';

type Scheda = 'scambio' | 'valore';

const SCHEDE: { valore: Scheda; testo: string }[] = [
  { valore: 'scambio', testo: 'Scambio' },
  { valore: 'valore', testo: 'Valore giocatore' },
];

export function Simulatori() {
  const { query, lega } = useLega();
  const [params, setParams] = useSearchParams();
  const scheda: Scheda = params.get('scheda') === 'valore' ? 'valore' : 'scambio';

  return (
    // Sui desktop larghi i simulatori restano in una colonna di 768 px, come un modulo.
    <div className="lg:max-w-3xl">
      <TitoloPagina titolo="Simulatori" />
      <Segmenti
        etichetta="Simulatore"
        valore={scheda}
        opzioni={SCHEDE}
        onCambia={(s) => setParams(s === 'scambio' ? {} : { scheda: s }, { replace: true })}
        className="mt-5"
      />

      <div className="mt-4">
        {!lega ? (
          query.isError ? (
            <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />
          ) : (
            <div aria-busy="true" aria-label="Caricamento" className="space-y-3">
              <Barra className="h-48 rounded-3xl" />
              <Barra className="h-24 rounded-3xl" />
            </div>
          )
        ) : scheda === 'scambio' ? (
          <SimulatoreScambio lega={lega} />
        ) : (
          <SimulatoreValore lega={lega} />
        )}
      </div>
    </div>
  );
}

/** Contratto come lo vuole la logica delle operazioni. */
function contrattoOperazione(c: ContrattoApi): ContrattoOperazione {
  return {
    contrattoId: c.id,
    giocatoreId: c.giocatore.id,
    nome: c.giocatore.nome,
    fantasquadraId: c.fantasquadraId,
    prezzo: c.prezzoAcquisto,
    valoreSvincolo: c.valoreSvincolo,
    quotazione: c.quotazione,
    dataAcquisto: c.dataAcquisto,
    scadenza: c.scadenza,
    convocato: c.convocato,
    prestito: c.prestito,
  };
}

/** Giocatori in ordine di ruolo Mantra, poi di nome. */
const perRuolo = (x: VistaGiocatore, y: VistaGiocatore) =>
  posizioneMantra(x.contratto.giocatore) - posizioneMantra(y.contratto.giocatore) ||
  x.contratto.giocatore.nome.localeCompare(y.contratto.giocatore.nome, 'it');

/** Un giocatore nell'elenco di un selettore: nome e ruoli, a destra valore e quotazione. */
function opzioneGiocatore(g: VistaGiocatore): OpzioneSelettore {
  return { valore: String(g.contratto.id), testo: g.contratto.giocatore.nome, contenuto: <VoceGiocatore g={g} /> };
}

// ——— Scambio (§5.16, con le regole di §5.5) ———

interface Ceduto {
  contrattoId: number;
  /** Vuota: quella del contratto. */
  quotazione: string;
}

/** Crediti scritti in un campo: vuoto vuol dire zero. */
const importo = (testo: string) => (testo === '' ? 0 : Number(testo));

function SimulatoreScambio({ lega }: { lega: VistaLega }) {
  const [[a, b], setSquadre] = useState<[number, number]>([
    lega.squadre[0]?.squadra.id ?? 0,
    lega.squadre[1]?.squadra.id ?? 0,
  ]);
  const perId = useMemo(() => new Map(lega.giocatori.map((g) => [g.contratto.id, g])), [lega]);
  const [sceltiA, setDaA] = useState<Ceduto[]>([]);
  const [sceltiB, setDaB] = useState<Ceduto[]>([]);
  const [[creditiA, creditiB], setCrediti] = useState<[string, string]>(['', '']);

  // Un giocatore si cede se è della squadra e non è in prestito altrove (in prestito all'altra squadra è un riscatto).
  const cedibile = (g: VistaGiocatore, cedente: number, acquirente: number) =>
    g.contratto.fantasquadraId === cedente && (!g.inPrestito || g.listaId === acquirente);
  // Solo i giocatori ancora cedibili, se nel frattempo i dati o le squadre sono cambiati.
  const validi = (scelti: Ceduto[], cedente: number, acquirente: number) =>
    scelti.filter((c) => {
      const g = perId.get(c.contrattoId);
      return g !== undefined && cedibile(g, cedente, acquirente);
    });
  const daA = validi(sceltiA, a, b);
  const daB = validi(sceltiB, b, a);
  const cedibili = (cedente: number, acquirente: number) =>
    lega.giocatori.filter((g) => cedibile(g, cedente, acquirente)).sort(perRuolo);

  // I crediti li paga una sola squadra: quando una ne scrive, il campo dell'altra si disattiva.
  const pagamento =
    importo(creditiA) > 0
      ? { importo: importo(creditiA), pagatoDa: a }
      : importo(creditiB) > 0
        ? { importo: importo(creditiB), pagatoDa: b }
        : null;

  const squadra = (id: number) => lega.squadre.find((s) => s.squadra.id === id)?.squadra;
  const sqA = squadra(a);
  const sqB = squadra(b);
  const verso = (c: Ceduto): GiocatoreCeduto => {
    const contratto = perId.get(c.contrattoId)!.contratto;
    return {
      contratto: contrattoOperazione(contratto),
      quotazione: c.quotazione === '' ? contratto.quotazione : Number(c.quotazione),
    };
  };
  const vuoto = daA.length + daB.length === 0;
  const esito =
    sqA && sqB && !vuoto
      ? calcolaScambioDefinitivo({
          squadraA: sqA,
          squadraB: sqB,
          cedutiDaA: daA.map(verso),
          cedutiDaB: daB.map(verso),
          conguaglio: pagamento,
          data: lega.oggi,
          oggi: lega.oggi,
          fasce: lega.fasce,
        })
      : null;

  const lato = (destra: boolean) => {
    const [mia, altra] = destra ? [b, a] : [a, b];
    const ceduti = destra ? daB : daA;
    const imposta = destra ? setDaB : setDaA;
    const crediti = destra ? creditiB : creditiA;
    return (
      <LatoScambio
        lega={lega}
        squadra={mia}
        altra={altra}
        destra={destra}
        ceduti={ceduti.map((c) => ({ ...c, g: perId.get(c.contrattoId)! }))}
        cedibili={cedibili(mia, altra)}
        crediti={crediti}
        creditiBloccati={importo(destra ? creditiA : creditiB) > 0}
        onSquadra={(id) => {
          setSquadre(destra ? [a, id] : [id, b]);
          imposta([]);
        }}
        onCeduti={imposta}
        onCrediti={(v) => setCrediti(destra ? [creditiA, v] : [v, creditiB])}
      />
    );
  };

  return (
    <div className="space-y-4">
      <section
        aria-label="Scambio da simulare"
        className="grid grid-cols-2 gap-x-3 rounded-3xl bg-superficie p-4 sm:p-5"
      >
        {lato(false)}
        {lato(true)}
      </section>

      <div aria-live="polite">
        {vuoto ? (
          <p className="px-1 text-sm text-secondario">
            Aggiungi i giocatori che ogni squadra cede ed eventualmente i crediti: qui sotto vedi cosa riceve ognuna.
            Non si registra niente.
          </p>
        ) : esito && !esito.ok ? (
          <div role="alert" className="rounded-3xl bg-avviso-fondo p-5 text-sm">
            <p className="flex items-center gap-2 font-semibold text-avviso">
              <IconaAttenzione className="size-4 flex-none" />
              Lo scambio non è possibile
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {esito.errori.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        ) : esito?.ok && sqA && sqB ? (
          <RisultatoScambio lega={lega} op={operazioneSimulata(lega, a, b, esito.valore, pagamento, perId)} />
        ) : null}
      </div>
    </div>
  );
}

/** Una delle due colonne dello scambio: la squadra, i giocatori che cede e i crediti. A specchio a destra. */
function LatoScambio({
  lega,
  squadra,
  altra,
  destra,
  ceduti,
  cedibili,
  crediti,
  creditiBloccati,
  onSquadra,
  onCeduti,
  onCrediti,
}: {
  lega: VistaLega;
  squadra: number;
  altra: number;
  destra: boolean;
  ceduti: (Ceduto & { g: VistaGiocatore })[];
  /** Giocatori che la squadra può cedere, compresi quelli già scelti. */
  cedibili: VistaGiocatore[];
  crediti: string;
  creditiBloccati: boolean;
  onSquadra: (id: number) => void;
  onCeduti: (ceduti: Ceduto[]) => void;
  onCrediti: (crediti: string) => void;
}) {
  const nome = lega.nomi.get(squadra) ?? '';
  const senzaG = ceduti.map(({ contrattoId, quotazione }) => ({ contrattoId, quotazione }));
  return (
    <fieldset className={`min-w-0 ${destra ? 'border-l border-linea pl-3 text-right' : ''}`}>
      <legend className="sr-only">Cosa cede {nome}</legend>
      <Selettore
        piccolo
        etichetta="Fantasquadra"
        valore={String(squadra)}
        opzioni={lega.squadre
          .filter((s) => s.squadra.id !== altra)
          .map(({ squadra: q }) => ({ valore: String(q.id), testo: q.nome, dettaglio: `${numero(q.fm)} fm` }))}
        onCambia={(v) => onSquadra(Number(v))}
        comeTitolo
      />
      <p className="text-xs text-tenue">cede</p>

      {ceduti.length > 0 && (
        <ul className="mt-2 space-y-3">
          {ceduti.map(({ g, ...c }, i) => (
            <RigaCeduto
              key={c.contrattoId}
              g={g}
              quotazione={c.quotazione}
              destra={destra}
              onQuotazione={(quotazione) => onCeduti(senzaG.map((x, j) => (j === i ? { ...x, quotazione } : x)))}
              onTogli={() => onCeduti(senzaG.filter((_, j) => j !== i))}
            />
          ))}
        </ul>
      )}

      <div className="mt-3 space-y-2">
        <AggiungiGiocatori
          sottotitolo={`ceduti da ${nome}`}
          giocatori={cedibili}
          scelti={senzaG.map((c) => c.contrattoId)}
          // Chi era già scelto tiene la quotazione scritta; i nuovi partono da quella del contratto.
          onScegli={(ids) =>
            onCeduti(ids.map((id) => senzaG.find((c) => c.contrattoId === id) ?? { contrattoId: id, quotazione: '' }))
          }
          destra={destra}
        />
        <Conguaglio squadra={nome} crediti={crediti} onCrediti={onCrediti} bloccato={creditiBloccati} destra={destra} />
      </div>
    </fieldset>
  );
}

/** Giocatore ceduto: nome e valore, sotto ruoli e quotazione modificabile. A specchio nella colonna di destra. */
function RigaCeduto({
  g,
  quotazione,
  destra,
  onQuotazione,
  onTogli,
}: {
  g: VistaGiocatore;
  quotazione: string;
  destra: boolean;
  onQuotazione: (quotazione: string) => void;
  onTogli: () => void;
}) {
  const c = g.contratto;
  const nome = c.giocatore.nome;
  const specchio = destra ? 'flex-row-reverse' : '';
  return (
    <li>
      <div className={`flex items-center gap-1 ${specchio}`}>
        <p className={`flex min-w-0 flex-1 items-baseline gap-2 ${specchio}`}>
          <span className="min-w-0 truncate text-[15px] leading-5 font-semibold">{nome}</span>
          <span className="num flex-none text-lg leading-5 font-bold text-dato">{numero(c.valoreSvincolo)}</span>
        </p>
        <button
          type="button"
          onClick={onTogli}
          aria-label={`Togli ${nome}`}
          className="grid size-8 flex-none place-items-center rounded-full text-tenue transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
        >
          <IconaChiudi className="size-4" />
        </button>
      </div>
      <div className={`mt-1 flex items-center justify-between gap-2 ${specchio}`}>
        <RuoliMantra giocatore={c.giocatore} />
        <label className="flex flex-none items-center gap-1 text-xs text-tenue">
          <span aria-hidden="true">Q.</span>
          <span className="sr-only">Quotazione di {nome}</span>
          <input
            inputMode="numeric"
            value={quotazione}
            onChange={(e) => onQuotazione(e.target.value.replace(/\D/g, ''))}
            placeholder={String(c.quotazione)}
            className="num h-8 w-11 rounded-full bg-rialzo text-center text-base font-semibold text-testo outline-none placeholder:font-normal placeholder:text-secondario hover:bg-attivo focus-visible:outline-2 focus-visible:outline-testo"
          />
        </label>
      </div>
      {g.inPrestito && <p className="mt-1 text-xs text-tenue">riscatto dal prestito</p>}
    </li>
  );
}

/** Lo scambio calcolato come un'operazione, per mostrarlo con la stessa card delle Operazioni. */
function operazioneSimulata(
  lega: VistaLega,
  a: number,
  b: number,
  valore: Extract<ReturnType<typeof calcolaScambioDefinitivo>, { ok: true }>['valore'],
  pagamento: { importo: number; pagatoDa: number } | null,
  perId: Map<number, VistaGiocatore>,
): OperazioneApi {
  return {
    id: 0,
    tipo: 'scambio_definitivo',
    data: lega.oggi,
    stagione: '',
    fantasquadraAId: a,
    fantasquadraBId: b,
    fmImporto: pagamento?.importo ?? null,
    fmPagatoDa: pagamento?.pagatoDa ?? null,
    clausoleDettagli: null,
    etichetta: null,
    righe: valore.acquisti.map((x) => {
      const giocatore = perId.get(x.contrattoCedutoId)!.contratto.giocatore;
      return {
        giocatoreId: x.giocatoreId,
        nome: x.nome,
        ruolo: giocatore.ruolo,
        ruoli: giocatore.ruoli,
        daFantasquadraId: x.daFantasquadraId,
        aFantasquadraId: x.aFantasquadraId,
        prima: null,
        dopo: {
          fantasquadraId: x.aFantasquadraId,
          prezzoAcquisto: x.prezzo,
          valoreSvincolo: x.prezzo,
          quotazione: x.quotazione,
          dq: 0,
          fascia: x.fascia,
          scadenza: x.scadenza,
          convocato: x.convocato,
        },
        dettagli: { riscatto: x.riscatto },
      };
    }),
    numeroRighe: valore.acquisti.length,
    giocatoreIds: valore.acquisti.map((x) => x.giocatoreId),
    movimentiFm: valore.movimentiFm,
  };
}

/** Il risultato nella stessa card delle Operazioni, con il titolo «Risultato». */
function RisultatoScambio({ lega, op }: { lega: VistaLega; op: OperazioneApi }) {
  return <CardOperazione op={op} nomi={lega.nomi} titolo="Risultato" livello={2} />;
}

// ——— Valore giocatore (§5.16, con le regole di §5.4) ———

function SimulatoreValore({ lega }: { lega: VistaLega }) {
  const [squadra, setSquadra] = useState(lega.squadre[0]?.squadra.id ?? 0);
  const [contrattoId, setContrattoId] = useState(0);
  const [quotazione, setQuotazione] = useState('');

  const rosa = lega.giocatori.filter((g) => g.contratto.fantasquadraId === squadra).sort(perRuolo);
  const g = rosa.find((x) => x.contratto.id === contrattoId);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Selettore
          piccolo
          etichetta="Fantasquadra"
          valore={String(squadra)}
          opzioni={lega.squadre.map(({ squadra: q }) => ({ valore: String(q.id), testo: q.nome }))}
          onCambia={(v) => {
            setSquadra(Number(v));
            setContrattoId(0);
            setQuotazione('');
          }}
        />
        <Selettore
          piccolo
          etichetta="Giocatore"
          valore={String(contrattoId)}
          segnaposto="Giocatore"
          opzioni={rosa.map((x) => opzioneGiocatore(x))}
          onCambia={(v) => {
            setContrattoId(Number(v));
            setQuotazione('');
          }}
        />
      </div>
      <div aria-live="polite">
        {g ? (
          <RisultatoValore g={g} quotazione={quotazione} onQuotazione={setQuotazione} lega={lega} />
        ) : (
          <p className="px-1 text-sm text-secondario">
            Scegli un giocatore e prova una nuova quotazione: vedi come cambiano il suo dq e il suo valore. Non si
            registra niente.
          </p>
        )}
      </div>
    </div>
  );
}

/** Un numero che cambia: il vecchio piccolo, il nuovo grande. */
function Cambio({ prima, dopo }: { prima: string; dopo: string }) {
  if (prima === dopo) return <>{dopo}</>;
  return (
    <>
      <span className="text-base font-semibold text-tenue">{prima} → </span>
      {dopo}
    </>
  );
}

function RisultatoValore({
  g,
  quotazione,
  onQuotazione,
  lega,
}: {
  g: VistaGiocatore;
  quotazione: string;
  onQuotazione: (quotazione: string) => void;
  lega: VistaLega;
}) {
  const c = g.contratto;
  if (g.inPrestito) {
    return (
      <div className="rounded-3xl bg-avviso-fondo p-5 text-sm">
        <p className="font-semibold text-avviso">{c.giocatore.nome} è in prestito</p>
        <p className="mt-1">
          Finché il prestito dura, dq e valore restano fermi ({conSegno(c.dq)} e {numero(c.valoreSvincolo)}), qualunque
          sia la quotazione. Il prestito finisce il {data(c.prestito!.dataFine)}.
        </p>
      </div>
    );
  }
  const nuova = quotazione === '' ? c.quotazione : Number(quotazione);
  const r = simulaValore({ ...c, prezzo: c.prezzoAcquisto, inPrestito: false }, nuova, lega.fasce);
  const differenza = r.valoreSvincolo - c.valoreSvincolo;
  const variazione: ReactNode =
    differenza === 0 ? (
      <span className="text-tenue">invariato</span>
    ) : (
      <span className={`font-semibold ${differenza > 0 ? 'text-positivo' : 'text-negativo'}`}>
        {conSegno(differenza)} fm
      </span>
    );

  return (
    <BarraNumeri
      etichetta={`Nuovo valore di ${c.giocatore.nome}`}
      voci={[
        {
          etichetta: 'Quotazione',
          valore: (
            <input
              aria-label={`Nuova quotazione di ${c.giocatore.nome}`}
              inputMode="numeric"
              value={quotazione}
              onChange={(e) => onQuotazione(e.target.value.replace(/\D/g, ''))}
              placeholder={String(c.quotazione)}
              className="num h-10 w-20 rounded-full bg-rialzo text-center text-2xl font-bold outline-none placeholder:text-tenue hover:bg-attivo focus-visible:outline-2 focus-visible:outline-testo"
            />
          ),
          nota: <span className="text-tenue">oggi {numero(c.quotazione)}</span>,
        },
        { etichetta: 'Dq', valore: <Cambio prima={conSegno(c.dq)} dopo={conSegno(r.dq)} /> },
        {
          etichetta: 'Valore',
          valore: <Cambio prima={numero(c.valoreSvincolo)} dopo={numero(r.valoreSvincolo)} />,
          nota: variazione,
        },
      ]}
    />
  );
}

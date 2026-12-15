import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { useLega } from '../dati/useLega';
import { scadenzaContratto } from '../domain/date';
import { calcolaScambioDefinitivo, type GiocatoreCeduto } from '../domain/scambio';
import { RUOLI, type ContrattoOperazione } from '../domain/tipi';
import { simulaValore } from '../domain/valore';
import type { ContrattoApi } from '../shared/api';
import type { VistaGiocatore, VistaLega } from '../shared/lega';
import {
  AggiungiGiocatore,
  Campo,
  CampoNumeroRialzato,
  CampoPagamento,
  CLASSE_CAMPO,
  GiocatoreScelto,
  NESSUN_PAGAMENTO,
  pagamentoRichiesta,
  SceltaSquadra,
  type ValorePagamento,
} from '../ui/campi';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { conSegno, data, numero } from '../ui/formato';
import { IconaAttenzione, IconaGiu } from '../ui/Icone';
import { NOMI_RUOLI } from './giocatori/elenco';

const SCHEDE = [
  { id: 'scambio', etichetta: 'Scambio' },
  { id: 'valore', etichetta: 'Valore giocatore' },
] as const;

export function Simulatori() {
  const { query, lega } = useLega();
  const [params, setParams] = useSearchParams();
  const scheda = params.get('scheda') === 'valore' ? 'valore' : 'scambio';

  return (
    <div className="space-y-4">
      <TitoloPagina
        titolo="Simulatori"
        sottotitolo="Prova uno scambio o una nuova quotazione: non si registra niente."
      />

      <div role="tablist" aria-label="Simulatore" className="grid grid-cols-2 gap-1 rounded-full bg-superficie p-1">
        {SCHEDE.map((s) => {
          const scelta = s.id === scheda;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              id={`scheda-${s.id}`}
              aria-selected={scelta}
              aria-controls={`pannello-${s.id}`}
              onClick={() => setParams(s.id === 'scambio' ? {} : { scheda: s.id }, { replace: true })}
              className={`h-9 rounded-full text-sm transition-colors ${
                scelta ? 'bg-attivo font-medium text-testo' : 'text-secondario hover:text-testo'
              }`}
            >
              {s.etichetta}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id={`pannello-${scheda}`} aria-labelledby={`scheda-${scheda}`}>
        {!lega ? (
          query.isError ? (
            <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />
          ) : (
            <div aria-busy="true" aria-label="Caricamento" className="space-y-3 rounded-2xl bg-superficie p-4">
              <Barra className="h-11" />
              <Barra className="h-11" />
              <Barra className="h-24" />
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

// ——— Scambio (§5.16, con le regole di §5.5) ———

interface Ceduto {
  contrattoId: number;
  /** Vuota: quella del contratto. */
  quotazione: string;
}

function SimulatoreScambio({ lega }: { lega: VistaLega }) {
  const [[a, b], setSquadre] = useState<[number, number]>([
    lega.squadre[0]?.squadra.id ?? 0,
    lega.squadre[1]?.squadra.id ?? 0,
  ]);
  const perId = useMemo(() => new Map(lega.giocatori.map((g) => [g.contratto.id, g])), [lega]);
  const [sceltiA, setDaA] = useState<Ceduto[]>([]);
  const [sceltiB, setDaB] = useState<Ceduto[]>([]);
  // Solo i giocatori ancora sotto contratto, se nel frattempo i dati sono cambiati.
  const daA = sceltiA.filter((c) => perId.has(c.contrattoId));
  const daB = sceltiB.filter((c) => perId.has(c.contrattoId));
  const [conguaglio, setConguaglio] = useState<ValorePagamento>(NESSUN_PAGAMENTO);

  const cambiaSquadre = (nuove: [number, number]) => {
    setSquadre(nuove);
    setDaA([]);
    setDaB([]);
    setConguaglio(NESSUN_PAGAMENTO);
  };

  const squadra = (id: number) => lega.squadre.find((s) => s.squadra.id === id)?.squadra;
  const scelti = new Set([...daA, ...daB].map((c) => c.contrattoId));
  const cedibili = (cedente: number, acquirente: number) =>
    lega.giocatori.filter(
      (g) =>
        g.contratto.fantasquadraId === cedente &&
        (!g.inPrestito || g.listaId === acquirente) &&
        !scelti.has(g.contratto.id),
    );

  const pagamento = pagamentoRichiesta(conguaglio);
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
    sqA && sqB && !vuoto && pagamento !== undefined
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

  const lato = (cedente: number, acquirente: number, ceduti: Ceduto[], imposta: (c: Ceduto[]) => void) => (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm text-secondario">
        {lega.nomi.get(cedente)} cede a {lega.nomi.get(acquirente)}
      </legend>
      {ceduti.length > 0 && (
        <ul className="space-y-2">
          {ceduti.map((c, i) => {
            const g = perId.get(c.contrattoId)!;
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
                  onCambia={(quotazione) => imposta(ceduti.map((x, j) => (j === i ? { ...x, quotazione } : x)))}
                />
              </GiocatoreScelto>
            );
          })}
        </ul>
      )}
      <AggiungiGiocatore
        etichetta="Aggiungi un giocatore"
        opzioni={cedibili(cedente, acquirente)}
        onAggiungi={(g) => imposta([...ceduti, { contrattoId: g.contratto.id, quotazione: '' }])}
      />
    </fieldset>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-2xl bg-superficie p-4">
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
            <CampoPagamento
              etichetta="Conguaglio"
              squadre={[a, b]}
              valore={conguaglio}
              onCambia={setConguaglio}
              lega={lega}
            />
          </>
        )}
      </div>

      <div aria-live="polite">
        {a === b ? null : vuoto ? (
          <p className="px-1 text-sm text-secondario">
            Aggiungi i giocatori che ogni squadra cede: il prezzo dei giocatori ricevuti è la somma dei valori ceduti
            più l'eventuale conguaglio, ripartita in base alle quotazioni.
          </p>
        ) : pagamento === undefined ? (
          <p className="px-1 text-sm text-secondario">Scrivi l'importo del conguaglio.</p>
        ) : esito && !esito.ok ? (
          <div role="alert" className="rounded-2xl bg-avviso-fondo p-4 text-sm">
            <p className="flex items-center gap-2 font-medium text-avviso">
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
          <RisultatoScambio
            lega={lega}
            totali={esito.valore.totali}
            acquisti={esito.valore.acquisti}
            fm={[sqA, sqB].map((s) => ({
              id: s.id,
              prima: s.fm,
              dopo:
                s.fm +
                esito.valore.movimentiFm.filter((m) => m.fantasquadraId === s.id).reduce((t, m) => t + m.importo, 0),
            }))}
          />
        ) : null}
      </div>
    </div>
  );
}

function RisultatoScambio({
  lega,
  totali,
  acquisti,
  fm,
}: {
  lega: VistaLega;
  totali: { fantasquadraId: number; totale: number }[];
  acquisti: {
    giocatoreId: number;
    nome: string;
    contrattoCedutoId: number;
    aFantasquadraId: number;
    quotazione: number;
    prezzo: number;
    fascia: number;
    riscatto: boolean;
  }[];
  fm: { id: number; prima: number; dopo: number }[];
}) {
  const valori = new Map(lega.giocatori.map((g) => [g.contratto.id, g.contratto.valoreSvincolo]));
  return (
    <div className="space-y-3 rounded-2xl bg-superficie p-4">
      <h2 className="text-[15px] font-semibold">Risultato</h2>
      {totali.map((t) => (
        <div key={t.fantasquadraId}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs text-tenue">
              {lega.nomi.get(t.fantasquadraId)} riceve · totale <span className="num">{numero(t.totale)}</span>
            </p>
            <p className="flex-none text-xs text-tenue">valore → prezzo</p>
          </div>
          <ul className="divide-y divide-linea">
            {acquisti
              .filter((x) => x.aFantasquadraId === t.fantasquadraId)
              .map((x) => (
                <li key={x.contrattoCedutoId} className="flex min-h-11 items-center justify-between gap-3 py-1.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{x.nome}</p>
                    <p className="truncate text-xs text-tenue">
                      quotazione {x.quotazione} · fascia {x.fascia}
                      {x.riscatto && ' · riscatto dal prestito'}
                    </p>
                  </div>
                  <span className="num flex-none text-sm">
                    <span className="text-secondario">{numero(valori.get(x.contrattoCedutoId) ?? 0)} → </span>
                    <span className="font-semibold">{numero(x.prezzo)}</span>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ))}
      <ul className="space-y-1 rounded-xl bg-rialzo px-3 py-2 text-sm">
        {fm.map((s) => (
          <li key={s.id} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">FM di {lega.nomi.get(s.id)}</span>
            <span className="num flex-none">
              {s.prima === s.dopo ? (
                numero(s.prima)
              ) : (
                <>
                  <span className="text-secondario">{numero(s.prima)} → </span>
                  <span className="font-semibold">{numero(s.dopo)}</span>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-xs text-tenue">
        Calcolato con la data di oggi: i nuovi contratti scadono il {data(scadenzaContratto(lega.oggi))} e i giocatori
        ricevuti arrivano non convocati.
      </p>
    </div>
  );
}

// ——— Valore giocatore (§5.16, con le regole di §5.4) ———

function SimulatoreValore({ lega }: { lega: VistaLega }) {
  const [squadra, setSquadra] = useState(lega.squadre[0]?.squadra.id ?? 0);
  const [contrattoId, setContrattoId] = useState(0);
  const [quotazione, setQuotazione] = useState('');

  const rosa = lega.giocatori
    .filter((g) => g.contratto.fantasquadraId === squadra)
    .sort((x, y) => x.contratto.giocatore.nome.localeCompare(y.contratto.giocatore.nome, 'it'));
  const g = rosa.find((x) => x.contratto.id === contrattoId);

  return (
    <div className="space-y-4">
      <div className="space-y-4 rounded-2xl bg-superficie p-4">
        <SceltaSquadra
          etichetta="Fantasquadra"
          valore={squadra}
          lega={lega}
          onCambia={(id) => {
            setSquadra(id);
            setContrattoId(0);
          }}
        />
        <SceltaGiocatore rosa={rosa} valore={contrattoId} onCambia={setContrattoId} />
        <Campo etichetta="Nuova quotazione">
          <input
            inputMode="numeric"
            value={quotazione}
            onChange={(e) => setQuotazione(e.target.value.replace(/\D/g, ''))}
            placeholder={g ? `oggi ${g.contratto.quotazione}` : 'Per esempio 25'}
            className={`${CLASSE_CAMPO} num`}
          />
        </Campo>
      </div>
      <div aria-live="polite">
        {g ? (
          <RisultatoValore g={g} quotazione={quotazione} lega={lega} />
        ) : (
          <p className="px-1 text-sm text-secondario">
            Scegli un giocatore e scrivi una quotazione: vedi come cambiano il suo dq e il suo valore di svincolo.
          </p>
        )}
      </div>
    </div>
  );
}

function SceltaGiocatore({
  rosa,
  valore,
  onCambia,
}: {
  rosa: VistaGiocatore[];
  valore: number;
  onCambia: (contrattoId: number) => void;
}) {
  return (
    <Campo etichetta="Giocatore">
      <span className="relative block">
        <select
          value={valore}
          onChange={(e) => onCambia(Number(e.target.value))}
          className={`${CLASSE_CAMPO} appearance-none pr-10`}
        >
          <option value={0}>Scegli un giocatore…</option>
          {RUOLI.map((ruolo) => {
            const delRuolo = rosa.filter((x) => x.contratto.giocatore.ruolo === ruolo);
            if (delRuolo.length === 0) return null;
            return (
              <optgroup key={ruolo} label={NOMI_RUOLI[ruolo]}>
                {delRuolo.map((x) => (
                  <option key={x.contratto.id} value={x.contratto.id}>
                    {x.contratto.giocatore.nome} · quotazione {x.contratto.quotazione}
                  </option>
                ))}
              </optgroup>
            );
          })}
        </select>
        <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
      </span>
    </Campo>
  );
}

function RisultatoValore({ g, quotazione, lega }: { g: VistaGiocatore; quotazione: string; lega: VistaLega }) {
  const c = g.contratto;
  if (g.inPrestito) {
    return (
      <div className="rounded-2xl bg-avviso-fondo p-4 text-sm">
        <p className="font-medium text-avviso">{c.giocatore.nome} è in prestito</p>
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
  const righe: [string, string, string][] = [
    ['Quotazione', numero(c.quotazione), numero(Math.max(1, nuova))],
    ['Dq', conSegno(c.dq), conSegno(r.dq)],
    ['Valore di svincolo', numero(c.valoreSvincolo), numero(r.valoreSvincolo)],
  ];
  return (
    <div className="rounded-2xl bg-superficie p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 truncate text-[15px] font-semibold">{c.giocatore.nome}</h2>
        <span className="num flex-none text-xs text-tenue">prezzo d'acquisto {numero(c.prezzoAcquisto)}</span>
      </div>
      <dl className="mt-2 divide-y divide-linea">
        {righe.map(([voce, prima, dopo]) => (
          <div key={voce} className="flex min-h-11 items-center justify-between gap-3">
            <dt className="text-sm text-secondario">{voce}</dt>
            <dd className="num text-sm">
              {prima === dopo ? (
                prima
              ) : (
                <>
                  <span className="text-secondario">{prima} → </span>
                  <span className="font-semibold">{dopo}</span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
      <p
        className={`num mt-3 text-sm font-medium ${differenza > 0 ? 'text-positivo' : differenza < 0 ? 'text-negativo' : 'text-secondario'}`}
      >
        {differenza === 0 ? 'Il valore non cambia.' : `${conSegno(differenza)} FM di valore`}
      </p>
    </div>
  );
}

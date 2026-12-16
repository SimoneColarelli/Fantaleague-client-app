import { useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { queryOperazioni } from '../dati/query';
import { useLega } from '../dati/useLega';
import type { OperazioneApi, TipoOperazione } from '../shared/api';
import type { VistaLega } from '../shared/lega';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { CampoRicerca, semplice } from '../ui/filtri';
import { numero, plurale } from '../ui/formato';
import { CardOperazione, NOMI_TIPI } from '../ui/operazioni';
import { Selettore } from '../ui/Selettore';
import { SchedaGiocatore, useGiocatoreAperto } from './giocatori/SchedaGiocatore';

const MESI = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** "2026-12" → "Dicembre 2026". */
function nomeMese(chiave: string): string {
  const testo = MESI.format(new Date(`${chiave}-01T00:00:00Z`));
  return testo.charAt(0).toUpperCase() + testo.slice(1);
}

/** "2026-27" → "Stagione 2026-27", come nell'intestazione. */
const nomeStagione = (stagione: string) => `Stagione ${stagione}`;

function coinvolgeSquadra(op: OperazioneApi, id: number): boolean {
  return (
    op.fantasquadraAId === id ||
    op.fantasquadraBId === id ||
    op.movimentiFm.some((m) => m.fantasquadraId === id) ||
    (op.righe ?? []).some((r) => r.daFantasquadraId === id || r.aFantasquadraId === id)
  );
}

/**
 * Cerca un giocatore nelle righe; per le operazioni con molte righe (che
 * arrivano senza) usa gli id e i nomi dei giocatori sotto contratto.
 */
function coinvolgeGiocatore(op: OperazioneApi, testo: string, nomi: Map<number, string>): boolean {
  if (op.righe) return op.righe.some((r) => r.nome && semplice(r.nome).includes(testo));
  return op.giocatoreIds.some((id) => {
    const nome = nomi.get(id);
    return nome !== undefined && semplice(nome).includes(testo);
  });
}

export function Operazioni() {
  const { lega, query: queryLega } = useLega();
  const [params, setParams] = useSearchParams();
  const giocatore = useGiocatoreAperto();

  const stagioneRichiesta = params.get('stagione');
  const query = useQuery(queryOperazioni(stagioneRichiesta));

  const cerca = params.get('q') ?? '';
  const cercaDifferita = useDeferredValue(cerca);
  const squadra = Number(params.get('squadra')) || 0;
  const tipo = (params.get('tipo') ?? '') as TipoOperazione | '';

  const imposta = (chiave: string, valore: string) =>
    setParams(
      (p) => {
        const nuovi = new URLSearchParams(p);
        if (valore) nuovi.set(chiave, valore);
        else nuovi.delete(chiave);
        return nuovi;
      },
      { replace: true },
    );

  const nomiGiocatori = useMemo(
    () => new Map((lega?.giocatori ?? []).map((g) => [g.contratto.giocatore.id, g.contratto.giocatore.nome])),
    [lega],
  );

  const operazioni = query.data?.operazioni;
  const filtrate = useMemo(() => {
    if (!operazioni) return [];
    const testo = semplice(cercaDifferita.trim());
    return operazioni.filter(
      (op) =>
        (!tipo || op.tipo === tipo) &&
        (!squadra || coinvolgeSquadra(op, squadra)) &&
        (!testo || coinvolgeGiocatore(op, testo, nomiGiocatori)),
    );
  }, [operazioni, tipo, squadra, cercaDifferita, nomiGiocatori]);

  const perMese = useMemo(() => {
    const gruppi = new Map<string, OperazioneApi[]>();
    for (const op of filtrate) {
      const mese = op.data.slice(0, 7);
      gruppi.set(mese, [...(gruppi.get(mese) ?? []), op]);
    }
    return [...gruppi];
  }, [filtrate]);

  const titolo = <TitoloPagina titolo="Operazioni" />;

  if (!query.data || !lega) {
    const errore = query.error ?? queryLega.error;
    return (
      <div className="space-y-5">
        {titolo}
        {errore ? (
          <BloccoErrore
            messaggio={messaggioErrore(errore)}
            onRiprova={() => {
              void query.refetch();
              void queryLega.refetch();
            }}
          />
        ) : (
          <div aria-busy="true" aria-label="Caricamento delle operazioni" className="space-y-3">
            <div className="h-14 rounded-full bg-superficie lg:max-w-sm" />
            {Array.from({ length: 3 }, (_, i) => (
              <Barra key={i} className="h-40 rounded-3xl" />
            ))}
          </div>
        )}
      </div>
    );
  }

  const { stagione, stagioni } = query.data;
  const tipiPresenti = [...new Set(query.data.operazioni.map((op) => op.tipo))].sort((a, b) =>
    NOMI_TIPI[a].localeCompare(NOMI_TIPI[b], 'it'),
  );
  const filtriAttivi = Boolean(cerca || squadra || tipo);
  const totale = query.data.operazioni.length;

  return (
    <div>
      {titolo}

      {/* La stagione è il contesto della pagina: selettore grande, come «Campionato 26/27» in Leghe. */}
      <Selettore
        etichetta="Stagione"
        valore={stagione ?? ''}
        onCambia={(v) => imposta('stagione', v === stagioni[0] ? '' : v)}
        opzioni={
          stagioni.length > 0
            ? stagioni.map((s) => ({ valore: s, testo: nomeStagione(s) }))
            : [{ valore: '', testo: 'Nessuna stagione' }]
        }
        className="mt-5 lg:max-w-sm"
      />

      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
        <CampoRicerca
          etichetta="Cerca un giocatore"
          valore={cerca}
          onCambia={(v) => imposta('q', v)}
          segnaposto="Cerca un giocatore"
          className="col-span-2 md:col-span-1"
        />
        <Selettore
          piccolo
          etichetta="Fantasquadra"
          valore={String(squadra || '')}
          onCambia={(v) => imposta('squadra', v)}
          opzioni={[
            { valore: '', testo: 'Tutte le squadre' },
            ...lega.squadre.map(({ squadra: q }) => ({ valore: String(q.id), testo: q.nome })),
          ]}
        />
        <Selettore
          piccolo
          etichetta="Tipo di operazione"
          valore={tipo}
          onCambia={(v) => imposta('tipo', v)}
          opzioni={[
            { valore: '', testo: 'Tutti i tipi' },
            ...tipiPresenti.map((t) => ({ valore: t, testo: NOMI_TIPI[t] })),
          ]}
        />
      </div>

      {totale > 0 && (
        <div className="mt-4 flex min-h-8 items-center justify-between gap-3">
          <p className="num text-[13px] text-tenue" aria-live="polite">
            {filtriAttivi
              ? `${numero(filtrate.length)} di ${plurale(totale, 'operazione', 'operazioni')}`
              : plurale(totale, 'operazione', 'operazioni')}
          </p>
          {filtriAttivi && (
            <button
              type="button"
              onClick={() =>
                setParams(new URLSearchParams(stagioneRichiesta ? { stagione: stagioneRichiesta } : {}), {
                  replace: true,
                })
              }
              className="-mr-3 h-8 rounded-full px-3 text-sm font-medium text-dato hover:bg-rialzo"
            >
              Azzera i filtri
            </button>
          )}
        </div>
      )}

      {totale === 0 ? (
        <Vuoto testo="Nessuna operazione registrata in questa stagione." />
      ) : filtrate.length === 0 ? (
        <Vuoto testo="Nessuna operazione con questi filtri." />
      ) : (
        <div className="mt-2 space-y-8">
          {perMese.map(([mese, ops]) => (
            <ElencoMese key={mese} titolo={nomeMese(mese)} operazioni={ops} lega={lega} onApri={giocatore.apri} />
          ))}
        </div>
      )}

      <SchedaGiocatore lega={lega} id={giocatore.id} onChiudi={giocatore.chiudi} />
    </div>
  );
}

function ElencoMese({
  titolo,
  operazioni,
  lega,
  onApri,
}: {
  titolo: string;
  operazioni: OperazioneApi[];
  lega: VistaLega;
  onApri: (giocatoreId: number) => void;
}) {
  const aperti = new Set(lega.giocatori.map((g) => g.contratto.giocatore.id));
  return (
    <section aria-label={titolo}>
      <h2 className="mb-3 text-lg font-semibold">{titolo}</h2>
      <ul className="grid gap-4 lg:grid-cols-2">
        {operazioni.map((op) => (
          <li key={op.id}>
            <CardOperazione op={op} nomi={lega.nomi} onApriGiocatore={onApri} apribile={(id) => aperti.has(id)} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Vuoto({ testo }: { testo: string }) {
  return <p className="mt-4 rounded-3xl bg-superficie px-5 py-8 text-center text-sm text-secondario">{testo}</p>;
}

import { useDeferredValue, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { useLega } from '../dati/useLega';
import { annoFineStagione, dataNelFuso } from '../domain/date';
import { scadeNellaStagione } from '../domain/scadenze';
import type { DataIso } from '../domain/tipi';
import type { VistaGiocatore } from '../shared/lega';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { CampoRicerca, semplice } from '../ui/filtri';
import { numero } from '../ui/formato';
import { CerchioRuolo, NOMI_MANTRA, ORDINE_MANTRA, ruoliDi } from '../ui/RuoliMantra';
import { Segmenti } from '../ui/Segmenti';
import { Selettore } from '../ui/Selettore';
import { ListaGiocatori, type Ordine } from './giocatori/ListaGiocatori';
import { SchedaGiocatore, useGiocatoreAperto } from './giocatori/SchedaGiocatore';

type Filtro = 'tutti' | 'in_scadenza' | 'in_prestito';

const FILTRI: { valore: Filtro; testo: string }[] = [
  { valore: 'tutti', testo: 'Tutti' },
  { valore: 'in_scadenza', testo: 'In scadenza' },
  { valore: 'in_prestito', testo: 'In prestito' },
];

const ORDINI: Ordine[] = ['valore', 'ruolo', 'quotazione', 'acquisto', 'dq'];

/** «In scadenza»: il contratto scade alla fine della stagione in corso. */
function passaFiltro(g: VistaGiocatore, filtro: Filtro, oggi: DataIso): boolean {
  if (filtro === 'in_scadenza') return scadeNellaStagione(g.contratto.scadenza, oggi);
  if (filtro === 'in_prestito') return g.inPrestito;
  return true;
}

export function Giocatori() {
  const { query, lega } = useLega();
  const [params, setParams] = useSearchParams();
  const giocatore = useGiocatoreAperto();
  const oggi = dataNelFuso(new Date());

  const cerca = params.get('q') ?? '';
  const cercaDifferita = useDeferredValue(cerca);
  const squadra = Number(params.get('squadra')) || 0;
  const ruolo = ORDINE_MANTRA.find((r) => r === params.get('ruolo')) ?? '';
  const filtro = FILTRI.find((f) => f.valore === params.get('filtro'))?.valore ?? 'tutti';
  const ordine = ORDINI.find((o) => o === params.get('ordina')) ?? 'valore';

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

  const righe = useMemo(() => {
    if (!lega) return [];
    const testo = semplice(cercaDifferita.trim());
    return lega.giocatori.filter((g) => {
      const c = g.contratto;
      if (!passaFiltro(g, filtro, oggi)) return false;
      if (squadra && c.fantasquadraId !== squadra && g.listaId !== squadra) return false;
      if (ruolo && !ruoliDi(c.giocatore).includes(ruolo)) return false;
      if (testo && !semplice(`${c.giocatore.nome} ${c.giocatore.squadraSerieA}`).includes(testo)) return false;
      return true;
    });
  }, [lega, cercaDifferita, filtro, oggi, squadra, ruolo]);

  if (!lega) {
    return (
      <div className="space-y-5">
        <TitoloPagina titolo="Giocatori" />
        {query.isError ? (
          <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />
        ) : (
          <div aria-busy="true" aria-label="Caricamento dei giocatori" className="space-y-3">
            <div className="h-11 rounded-full bg-superficie" />
            <div className="h-11 rounded-full bg-superficie" />
            {Array.from({ length: 6 }, (_, i) => (
              <Barra key={i} className="h-14" />
            ))}
          </div>
        )}
      </div>
    );
  }

  const filtriAttivi = cerca || squadra || ruolo || filtro !== 'tutti';

  return (
    <div>
      <TitoloPagina titolo="Giocatori" />

      <div className="mt-5 grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
        <CampoRicerca
          etichetta="Cerca un giocatore o una squadra di Serie A"
          valore={cerca}
          onCambia={(v) => imposta('q', v)}
          segnaposto="Cerca giocatore o squadra di Serie A"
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
          etichetta="Ruolo"
          valore={ruolo}
          onCambia={(v) => imposta('ruolo', v)}
          opzioni={[
            { valore: '', testo: 'Tutti i ruoli' },
            ...ORDINE_MANTRA.map((r) => ({ valore: r, testo: NOMI_MANTRA[r], prima: <CerchioRuolo ruolo={r} /> })),
          ]}
        />
      </div>

      <Segmenti
        etichetta="Mostra"
        valore={filtro}
        opzioni={FILTRI}
        onCambia={(v) => imposta('filtro', v === 'tutti' ? '' : v)}
        className="mt-3 md:max-w-md"
      />

      <div className="mt-4 flex min-h-8 items-center justify-between gap-3">
        <p className="num text-[13px] text-tenue" aria-live="polite">
          {righe.length === lega.giocatori.length
            ? `${numero(righe.length)} giocatori`
            : `${numero(righe.length)} di ${numero(lega.giocatori.length)} giocatori`}
          {filtro === 'in_scadenza' && ` · contratti in scadenza il 30/06/${annoFineStagione(oggi)}`}
        </p>
        {filtriAttivi && (
          <button
            type="button"
            onClick={() =>
              setParams(new URLSearchParams(ordine === 'valore' ? '' : `ordina=${ordine}`), { replace: true })
            }
            className="-mr-3 h-8 rounded-full px-3 text-sm font-medium text-dato hover:bg-rialzo"
          >
            Azzera i filtri
          </button>
        )}
      </div>

      {righe.length > 0 ? (
        <ListaGiocatori
          voci={righe}
          lega={lega}
          etichetta="Giocatori"
          onApri={giocatore.apri}
          ordine={ordine}
          onOrdina={(o) => imposta('ordina', o === 'valore' ? '' : o)}
        />
      ) : (
        <p className="mt-2 rounded-3xl bg-superficie px-5 py-4 text-sm text-secondario">
          Nessun giocatore con questi filtri.
        </p>
      )}

      <SchedaGiocatore lega={lega} id={giocatore.id} onChiudi={giocatore.chiudi} />
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../../dati/api';
import { queryStorico } from '../../dati/query';
import type { TipoOperazione, VoceStoricoApi } from '../../shared/api';
import type { VistaGiocatore, VistaLega } from '../../shared/lega';
import { Barra, BloccoErrore } from '../../ui/comuni';
import { conSegno, data, numero } from '../../ui/formato';
import { IconaChiudi } from '../../ui/Icone';
import { NOME_RUOLO, PillolaStato, ruoliMantra } from './elenco';

/** Giocatore aperto nel pannello, nel parametro `g` dell'indirizzo. */
export function useGiocatoreAperto() {
  const [params, setParams] = useSearchParams();
  const id = Number(params.get('g')) || null;
  const apri = (giocatoreId: number) =>
    setParams((p) => {
      const nuovi = new URLSearchParams(p);
      nuovi.set('g', String(giocatoreId));
      return nuovi;
    });
  const chiudi = () =>
    setParams(
      (p) => {
        const nuovi = new URLSearchParams(p);
        nuovi.delete('g');
        return nuovi;
      },
      { replace: true },
    );
  return { id, apri, chiudi };
}

const TIPI: Record<TipoOperazione, string> = {
  asta: 'Asta',
  scambio_definitivo: 'Scambio definitivo',
  scambio_prestiti: 'Scambio di prestiti',
  svincolo: 'Svincolo',
  prolungamento: 'Prolungamento del contratto',
  fine_prestito: 'Fine del prestito',
  movimento_fm: 'Movimento FM',
  scadenze_contratti: 'Scadenza del contratto',
  aggiornamento_totale: 'Aggiornamento dei valori',
  aggiornamento_quotazioni: 'Aggiornamento delle quotazioni',
  aggiornamento_serie_a: 'Aggiornamento della Serie A',
};

/** Pannello con tutti i dati di un giocatore e il suo storico. */
export function SchedaGiocatore({
  lega,
  id,
  onChiudi,
}: {
  lega: VistaLega;
  id: number | null;
  onChiudi: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const g = id === null ? undefined : lega.giocatori.find((x) => x.contratto.giocatore.id === id);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo) return;
    if (g && !dialogo.open) dialogo.showModal();
    if (!g && dialogo.open) dialogo.close();
  }, [g]);

  return (
    <dialog
      ref={ref}
      className="pannello"
      aria-labelledby="titolo-giocatore"
      onClose={onChiudi}
      onClick={(e) => {
        // Un clic fuori dal pannello (sullo sfondo) lo chiude.
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
    >
      {g && <Contenuto g={g} lega={lega} onChiudi={() => ref.current?.close()} />}
    </dialog>
  );
}

function Contenuto({ g, lega, onChiudi }: { g: VistaGiocatore; lega: VistaLega; onChiudi: () => void }) {
  const c = g.contratto;
  const lista = lega.nomi.get(g.listaId);
  const stato =
    g.stato === 'fuori_serie_a'
      ? 'Fuori dalla Serie A: non conta né in rosa né tra i convocati.'
      : g.stato === 'convocato'
        ? `Convocato nella lista di ${lista}.`
        : `Non convocato nella lista di ${lista}.`;

  const righe: [string, ReactNode][] = [
    ['Fantasquadra', lega.nomi.get(c.fantasquadraId)],
    ...(g.inPrestito && c.prestito
      ? ([['In prestito a', `${lista}, fino al ${data(c.prestito.dataFine)}`]] as [string, ReactNode][])
      : []),
    ['Acquistato il', data(c.dataAcquisto)],
    ["Prezzo d'acquisto", numero(c.prezzoAcquisto)],
    ['Fascia', c.fascia],
    ['Quotazione', numero(c.quotazione)],
    ['Dq', conSegno(c.dq)],
    ['Scadenza del contratto', data(c.scadenza)],
    ['Prolungamento', c.prolungato ? 'Già prolungato' : c.prolungabile ? 'Possibile' : 'Non possibile'],
  ];

  return (
    <div className="flex max-h-[inherit] flex-col lg:h-full">
      <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 flex-none rounded-full bg-controllo lg:hidden" />
      <header className="flex flex-none items-start gap-3 px-5 pt-3 pb-4 lg:pt-6">
        <div className="min-w-0 flex-1">
          <h2 id="titolo-giocatore" className="text-xl leading-7 font-semibold tracking-tight">
            {c.giocatore.nome}
          </h2>
          <p className="mt-0.5 text-sm text-secondario">
            {NOME_RUOLO[c.giocatore.ruolo]} · {ruoliMantra(g)} · {c.giocatore.squadraSerieA}
          </p>
        </div>
        <button
          type="button"
          onClick={onChiudi}
          aria-label="Chiudi"
          className="-mr-2 grid size-10 flex-none place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
        >
          <IconaChiudi className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-sm text-secondario">Valore di svincolo</p>
            <p className="num text-[32px] leading-10 font-semibold tracking-tight">{numero(c.valoreSvincolo)}</p>
          </div>
          <div className="pb-2">
            <PillolaStato g={g} />
          </div>
        </div>
        <p className="mt-1 text-sm text-secondario">{stato}</p>

        <dl className="mt-5 rounded-xl bg-rialzo px-4">
          {righe.map(([etichetta, valore]) => (
            <div key={etichetta} className="flex min-h-10 items-center justify-between gap-4 border-t border-attivo py-2 first:border-t-0">
              <dt className="text-sm text-secondario">{etichetta}</dt>
              <dd className="num text-right text-sm">{valore}</dd>
            </div>
          ))}
        </dl>

        <Storico g={g} lega={lega} />
      </div>
    </div>
  );
}

function Storico({ g, lega }: { g: VistaGiocatore; lega: VistaLega }) {
  const storico = useQuery(queryStorico(g.contratto.giocatore.id));

  let corpo: ReactNode;
  if (storico.data) {
    corpo =
      storico.data.voci.length === 0 ? (
        <p className="mt-2 text-sm text-secondario">
          Nessuna operazione dopo l'acquisto del {data(g.contratto.dataAcquisto)}.
        </p>
      ) : (
        <ol className="mt-1">
          {[...storico.data.voci].reverse().map((v) => (
            <VoceStorico key={v.operazioneId} v={v} lega={lega} />
          ))}
        </ol>
      );
  } else if (storico.isError) {
    corpo = (
      <div className="mt-2">
        <BloccoErrore messaggio={messaggioErrore(storico.error)} onRiprova={() => void storico.refetch()} />
      </div>
    );
  } else {
    corpo = (
      <div className="mt-3 space-y-3" aria-label="Caricamento dello storico">
        <Barra className="h-5 w-2/3" />
        <Barra className="h-4 w-1/2" />
      </div>
    );
  }

  return (
    <section className="mt-7" aria-labelledby="titolo-storico">
      <h3 id="titolo-storico" className="text-base font-semibold">
        Storico delle operazioni
      </h3>
      {corpo}
    </section>
  );
}

function VoceStorico({ v, lega }: { v: VoceStoricoApi; lega: VistaLega }) {
  const da = v.daFantasquadraId ? lega.nomi.get(v.daFantasquadraId) : undefined;
  const a = v.aFantasquadraId ? lega.nomi.get(v.aFantasquadraId) : undefined;
  const passaggio = da && a ? `${da} → ${a}` : (a ?? da);

  const cambi: string[] = [];
  if (v.prima && v.dopo) {
    const voci: [string, number, number][] = [
      ['prezzo', v.prima.prezzoAcquisto, v.dopo.prezzoAcquisto],
      ['valore', v.prima.valoreSvincolo, v.dopo.valoreSvincolo],
      ['quotazione', v.prima.quotazione, v.dopo.quotazione],
      ['dq', v.prima.dq, v.dopo.dq],
    ];
    for (const [nome, prima, dopo] of voci) {
      if (prima !== dopo) cambi.push(`${nome} ${numero(prima)} → ${numero(dopo)}`);
    }
    if (v.prima.scadenza !== v.dopo.scadenza) cambi.push(`scadenza ${data(v.prima.scadenza)} → ${data(v.dopo.scadenza)}`);
  }

  return (
    <li className="border-t border-linea py-3 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">{TIPI[v.tipo]}</p>
        <p className="num flex-none text-xs text-tenue">{data(v.data)}</p>
      </div>
      {passaggio && <p className="mt-0.5 text-sm text-secondario">{passaggio}</p>}
      {cambi.length > 0 && <p className="num mt-0.5 text-[13px] text-tenue">{cambi.join(' · ')}</p>}
      {v.clausoleDettagli && <p className="mt-1 text-[13px] text-secondario">{v.clausoleDettagli}</p>}
    </li>
  );
}

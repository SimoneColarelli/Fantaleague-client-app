import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../../dati/api';
import { queryStorico } from '../../dati/query';
import type { VoceStoricoApi } from '../../shared/api';
import type { VistaGiocatore, VistaLega } from '../../shared/lega';
import { Barra, BloccoErrore } from '../../ui/comuni';
import { conSegno, data, numero } from '../../ui/formato';
import { IconaChiudi } from '../../ui/Icone';
import { cambiAnagrafica, isAggiornamento, NOMI_TIPI } from '../../ui/operazioni';
import { BarraNumeri, InFm } from '../../ui/BarraNumeri';
import { RuoliMantra } from '../../ui/RuoliMantra';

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
  const convocazione =
    g.stato === 'fuori_serie_a' ? 'Fuori Serie A' : g.stato === 'convocato' ? 'Convocato' : 'Non convocato';

  const righe: [string, ReactNode][] = [
    ['Fantasquadra', lega.nomi.get(c.fantasquadraId)],
    ...(g.inPrestito && c.prestito
      ? ([['In prestito a', `${lista}, fino al ${data(c.prestito.dataFine)}`]] as [string, ReactNode][])
      : []),
    ['Convocazione', convocazione],
    ['Acquistato il', data(c.dataAcquisto)],
    ["Prezzo d'acquisto", numero(c.prezzoAcquisto)],
    ['Fascia', c.fascia],
    ['Scadenza del contratto', data(c.scadenza)],
    ['Prolungamento', c.prolungato ? 'Già prolungato' : c.prolungabile ? 'Possibile' : 'Non possibile'],
  ];

  return (
    <div className="flex max-h-[inherit] flex-col lg:h-full">
      <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 flex-none rounded-full bg-controllo lg:hidden" />
      {/* Nome, squadra e ruoli al centro; la X sta nell'angolo, fuori dal centro. */}
      <header className="relative flex-none px-14 pt-4 pb-7 text-center lg:pt-8">
        <h2 id="titolo-giocatore" className="text-2xl leading-8 font-bold tracking-tight">
          {c.giocatore.nome}
        </h2>
        <p className="mt-0.5 text-sm text-tenue">
          {c.giocatore.squadraSerieA}
          {g.stato === 'fuori_serie_a' && <span className="text-avviso"> · Fuori Serie A</span>}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <RuoliMantra giocatore={c.giocatore} />
          {g.inPrestito && (
            <span className="h-5 rounded-full bg-rialzo px-2 text-[11px] leading-5 font-medium text-secondario">
              In prestito a {lista}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onChiudi}
          aria-label="Chiudi"
          className="absolute top-2 right-3 grid size-10 place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo lg:top-4"
        >
          <IconaChiudi className="size-5" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <BarraNumeri
          etichetta="Valori del contratto"
          sfondo="bg-rialzo"
          voci={[
            { etichetta: 'Valore', valore: <InFm valore={c.valoreSvincolo} /> },
            { etichetta: 'Quotazione', valore: <InFm valore={c.quotazione} /> },
            { etichetta: 'Dq', valore: conSegno(c.dq) },
          ]}
        />

        <dl className="mt-4 rounded-3xl bg-rialzo px-5 py-1">
          {righe.map(([etichetta, valore]) => (
            <div
              key={etichetta}
              className="flex min-h-11 items-center justify-between gap-4 border-t border-attivo py-2 first:border-t-0"
            >
              <dt className="flex-none text-sm text-secondario">{etichetta}</dt>
              <dd className="num min-w-0 text-right text-sm font-medium">{valore}</dd>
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
  // Un aggiornamento dal listone non sposta il giocatore: niente squadre.
  const passaggio = isAggiornamento(v.tipo) ? undefined : da && a ? `${da} → ${a}` : (a ?? da);

  const cambi: string[] = [];
  if (v.prima && v.dopo) {
    const voci: [string, number, number, (n: number) => string][] = [
      ['prezzo', v.prima.prezzoAcquisto, v.dopo.prezzoAcquisto, numero],
      ['valore', v.prima.valoreSvincolo, v.dopo.valoreSvincolo, numero],
      ['quotazione', v.prima.quotazione, v.dopo.quotazione, numero],
      ['dq', v.prima.dq, v.dopo.dq, conSegno],
    ];
    for (const [nome, prima, dopo, formato] of voci) {
      if (prima !== dopo) cambi.push(`${nome} ${formato(prima)} → ${formato(dopo)}`);
    }
    if (v.prima.scadenza !== v.dopo.scadenza) cambi.push(`scadenza ${data(v.prima.scadenza)} → ${data(v.dopo.scadenza)}`);
  }
  cambi.push(...cambiAnagrafica(v.dettagli));

  return (
    <li className="border-t border-linea py-3 first:border-t-0">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium">{NOMI_TIPI[v.tipo]}</p>
        <p className="num flex-none text-xs text-tenue">{data(v.data)}</p>
      </div>
      {passaggio && <p className="mt-0.5 text-sm text-secondario">{passaggio}</p>}
      {cambi.length > 0 && <p className="num mt-0.5 text-[13px] text-tenue">{cambi.join(' · ')}</p>}
      {v.clausoleDettagli && <p className="mt-1 text-[13px] text-secondario">{v.clausoleDettagli}</p>}
    </li>
  );
}

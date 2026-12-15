import { useDeferredValue, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { useLega } from '../dati/useLega';
import type { Ruolo } from '../domain/tipi';
import type { VistaGiocatore } from '../shared/lega';
import { Barra, BloccoErrore, StatoDati, TitoloPagina } from '../ui/comuni';
import { numero } from '../ui/formato';
import { IconaCerca, IconaChiudi, IconaGiu } from '../ui/Icone';
import { useSchermoMedio } from '../ui/useSchermo';
import { NOMI_RUOLI, RigheGiocatori, TabellaGiocatori } from './giocatori/elenco';
import { SchedaGiocatore, useGiocatoreAperto } from './giocatori/SchedaGiocatore';

type FiltroStato = 'tutti' | 'convocato' | 'non_convocato' | 'in_prestito' | 'fuori_serie_a';

const STATI: { id: FiltroStato; etichetta: string }[] = [
  { id: 'tutti', etichetta: 'Tutti' },
  { id: 'convocato', etichetta: 'Convocati' },
  { id: 'non_convocato', etichetta: 'Non convocati' },
  { id: 'in_prestito', etichetta: 'In prestito' },
  { id: 'fuori_serie_a', etichetta: 'Fuori Serie A' },
];

const ORDINI = {
  valore: 'Valore più alto',
  nome: 'Nome',
  quotazione: 'Quotazione più alta',
  dq: 'Dq più alto',
  acquisto: 'Acquisto più recente',
  scadenza: 'Scadenza più vicina',
} as const;
type Ordine = keyof typeof ORDINI;

function perNome(a: VistaGiocatore, b: VistaGiocatore) {
  return a.contratto.giocatore.nome.localeCompare(b.contratto.giocatore.nome, 'it');
}

const CONFRONTI: Record<Ordine, (a: VistaGiocatore, b: VistaGiocatore) => number> = {
  valore: (a, b) => b.contratto.valoreSvincolo - a.contratto.valoreSvincolo || perNome(a, b),
  nome: perNome,
  quotazione: (a, b) => b.contratto.quotazione - a.contratto.quotazione || perNome(a, b),
  dq: (a, b) => b.contratto.dq - a.contratto.dq || perNome(a, b),
  acquisto: (a, b) => b.contratto.dataAcquisto.localeCompare(a.contratto.dataAcquisto) || perNome(a, b),
  scadenza: (a, b) => a.contratto.scadenza.localeCompare(b.contratto.scadenza) || perNome(a, b),
};

function haStato(g: VistaGiocatore, stato: FiltroStato): boolean {
  if (stato === 'tutti') return true;
  if (stato === 'in_prestito') return g.inPrestito;
  return g.stato === stato;
}

/** Testo confrontabile senza maiuscole né accenti. */
function semplice(testo: string): string {
  return testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const SELECT =
  'h-10 w-full min-w-0 appearance-none truncate rounded-full bg-superficie pr-9 pl-4 text-sm text-testo transition-colors hover:bg-rialzo';

function Selezione({
  etichetta,
  valore,
  onCambia,
  opzioni,
  className = '',
}: {
  etichetta: string;
  valore: string;
  onCambia: (valore: string) => void;
  opzioni: [string, string][];
  className?: string;
}) {
  return (
    <label className={`relative block min-w-0 ${className}`}>
      <span className="sr-only">{etichetta}</span>
      <select value={valore} onChange={(e) => onCambia(e.target.value)} className={SELECT}>
        {opzioni.map(([v, testo]) => (
          <option key={v} value={v}>
            {testo}
          </option>
        ))}
      </select>
      <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
    </label>
  );
}

export function Giocatori() {
  const { query, lega } = useLega();
  const [params, setParams] = useSearchParams();
  const giocatore = useGiocatoreAperto();
  const schermoMedio = useSchermoMedio();

  const cerca = params.get('q') ?? '';
  const cercaDifferita = useDeferredValue(cerca);
  const squadra = Number(params.get('squadra')) || 0;
  const ruolo = (['P', 'D', 'C', 'A'] as const).find((r) => r === params.get('ruolo')) ?? '';
  const stato = STATI.find((s) => s.id === params.get('stato'))?.id ?? 'tutti';
  const ordine: Ordine = (Object.keys(ORDINI) as Ordine[]).find((o) => o === params.get('ordina')) ?? 'valore';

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

  // Prima tutti i filtri tranne lo stato: i conteggi degli stati seguono gli altri filtri.
  const filtrati = useMemo(() => {
    if (!lega) return [];
    const testo = semplice(cercaDifferita.trim());
    return lega.giocatori.filter((g) => {
      const c = g.contratto;
      if (squadra && c.fantasquadraId !== squadra && g.listaId !== squadra) return false;
      if (ruolo && c.giocatore.ruolo !== ruolo) return false;
      if (testo && !semplice(`${c.giocatore.nome} ${c.giocatore.squadraSerieA}`).includes(testo)) return false;
      return true;
    });
  }, [lega, cercaDifferita, squadra, ruolo]);

  const conteggi = useMemo(
    () => Object.fromEntries(STATI.map((s) => [s.id, filtrati.filter((g) => haStato(g, s.id)).length])),
    [filtrati],
  );

  const righe = useMemo(
    () => filtrati.filter((g) => haStato(g, stato)).sort(CONFRONTI[ordine]),
    [filtrati, stato, ordine],
  );

  if (!lega) {
    return (
      <div className="space-y-5">
        <TitoloPagina titolo="Giocatori" azioni={<StatoDati />} />
        {query.isError ? (
          <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />
        ) : (
          <div aria-busy="true" aria-label="Caricamento dei giocatori" className="space-y-3 rounded-2xl bg-superficie p-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Barra key={i} className="h-10" />
            ))}
          </div>
        )}
      </div>
    );
  }

  const filtriAttivi = cerca || squadra || ruolo || stato !== 'tutti';
  const Elenco = schermoMedio ? TabellaGiocatori : RigheGiocatori;

  return (
    <div className="space-y-4">
      <TitoloPagina
        titolo="Giocatori"
        sottotitolo={`${numero(lega.giocatori.length)} giocatori sotto contratto in ${lega.squadre.length} fantasquadre`}
        azioni={<StatoDati />}
      />

      <div
        role="group"
        aria-label="Stato"
        className="senza-barra -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:grid md:grid-cols-5 md:px-0"
      >
        {STATI.map((s) => {
          const scelto = s.id === stato;
          return (
            <button
              key={s.id}
              type="button"
              aria-pressed={scelto}
              onClick={() => imposta('stato', s.id === 'tutti' ? '' : s.id)}
              className={`flex h-9 flex-none items-center gap-2 rounded-full px-3.5 text-sm whitespace-nowrap transition-colors md:h-[61px] md:flex-col md:items-start md:justify-center md:gap-0.5 md:rounded-xl md:px-3 ${
                scelto
                  ? 'bg-attivo text-testo ring-[1.5px] ring-testo ring-inset'
                  : 'bg-superficie text-secondario hover:bg-rialzo'
              }`}
            >
              <span className="md:text-[13px]">{s.etichetta}</span>
              <span className="num text-testo md:text-base md:font-semibold">
                {numero(conteggi[s.id] ?? 0)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))]">
        <label className="relative col-span-2 block md:col-span-1">
          <span className="sr-only">Cerca un giocatore o una squadra di Serie A</span>
          <IconaCerca className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-secondario" />
          <input
            type="search"
            value={cerca}
            onChange={(e) => imposta('q', e.target.value)}
            placeholder="Cerca giocatore o squadra di Serie A"
            enterKeyHint="search"
            className="h-10 w-full rounded-full bg-superficie pr-10 pl-10 text-sm text-testo transition-colors outline-none hover:bg-rialzo focus-visible:outline-2 focus-visible:outline-testo [&::-webkit-search-cancel-button]:hidden"
          />
          {cerca && (
            <button
              type="button"
              onClick={() => imposta('q', '')}
              aria-label="Cancella la ricerca"
              className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-full text-secondario hover:text-testo"
            >
              <IconaChiudi className="size-4" />
            </button>
          )}
        </label>
        <Selezione
          etichetta="Fantasquadra"
          valore={String(squadra || '')}
          onCambia={(v) => imposta('squadra', v)}
          opzioni={[['', 'Tutte le squadre'], ...lega.squadre.map((q): [string, string] => [String(q.squadra.id), q.squadra.nome])]}
        />
        <Selezione
          etichetta="Ruolo"
          valore={ruolo}
          onCambia={(v) => imposta('ruolo', v)}
          opzioni={[['', 'Tutti i ruoli'], ...(['P', 'D', 'C', 'A'] as Ruolo[]).map((r): [string, string] => [r, NOMI_RUOLI[r]])]}
        />
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-tenue">
        <p className="num min-w-0 flex-1" aria-live="polite">
          {righe.length === lega.giocatori.length
            ? `${numero(righe.length)} giocatori`
            : `${numero(righe.length)} di ${numero(lega.giocatori.length)} giocatori`}
        </p>
        {filtriAttivi && (
          <button
            type="button"
            onClick={() => setParams(new URLSearchParams(ordine === 'valore' ? '' : `ordina=${ordine}`), { replace: true })}
            className="h-8 rounded-full px-3 text-sm font-medium text-testo hover:bg-rialzo"
          >
            Azzera i filtri
          </button>
        )}
        <Selezione
          etichetta="Ordina per"
          valore={ordine}
          onCambia={(v) => imposta('ordina', v === 'valore' ? '' : v)}
          opzioni={Object.entries(ORDINI)}
          className="w-[186px] flex-none"
        />
      </div>

      {righe.length > 0 ? (
        <Elenco voci={righe} lega={lega} onApri={giocatore.apri} />
      ) : (
        <p className="rounded-2xl border border-dashed border-controllo px-5 py-4 text-sm text-secondario">
          Nessun giocatore con questi filtri.
        </p>
      )}

      <SchedaGiocatore lega={lega} id={giocatore.id} onChiudi={giocatore.chiudi} />
    </div>
  );
}

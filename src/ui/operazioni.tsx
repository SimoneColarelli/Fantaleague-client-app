// Scheda di un'operazione (§8): tipo e data in alto, poi una colonna per
// fantasquadra con i giocatori, i ruoli Mantra, il nuovo valore e gli FM pagati
// o ricevuti; in fondo clausole e dettagli. La usano le Operazioni pubbliche,
// l'elenco e le anteprime dell'area admin.

import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { messaggioErrore } from '../dati/api';
import { queryOperazione } from '../dati/query';
import type { DettagliAggiornamento, OperazioneApi, RigaOperazioneApi, TipoOperazione } from '../shared/api';
import { Barra } from './comuni';
import { RuoliMantra } from './RuoliMantra';
import { conSegno, data, numero } from './formato';

export const NOMI_TIPI: Record<TipoOperazione, string> = {
  asta: 'Asta',
  scambio_definitivo: 'Scambio definitivo',
  scambio_prestiti: 'Scambio di prestiti',
  svincolo: 'Svincolo',
  prolungamento: 'Prolungamento del contratto',
  fine_prestito: 'Fine del prestito',
  movimento_fm: 'Movimento FM',
  scadenze_contratti: 'Scadenza dei contratti',
  aggiornamento_totale: 'Aggiornamento dei valori',
  aggiornamento_quotazioni: 'Aggiornamento delle quotazioni',
  aggiornamento_serie_a: 'Aggiornamento della Serie A',
};

/** Aggiornamenti dal file 1 (§5.4): toccano tanti giocatori di tutte le squadre. */
export const isAggiornamento = (tipo: TipoOperazione) => tipo.startsWith('aggiornamento_');

/** Cambi di Serie A e di anagrafica di un aggiornamento: "esce dalla Serie A · Inter → Milan · ruolo A → C". */
export function cambiAnagrafica(dettagli: unknown): string[] {
  const d = dettagli as DettagliAggiornamento | null;
  if (!d) return [];
  const voci: string[] = [];
  if (d.inSerieADopo !== undefined) voci.push(d.inSerieADopo ? 'torna in Serie A' : 'esce dalla Serie A');
  const prima = d.anagraficaPrima;
  const dopo = d.anagraficaDopo;
  if (prima && dopo) {
    if (prima.squadraSerieA !== dopo.squadraSerieA) {
      voci.push(prima.squadraSerieA ? `${prima.squadraSerieA} → ${dopo.squadraSerieA}` : dopo.squadraSerieA);
    }
    if (prima.ruolo !== dopo.ruolo) voci.push(`ruolo ${prima.ruolo} → ${dopo.ruolo}`);
    if (prima.ruoli.join() !== dopo.ruoli.join()) {
      voci.push(`ruoli Mantra ${prima.ruoli.join('/') || '–'} → ${dopo.ruoli.join('/') || '–'}`);
    }
    if (prima.nome !== dopo.nome) voci.push(`prima «${prima.nome}»`);
  }
  return voci;
}

interface Contesto {
  nomi: Map<number, string>;
  onApriGiocatore?: (giocatoreId: number) => void;
  apribile?: (giocatoreId: number) => boolean;
  /** Negli aggiornamenti mostra, più spento, anche il valore di chi non cambia. */
  valoriFermi?: boolean;
}

const nomeSquadra = (ctx: Contesto, id: number | null | undefined) =>
  id == null ? '' : (ctx.nomi.get(id) ?? `Squadra ${id}`);

export interface PropsCardOperazione extends Omit<Contesto, 'valoriFermi'> {
  op: OperazioneApi;
  /** Azioni in fondo alla scheda, per esempio "Annulla" nell'area admin. */
  piede?: ReactNode;
  /** Livello del titolo: 3 dentro una pagina con intestazioni di gruppo, 2 altrimenti. */
  livello?: 2 | 3;
  /** Rialzata dentro un riquadro (anteprime dell'admin). */
  rialzata?: boolean;
  /** Al posto del tipo di operazione, per esempio «Risultato» nel simulatore. */
  titolo?: string;
  /** Prima del titolo, per esempio l'icona colorata del tipo nell'area admin. */
  icona?: ReactNode;
  /** Solo il contenuto, senza testata né sfondo: l'anteprima dentro la modale dell'admin, che fa da card. */
  contenuto?: boolean;
}

export function CardOperazione({
  op,
  piede,
  livello = 3,
  rialzata = false,
  titolo,
  icona,
  contenuto = false,
  ...ctx
}: PropsCardOperazione) {
  const Titolo = livello === 2 ? 'h2' : 'h3';
  return (
    <article className={contenuto ? '' : `rounded-3xl p-5 ${rialzata ? 'bg-rialzo' : 'bg-superficie'}`}>
      {!contenuto && (
        <header className={`flex justify-between gap-3 ${icona ? 'items-center' : 'items-baseline'}`}>
          <div className="flex min-w-0 items-center gap-3">
            {icona}
            <Titolo className="min-w-0 text-lg leading-6 font-bold tracking-tight">
              {titolo ?? NOMI_TIPI[op.tipo]}
            </Titolo>
          </div>
          <time dateTime={op.data} className="num flex-none text-sm text-tenue">
            {data(op.data)}
          </time>
        </header>
      )}
      {isAggiornamento(op.tipo) && (
        <p className="mt-1 text-sm text-secondario">
          {op.numeroRighe === 1 ? '1 giocatore cambia' : `${numero(op.numeroRighe)} giocatori cambiano`}
        </p>
      )}

      <div className={contenuto && !isAggiornamento(op.tipo) ? '' : 'mt-4'}>
        {op.righe === null ? (
          <RigheDaCaricare op={op} ctx={ctx} rialzata={rialzata} />
        ) : (
          <Colonne op={op} righe={op.righe} ctx={ctx} rialzata={rialzata} />
        )}
      </div>

      {op.clausoleDettagli && (
        <div className={`mt-4 rounded-2xl px-4 py-3 ${rialzata ? 'bg-attivo' : 'bg-rialzo'}`}>
          <p className="text-xs text-tenue">Clausole e dettagli</p>
          <p className="mt-0.5 text-sm whitespace-pre-line">{op.clausoleDettagli}</p>
        </div>
      )}
      {piede && <div className="mt-4">{piede}</div>}
    </article>
  );
}

/** Una parte delle righe di un aggiornamento, divise per squadra: il riepilogo dell'admin le mostra a gruppi. */
export function RigheAggiornamento({
  op,
  righe,
  nomi,
}: {
  op: OperazioneApi;
  righe: RigaOperazioneApi[];
  nomi: Map<number, string>;
}) {
  return <Colonne op={op} righe={righe} ctx={{ nomi, valoriFermi: true }} rialzata={false} />;
}

/** Cosa fa la squadra della colonna, sotto il suo nome. */
const AZIONI: Partial<Record<TipoOperazione, string>> = {
  asta: 'acquista',
  scambio_definitivo: 'riceve',
  scambio_prestiti: 'riceve in prestito',
  svincolo: 'svincola',
  prolungamento: 'prolunga',
  fine_prestito: 'riprende',
  scadenze_contratti: 'contratti scaduti',
};

interface Colonna {
  id: number;
  righe: RigaOperazioneApi[];
  /** Somma dei movimenti FM della squadra: negativa se paga, positiva se riceve. */
  fm: number;
}

/**
 * Una colonna per squadra: i giocatori che riceve (o che lascia, per svincoli
 * e scadenze) e gli FM. Prima le squadre A e B dell'operazione, poi le altre;
 * i giocatori senza contratto (aggiornamenti) in fondo.
 */
const SCAMBI: ReadonlySet<TipoOperazione> = new Set(['scambio_definitivo', 'scambio_prestiti']);

function colonneDi(op: OperazioneApi, righe: RigaOperazioneApi[]): Colonna[] {
  const perId = new Map<number, Colonna>();
  const colonna = (id: number) => {
    let c = perId.get(id);
    if (!c) perId.set(id, (c = { id, righe: [], fm: 0 }));
    return c;
  };
  // Negli scambi ci sono sempre le due squadre, a sinistra e a destra, anche quella che non riceve niente.
  if (SCAMBI.has(op.tipo)) {
    if (op.fantasquadraAId !== null) colonna(op.fantasquadraAId);
    if (op.fantasquadraBId !== null) colonna(op.fantasquadraBId);
  }
  for (const r of righe) colonna(r.aFantasquadraId ?? r.daFantasquadraId ?? 0).righe.push(r);
  for (const m of op.movimentiFm) colonna(m.fantasquadraId).fm += m.importo;
  const ordine = [op.fantasquadraAId, op.fantasquadraBId];
  const posizione = (id: number) => {
    const i = ordine.indexOf(id);
    return id === 0 ? Infinity : i < 0 ? ordine.length + id : i;
  };
  return [...perId.values()].sort((a, b) => posizione(a.id) - posizione(b.id));
}

function Colonne({
  op,
  righe,
  ctx,
  rialzata,
}: {
  op: OperazioneApi;
  righe: RigaOperazioneApi[];
  ctx: Contesto;
  rialzata: boolean;
}) {
  const colonne = colonneDi(op, righe);
  // Colonne a metà larghezza, anche quando la squadra è una sola: il valore resta accanto al nome.
  // Gli aggiornamenti (righe con "prima → dopo") e i movimenti FM (solo la causale) vanno a tutta larghezza.
  const affiancate = !isAggiornamento(op.tipo) && op.tipo !== 'movimento_fm';
  // Una linea verticale divide le due colonne di ogni riga della griglia.
  const linea = rialzata ? '[&>*:nth-child(even)]:border-attivo' : '[&>*:nth-child(even)]:border-linea';
  return (
    <div
      className={
        affiancate
          ? `grid grid-cols-2 gap-x-4 gap-y-5 [&>*:nth-child(even)]:border-l [&>*:nth-child(even)]:pl-4 ${linea}`
          : 'space-y-5'
      }
    >
      {/* La colonna di destra è allineata a destra, a specchio di quella di sinistra. */}
      {colonne.map((c, i) => (
        <ColonnaSquadra key={c.id} colonna={c} op={op} ctx={ctx} destra={affiancate && i % 2 === 1} />
      ))}
    </div>
  );
}

function ColonnaSquadra({
  colonna,
  op,
  ctx,
  destra,
}: {
  colonna: Colonna;
  op: OperazioneApi;
  ctx: Contesto;
  destra: boolean;
}) {
  const azione = AZIONI[op.tipo];
  return (
    <section
      className={`min-w-0 ${destra ? 'text-right' : ''}`}
      aria-label={colonna.id === 0 ? 'Senza contratto' : nomeSquadra(ctx, colonna.id)}
    >
      <p className="truncate text-[15px] leading-5 font-semibold">
        {colonna.id === 0 ? 'Senza contratto' : nomeSquadra(ctx, colonna.id)}
      </p>
      {azione && colonna.righe.length > 0 && <p className="text-xs text-tenue">{azione}</p>}
      {colonna.righe.length === 0 && colonna.fm === 0 && SCAMBI.has(op.tipo) && (
        <p className="text-xs text-tenue">non riceve niente</p>
      )}

      {colonna.righe.length > 0 && (
        // Due colonne condivise da tutte le righe: i nomi, larghi quanto il più lungo, e subito
        // accanto valore e quotazione, allineati tra loro. A specchio nella colonna di destra.
        <ul
          className={`mt-3 grid gap-x-3 gap-y-3 ${
            destra
              ? 'grid-cols-[auto_minmax(0,max-content)] justify-end'
              : 'grid-cols-[minmax(0,max-content)_auto] justify-start'
          }`}
        >
          {colonna.righe.map((r, i) => (
            <Riga key={`${r.giocatoreId}-${i}`} r={r} op={op} ctx={ctx} destra={destra} />
          ))}
        </ul>
      )}
      {op.tipo === 'movimento_fm' && op.etichetta && <p className="mt-1 text-sm text-secondario">{op.etichetta}</p>}
      {colonna.fm !== 0 && (
        <p className={`num mt-3 text-base font-bold ${colonna.fm < 0 ? 'text-negativo' : 'text-positivo'}`}>
          {conSegno(colonna.fm)} <span className="text-sm font-semibold">fm</span>
        </p>
      )}
    </section>
  );
}

const anno = (d: string | undefined) => (d ?? '').slice(0, 4);

/** Il valore a destra del giocatore e la nota sotto i ruoli, secondo il tipo di operazione. */
function valoreENota(r: RigaOperazioneApi, op: OperazioneApi, ctx: Contesto): { valore: ReactNode; nota: ReactNode } {
  const stato = r.dopo ?? r.prima;
  const valore = stato ? numero(stato.valoreSvincolo) : null;
  switch (op.tipo) {
    case 'scambio_definitivo': {
      const d = r.dettagli as { riscatto?: boolean } | null;
      return { valore, nota: d?.riscatto ? 'riscatto dal prestito' : null };
    }
    case 'scambio_prestiti': {
      const d = r.dettagli as { dataFine?: string } | null;
      return { valore, nota: d?.dataFine ? `fino al ${data(d.dataFine)}` : null };
    }
    case 'prolungamento':
      return { valore, nota: `scadenza ${anno(r.prima?.scadenza)} → ${anno(r.dopo?.scadenza)}` };
    case 'fine_prestito': {
      const d = r.dettagli as { motivo?: string; dataFine?: string } | null;
      const quando = d?.motivo === 'anticipata' ? 'fine anticipata' : `finito il ${data(d?.dataFine ?? op.data)}`;
      return { valore, nota: `dal prestito a ${nomeSquadra(ctx, r.daFantasquadraId)} · ${quando}` };
    }
    case 'scadenze_contratti':
      return { valore, nota: 'contratto scaduto' };
    case 'aggiornamento_totale':
    case 'aggiornamento_quotazioni':
    case 'aggiornamento_serie_a':
      return aggiornamento(r, op.tipo, ctx.valoriFermi ?? false);
    case 'asta':
    case 'svincolo':
      return { valore, nota: null };
    default:
      return { valore: null, nota: variazioni(r) || null };
  }
}

function aggiornamento(
  r: RigaOperazioneApi,
  tipo: TipoOperazione,
  valoriFermi: boolean,
): { valore: ReactNode; nota: ReactNode } {
  const campo = tipo === 'aggiornamento_totale' ? 'valoreSvincolo' : 'quotazione';
  const principale = tipo !== 'aggiornamento_serie_a' && r.prima && r.dopo && r.prima[campo] !== r.dopo[campo];
  const d = r.dettagli as DettagliAggiornamento | null;
  let valore: ReactNode = null;
  if (principale) {
    valore = (
      <>
        <span className="text-sm font-normal text-tenue">{numero(r.prima![campo])} → </span>
        {numero(r.dopo![campo])}
      </>
    );
  } else if (d?.inSerieADopo === false) {
    valore = <span className="text-sm text-negativo">fuori Serie A</span>;
  } else if (d?.inSerieADopo === true) {
    valore = <span className="text-sm text-positivo">in Serie A</span>;
  } else if (valoriFermi && tipo !== 'aggiornamento_serie_a' && r.dopo) {
    valore = <span className="text-sm font-normal text-tenue">{numero(r.dopo[campo])}</span>;
  }
  const voci: string[] = [];
  if (r.prima && r.dopo) {
    if (campo !== 'quotazione' && r.prima.quotazione !== r.dopo.quotazione) {
      voci.push(`quotazione ${numero(r.prima.quotazione)} → ${numero(r.dopo.quotazione)}`);
    }
    if (r.prima.dq !== r.dopo.dq) voci.push(`dq ${conSegno(r.prima.dq)} → ${conSegno(r.dopo.dq)}`);
  }
  const anagrafica = cambiAnagrafica(r.dettagli);
  // La Serie A è già nel valore quando non c'è altro da mostrare.
  voci.push(...(principale ? anagrafica : anagrafica.filter((v) => !v.includes('Serie A'))));
  return { valore, nota: voci.join(' · ') || null };
}

/** Valori cambiati in una riga generica: "valore 40 → 79 · dq 0 → +2". */
function variazioni(r: RigaOperazioneApi): string {
  if (!r.prima && r.dopo) return `prezzo ${numero(r.dopo.prezzoAcquisto)}`;
  if (r.prima && !r.dopo) return 'contratto chiuso';
  if (!r.prima || !r.dopo) return '';
  const voci: string[] = [];
  if (r.prima.valoreSvincolo !== r.dopo.valoreSvincolo) {
    voci.push(`valore ${numero(r.prima.valoreSvincolo)} → ${numero(r.dopo.valoreSvincolo)}`);
  }
  if (r.prima.quotazione !== r.dopo.quotazione) {
    voci.push(`quotazione ${numero(r.prima.quotazione)} → ${numero(r.dopo.quotazione)}`);
  }
  if (r.prima.dq !== r.dopo.dq) voci.push(`dq ${conSegno(r.prima.dq)} → ${conSegno(r.dopo.dq)}`);
  return voci.join(' · ');
}

function Riga({ r, op, ctx, destra }: { r: RigaOperazioneApi; op: OperazioneApi; ctx: Contesto; destra: boolean }) {
  const apribile = r.giocatoreId !== null && ctx.onApriGiocatore && (ctx.apribile?.(r.giocatoreId) ?? true);
  const nome = r.nome ?? 'Giocatore';
  const { valore, nota } = valoreENota(r, op, ctx);
  // Negli aggiornamenti la quotazione che cambia è già nel valore o nella nota.
  const stato = r.dopo ?? r.prima;
  const quotazione = stato && !isAggiornamento(op.tipo) ? stato.quotazione : null;
  // Valore e quotazione stanno dal lato del nome: a destra nella colonna di sinistra, a sinistra in quella di destra.
  const nomeCol = destra ? 'col-start-2' : 'col-start-1';
  const datoCol = destra ? 'col-start-1 justify-self-end' : 'col-start-2 justify-self-start';
  return (
    <li className="col-span-2 grid grid-cols-subgrid items-baseline">
      {/* Prima riga: nome e valore; seconda: ruoli e quotazione; poi la nota, su tutta la larghezza. */}
      {apribile ? (
        <button
          type="button"
          onClick={() => ctx.onApriGiocatore!(r.giocatoreId!)}
          className={`${nomeCol} row-start-1 min-w-0 truncate text-[15px] leading-5 font-semibold decoration-controllo underline-offset-4 hover:underline ${
            destra ? 'text-right' : 'text-left'
          }`}
        >
          {nome}
        </button>
      ) : (
        <p className={`${nomeCol} row-start-1 min-w-0 truncate text-[15px] leading-5 font-semibold`}>{nome}</p>
      )}
      {valore !== null && (
        <span className={`${datoCol} row-start-1 num text-lg leading-5 font-bold whitespace-nowrap text-dato`}>
          {valore}
        </span>
      )}
      {r.ruolo && (
        <RuoliMantra
          giocatore={{ ruoli: r.ruoli ?? [], ruolo: r.ruolo }}
          className={`${nomeCol} row-start-2 mt-1.5 self-center ${destra ? 'justify-end' : ''}`}
        />
      )}
      {quotazione !== null && (
        <span className={`${datoCol} row-start-2 num mt-1.5 self-center text-xs whitespace-nowrap text-tenue`}>
          Q. <span className="text-[13px] font-semibold text-secondario">{numero(quotazione)}</span>
        </span>
      )}
      {nota && <p className="col-span-2 row-start-3 mt-1 text-xs text-tenue">{nota}</p>}
    </li>
  );
}

/** Operazione con molte righe: nell'elenco c'è solo il conteggio, le righe si scaricano a richiesta. */
function RigheDaCaricare({ op, ctx, rialzata }: { op: OperazioneApi; ctx: Contesto; rialzata: boolean }) {
  const [aperto, setAperto] = useState(false);
  const dettaglio = useQuery({ ...queryOperazione(op.id), enabled: aperto });

  if (!aperto) {
    return (
      <button
        type="button"
        onClick={() => setAperto(true)}
        className={`h-10 rounded-full px-4 text-sm font-medium transition-colors ${
          rialzata ? 'bg-attivo hover:bg-controllo' : 'bg-rialzo hover:bg-attivo'
        }`}
      >
        Mostra i {numero(op.numeroRighe)} giocatori
      </button>
    );
  }
  if (dettaglio.data?.righe) return <Colonne op={op} righe={dettaglio.data.righe} ctx={ctx} rialzata={rialzata} />;
  if (dettaglio.isError) return <p className="text-sm text-negativo">{messaggioErrore(dettaglio.error)}</p>;
  return (
    <div aria-busy="true" aria-label="Caricamento dei giocatori" className="space-y-2">
      <Barra className="h-5 w-2/3" />
      <Barra className="h-5 w-1/2" />
    </div>
  );
}

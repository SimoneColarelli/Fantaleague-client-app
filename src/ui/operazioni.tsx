// Scheda di un'operazione (§8): squadre, giocatori con i valori prima → dopo,
// FM, clausole e dettagli. La usano le Operazioni pubbliche, l'elenco e le
// anteprime dell'area admin.

import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { messaggioErrore } from '../dati/api';
import { queryOperazione } from '../dati/query';
import type { DettagliAggiornamento, OperazioneApi, RigaOperazioneApi, TipoOperazione } from '../shared/api';
import { Barra } from './comuni';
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

/** Scadenza come mese e anno: 2030-06-30 → "06/2030". */
function meseAnno(d: string): string {
  const [anno, mese] = d.split('-');
  return `${mese}/${anno}`;
}

interface Contesto {
  nomi: Map<number, string>;
  onApriGiocatore?: (giocatoreId: number) => void;
  apribile?: (giocatoreId: number) => boolean;
}

const nomeSquadra = (ctx: Contesto, id: number | null | undefined) =>
  id == null ? '' : (ctx.nomi.get(id) ?? `Squadra ${id}`);

export interface PropsCardOperazione extends Contesto {
  op: OperazioneApi;
  /** Azioni in fondo alla scheda, per esempio "Annulla" nell'area admin. */
  piede?: ReactNode;
  /** Livello del titolo: 3 dentro una pagina con intestazioni di gruppo, 2 altrimenti. */
  livello?: 2 | 3;
  /** Rialzata dentro un riquadro (anteprime dell'admin). */
  rialzata?: boolean;
}

export function CardOperazione({ op, piede, livello = 3, rialzata = false, ...ctx }: PropsCardOperazione) {
  const Titolo = livello === 2 ? 'h2' : 'h3';
  return (
    <article className={`rounded-2xl p-4 ${rialzata ? 'bg-rialzo' : 'bg-superficie'}`}>
      <header>
        <div className="flex items-baseline justify-between gap-3">
          <Titolo className="text-[15px] font-semibold">{NOMI_TIPI[op.tipo]}</Titolo>
          <time dateTime={op.data} className="num flex-none text-xs text-tenue">
            {data(op.data)}
          </time>
        </div>
        <p className="mt-0.5 text-sm text-secondario">{squadre(op, ctx)}</p>
      </header>

      <div className="mt-3 space-y-3">
        <Corpo op={op} ctx={ctx} />
        <Fm op={op} ctx={ctx} />
        {op.clausoleDettagli && (
          <div className={`rounded-xl px-3 py-2 ${rialzata ? 'bg-attivo' : 'bg-rialzo'}`}>
            <p className="text-xs text-tenue">Clausole e dettagli</p>
            <p className="mt-0.5 text-sm whitespace-pre-line">{op.clausoleDettagli}</p>
          </div>
        )}
      </div>
      {piede && <div className="mt-4">{piede}</div>}
    </article>
  );
}

function squadre(op: OperazioneApi, ctx: Contesto): string {
  const a = nomeSquadra(ctx, op.fantasquadraAId);
  const b = nomeSquadra(ctx, op.fantasquadraBId);
  if (op.tipo === 'fine_prestito') return `${b} → ${a}`;
  if (isAggiornamento(op.tipo)) {
    return op.numeroRighe === 1 ? '1 giocatore cambia' : `${numero(op.numeroRighe)} giocatori cambiano`;
  }
  return a && b ? `${a} ⇄ ${b}` : a || b;
}

function Corpo({ op, ctx }: { op: OperazioneApi; ctx: Contesto }) {
  if (op.tipo === 'movimento_fm') {
    const importo = op.movimentiFm[0]?.importo ?? op.fmImporto ?? 0;
    return (
      <p className="flex items-baseline justify-between gap-3">
        <span className="min-w-0 text-sm">{op.etichetta}</span>
        <span className={`num flex-none text-base font-semibold ${importo < 0 ? 'text-negativo' : 'text-positivo'}`}>
          {conSegno(importo)} FM
        </span>
      </p>
    );
  }
  if (op.righe === null) return <RigheDaCaricare op={op} ctx={ctx} />;
  return <Righe op={op} righe={op.righe} ctx={ctx} />;
}

function Righe({ op, righe, ctx }: { op: OperazioneApi; righe: RigaOperazioneApi[]; ctx: Contesto }) {
  const perSquadra = (
    titolo: (id: number) => string,
    legenda: string | null,
    valore: (r: RigaOperazioneApi) => ReactNode,
    nota?: (r: RigaOperazioneApi) => ReactNode,
  ) => {
    const ordine = [op.fantasquadraAId, op.fantasquadraBId].filter((id): id is number => id !== null);
    const gruppi = new Map<number, RigaOperazioneApi[]>();
    for (const r of righe) {
      const id = r.aFantasquadraId ?? r.daFantasquadraId ?? 0;
      gruppi.set(id, [...(gruppi.get(id) ?? []), r]);
    }
    const ids = [...gruppi.keys()].sort((x, y) => ordine.indexOf(x) - ordine.indexOf(y));
    return (
      <div className="space-y-3">
        {ids.map((id) => (
          <Gruppo key={id} titolo={titolo(id)} legenda={legenda}>
            {gruppi.get(id)!.map((r, i) => (
              <Riga key={`${r.giocatoreId}-${i}`} r={r} ctx={ctx} valore={valore(r)} nota={nota?.(r)} />
            ))}
          </Gruppo>
        ))}
      </div>
    );
  };

  switch (op.tipo) {
    case 'scambio_definitivo':
      return perSquadra(
        (id) => `Passano a ${nomeSquadra(ctx, id)}`,
        'valore → prezzo',
        (r) => (
          <>
            <span className="text-secondario">{numero(r.prima?.valoreSvincolo ?? 0)} → </span>
            <span className="font-semibold">{numero(r.dopo?.prezzoAcquisto ?? 0)}</span>
          </>
        ),
        (r) => {
          const d = r.dettagli as { quotazioneUsata?: number; riscatto?: boolean } | null;
          const parti = [
            d?.quotazioneUsata !== undefined ? `quotazione ${d.quotazioneUsata}` : null,
            d?.riscatto ? 'riscatto dal prestito' : null,
          ];
          return parti.filter(Boolean).join(' · ') || null;
        },
      );
    case 'scambio_prestiti':
      return perSquadra(
        (id) => `In prestito a ${nomeSquadra(ctx, id)}`,
        null,
        (r) => `fino al ${data(String((r.dettagli as { dataFine?: string } | null)?.dataFine ?? ''))}`,
        (r) => `da ${nomeSquadra(ctx, r.daFantasquadraId)}`,
      );
    case 'svincolo':
      return perSquadra(
        (id) => `Svincolati da ${nomeSquadra(ctx, id)}`,
        'incasso',
        (r) => <span className="text-positivo">+{numero(r.prima?.valoreSvincolo ?? 0)} FM</span>,
      );
    case 'prolungamento':
      return (
        <Gruppo titolo={null} legenda="scadenza">
          {righe.map((r, i) => (
            <Riga
              key={i}
              r={r}
              ctx={ctx}
              valore={
                <>
                  <span className="text-secondario">{meseAnno(r.prima?.scadenza ?? '')} → </span>
                  <span className="font-semibold">{meseAnno(r.dopo?.scadenza ?? '')}</span>
                </>
              }
            />
          ))}
        </Gruppo>
      );
    case 'fine_prestito':
      return (
        <Gruppo titolo={null} legenda={null}>
          {righe.map((r, i) => {
            const d = r.dettagli as { motivo?: string; dataInizio?: string; dataFine?: string } | null;
            return (
              <Riga
                key={i}
                r={r}
                ctx={ctx}
                valore={d?.motivo === 'anticipata' ? 'fine anticipata' : `finito il ${data(d?.dataFine ?? op.data)}`}
                nota={`torna a ${nomeSquadra(ctx, r.aFantasquadraId)}`}
              />
            );
          })}
        </Gruppo>
      );
    case 'aggiornamento_totale':
    case 'aggiornamento_quotazioni':
    case 'aggiornamento_serie_a': {
      // Per squadra; chi non ha un contratto in fondo, con i soli cambi di Serie A e di anagrafica.
      const campo = op.tipo === 'aggiornamento_totale' ? 'valoreSvincolo' : 'quotazione';
      const principale = (r: RigaOperazioneApi) =>
        op.tipo !== 'aggiornamento_serie_a' && r.prima && r.dopo && r.prima[campo] !== r.dopo[campo];
      return perSquadra(
        (id) => (id === 0 ? 'Senza contratto' : nomeSquadra(ctx, id)),
        op.tipo === 'aggiornamento_serie_a' ? null : op.tipo === 'aggiornamento_totale' ? 'valore' : 'quotazione',
        (r) => {
          if (principale(r)) {
            return (
              <>
                <span className="text-secondario">{numero(r.prima![campo])} → </span>
                <span className="font-semibold">{numero(r.dopo![campo])}</span>
              </>
            );
          }
          const d = r.dettagli as DettagliAggiornamento | null;
          if (d?.inSerieADopo === false) return <span className="text-negativo">fuori Serie A</span>;
          if (d?.inSerieADopo === true) return <span className="text-positivo">in Serie A</span>;
          return null;
        },
        (r) => {
          const voci: string[] = [];
          if (r.prima && r.dopo) {
            if (campo !== 'quotazione' && r.prima.quotazione !== r.dopo.quotazione) {
              voci.push(`quotazione ${numero(r.prima.quotazione)} → ${numero(r.dopo.quotazione)}`);
            }
            if (r.prima.dq !== r.dopo.dq) voci.push(`dq ${conSegno(r.prima.dq)} → ${conSegno(r.dopo.dq)}`);
          }
          const anagrafica = cambiAnagrafica(r.dettagli);
          // La Serie A è già nel valore quando non c'è altro da mostrare.
          voci.push(...(principale(r) ? anagrafica : anagrafica.filter((v) => !v.includes('Serie A'))));
          return voci.join(' · ') || null;
        },
      );
    }
    default:
      return (
        <Gruppo titolo={null} legenda={null}>
          {righe.map((r, i) => (
            <Riga key={i} r={r} ctx={ctx} valore={variazioni(r)} />
          ))}
        </Gruppo>
      );
  }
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

function Gruppo({ titolo, legenda, children }: { titolo: string | null; legenda: string | null; children: ReactNode }) {
  return (
    <div>
      {(titolo || legenda) && (
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-xs text-tenue">{titolo}</p>
          {legenda && <p className="flex-none text-xs text-tenue">{legenda}</p>}
        </div>
      )}
      <ul className="divide-y divide-linea [.bg-rialzo_&]:divide-attivo">{children}</ul>
    </div>
  );
}

function Riga({ r, ctx, valore, nota }: { r: RigaOperazioneApi; ctx: Contesto; valore: ReactNode; nota?: ReactNode }) {
  const apribile = r.giocatoreId !== null && ctx.onApriGiocatore && (ctx.apribile?.(r.giocatoreId) ?? true);
  const nome = r.nome ?? 'Giocatore';
  return (
    <li className="flex min-h-11 items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <p className="flex min-w-0 items-baseline gap-1.5">
          {apribile ? (
            <button
              type="button"
              onClick={() => ctx.onApriGiocatore!(r.giocatoreId!)}
              className="truncate text-left text-sm font-medium underline decoration-controllo underline-offset-4 transition-colors hover:decoration-testo"
            >
              {nome}
            </button>
          ) : (
            <span className="truncate text-sm font-medium">{nome}</span>
          )}
          {r.ruolo && <span className="flex-none text-xs text-tenue">{r.ruolo}</span>}
        </p>
        {nota && <p className="truncate text-xs text-tenue">{nota}</p>}
      </div>
      <span className="num flex-none text-right text-sm">{valore}</span>
    </li>
  );
}

/** Operazione con molte righe: nell'elenco c'è solo il conteggio, le righe si scaricano a richiesta. */
function RigheDaCaricare({ op, ctx }: { op: OperazioneApi; ctx: Contesto }) {
  const [aperto, setAperto] = useState(false);
  const dettaglio = useQuery({ ...queryOperazione(op.id), enabled: aperto });

  if (!aperto) {
    return (
      <button
        type="button"
        onClick={() => setAperto(true)}
        className="h-9 rounded-full bg-rialzo px-4 text-sm font-medium transition-colors hover:bg-attivo"
      >
        Mostra i {numero(op.numeroRighe)} giocatori
      </button>
    );
  }
  if (dettaglio.data?.righe) return <Righe op={op} righe={dettaglio.data.righe} ctx={ctx} />;
  if (dettaglio.isError) return <p className="text-sm text-negativo">{messaggioErrore(dettaglio.error)}</p>;
  return (
    <div aria-busy="true" aria-label="Caricamento dei giocatori" className="space-y-2">
      <Barra className="h-5 w-2/3" />
      <Barra className="h-5 w-1/2" />
    </div>
  );
}

function Fm({ op, ctx }: { op: OperazioneApi; ctx: Contesto }) {
  if (op.tipo === 'movimento_fm' || op.movimentiFm.length === 0) return null;
  let testo: ReactNode;
  if ((op.tipo === 'scambio_definitivo' || op.tipo === 'scambio_prestiti') && op.fmImporto && op.fmPagatoDa) {
    const ricevente = op.fmPagatoDa === op.fantasquadraAId ? op.fantasquadraBId : op.fantasquadraAId;
    testo = (
      <>
        {op.tipo === 'scambio_definitivo' ? 'Conguaglio' : 'Pagamento'}:{' '}
        <span className="num font-semibold">{numero(op.fmImporto)} FM</span> da {nomeSquadra(ctx, op.fmPagatoDa)} a{' '}
        {nomeSquadra(ctx, ricevente)}
      </>
    );
  } else if (op.tipo === 'prolungamento') {
    const d = op.righe?.[0]?.dettagli as { percentuale?: number } | undefined;
    testo = (
      <>
        Costo: <span className="num font-semibold">{numero(op.fmImporto ?? 0)} FM</span>
        {d?.percentuale !== undefined && ` (${d.percentuale}% del prezzo d'acquisto)`}
      </>
    );
  } else {
    const perSquadra = new Map<number, number>();
    for (const m of op.movimentiFm)
      perSquadra.set(m.fantasquadraId, (perSquadra.get(m.fantasquadraId) ?? 0) + m.importo);
    testo = [...perSquadra].map(([id, importo], i) => (
      <span key={id}>
        {i > 0 && ' · '}
        {nomeSquadra(ctx, id)} <span className="num font-semibold">{conSegno(importo)} FM</span>
      </span>
    ));
  }
  return <p className="text-sm text-secondario">{testo}</p>;
}

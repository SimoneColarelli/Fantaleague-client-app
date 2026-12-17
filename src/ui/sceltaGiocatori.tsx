// Controlli del simulatore di scambio e delle operazioni dell'admin:
// il + per aggiungere i giocatori (con la scelta di più giocatori insieme, o di
// uno solo) e il + del conguaglio, che si allarga nel campo dei crediti. Nella
// colonna di destra sono a specchio.

import { useId, useRef, useState, type ReactNode } from 'react';
import type { VistaGiocatore } from '../shared/lega';
import { numero } from './formato';
import { IconaPiu, IconaSpunta } from './Icone';
import { TestataPannello } from './Pannello';
import { RuoliMantra } from './RuoliMantra';

/** Riga di un giocatore in un elenco da scegliere: nome e ruoli a sinistra, valore e quotazione a destra. */
export function VoceGiocatore({ g, nota }: { g: VistaGiocatore; nota?: ReactNode }) {
  const c = g.contratto;
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-medium">{c.giocatore.nome}</span>
        <RuoliMantra giocatore={c.giocatore} className="mt-1" />
        {nota && <span className="mt-1 block text-xs text-tenue">{nota}</span>}
      </span>
      <span className="flex-none text-right">
        <span className="num block text-lg leading-5 font-bold text-dato">{numero(c.valoreSvincolo)}</span>
        <span className="num mt-1 block text-xs text-tenue">
          Q. <span className="text-[13px] font-semibold text-secondario">{numero(c.quotazione)}</span>
        </span>
      </span>
    </>
  );
}

/** Il cerchio con il +, comune ai due controlli. */
const CERCHIO =
  'grid size-10 flex-none place-items-center rounded-full bg-rialzo text-primario transition-colors hover:bg-attivo active:bg-controllo';

/**
 * Il + per aggiungere giocatori, con la scritta «Aggiungi giocatore». Apre
 * l'elenco, dove se ne scelgono più insieme; con `singolo` se ne sceglie uno
 * e l'elenco si chiude.
 */
export function AggiungiGiocatori({
  sottotitolo,
  giocatori,
  scelti,
  onScegli,
  destra = false,
  singolo = false,
  testo = 'Aggiungi giocatore',
  titolo = singolo ? 'Scegli il giocatore' : 'Aggiungi giocatori',
  nota = (g) => (g.inPrestito ? 'riscatto dal prestito' : undefined),
}: {
  /** Sotto il titolo dell'elenco, per esempio «ceduti da Zarro Team». */
  sottotitolo: string;
  /** Giocatori da scegliere, compresi quelli già scelti. */
  giocatori: VistaGiocatore[];
  /** Contratti già scelti, nell'ordine in cui sono stati aggiunti. */
  scelti: number[];
  onScegli: (contrattoIds: number[]) => void;
  destra?: boolean;
  singolo?: boolean;
  testo?: string;
  titolo?: string;
  /** Riga piccola sotto i ruoli di un giocatore dell'elenco. */
  nota?: (g: VistaGiocatore) => ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  const chiudi = () => ref.current?.close();
  const nessuno = giocatori.length === 0;
  const scelto = new Set(scelti);
  const cambia = (id: number) => {
    if (singolo) {
      onScegli([id]);
      chiudi();
    } else onScegli(scelto.has(id) ? scelti.filter((x) => x !== id) : [...scelti, id]);
  };

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={nessuno}
        onClick={() => ref.current?.showModal()}
        className={`group flex max-w-full items-center gap-2.5 rounded-full text-left disabled:opacity-40 ${
          destra ? 'ml-auto flex-row-reverse text-right' : ''
        }`}
      >
        <span className={CERCHIO}>
          <IconaPiu className="size-5" />
        </span>
        <span className="min-w-0 text-[13px] leading-4 font-medium text-secondario group-hover:text-testo">
          {nessuno ? 'Nessun giocatore' : testo}
        </span>
      </button>

      <dialog
        ref={ref}
        className="pannello pannello-scelta"
        aria-labelledby={idTitolo}
        onClick={(e) => {
          // Un clic fuori dal pannello (sullo sfondo) lo chiude.
          if (e.target === e.currentTarget) chiudi();
        }}
      >
        <TestataPannello id={idTitolo} titolo={titolo} sottotitolo={sottotitolo} onChiudi={chiudi} />

        <ul className={`px-3 ${singolo ? 'pb-[max(1rem,env(safe-area-inset-bottom))]' : 'pb-2'}`}>
          {giocatori.map((g) => {
            const id = g.contratto.id;
            const attivo = scelto.has(id);
            return (
              <li key={id}>
                <button
                  type="button"
                  role={singolo ? undefined : 'checkbox'}
                  aria-checked={singolo ? undefined : attivo}
                  onClick={() => cambia(id)}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-rialzo active:bg-attivo ${
                    attivo ? 'bg-accento/10' : ''
                  }`}
                >
                  {!singolo && (
                    <span
                      aria-hidden="true"
                      className={`grid size-6 flex-none place-items-center rounded-full border-2 transition-colors ${
                        attivo ? 'border-accento bg-accento text-white' : 'border-controllo'
                      }`}
                    >
                      {attivo && <IconaSpunta className="size-4" strokeWidth={2.5} />}
                    </span>
                  )}
                  <VoceGiocatore g={g} nota={nota(g)} />
                </button>
              </li>
            );
          })}
        </ul>

        {!singolo && (
          <div className="sticky bottom-0 bg-superficie px-5 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={chiudi}
              className="h-12 w-full rounded-full bg-accento text-[15px] font-semibold text-white transition-opacity hover:opacity-90 active:opacity-80"
            >
              {scelti.length === 0
                ? 'Chiudi'
                : `Fatto · ${scelti.length === 1 ? '1 giocatore' : `${scelti.length} giocatori`}`}
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}

/**
 * Il + del conguaglio: con la scritta «Aggiungi conguaglio»; toccandolo, la
 * pillola del + si allarga e fa posto al campo dei crediti. La × la richiude
 * e azzera i crediti.
 */
export function Conguaglio({
  squadra,
  crediti,
  onCrediti,
  bloccato,
  destra,
  testo = 'Aggiungi conguaglio',
}: {
  squadra: string;
  crediti: string;
  onCrediti: (crediti: string) => void;
  /** L'altra squadra paga già un conguaglio. */
  bloccato: boolean;
  destra: boolean;
  /** Scritta accanto al +, per esempio «Aggiungi pagamento» per i prestiti. */
  testo?: string;
}) {
  const [aperto, setAperto] = useState(crediti !== '');

  if (!aperto) {
    return (
      <button
        type="button"
        disabled={bloccato}
        onClick={() => setAperto(true)}
        className={`group flex max-w-full items-center gap-2.5 rounded-full text-left disabled:opacity-40 ${
          destra ? 'ml-auto flex-row-reverse text-right' : ''
        }`}
      >
        <span className={CERCHIO}>
          <IconaPiu className="size-5" />
        </span>
        <span className="min-w-0 text-[13px] leading-4 font-medium text-secondario group-hover:text-testo">
          {testo}
        </span>
      </button>
    );
  }

  return (
    <div className={`flex ${destra ? 'justify-end' : ''}`}>
      <div
        className={`pillola-allarga flex h-10 w-full items-center overflow-hidden rounded-full bg-rialzo ${
          destra ? 'flex-row-reverse' : ''
        } ${bloccato ? 'opacity-40' : ''}`}
      >
        <button
          type="button"
          onClick={() => {
            onCrediti('');
            setAperto(false);
          }}
          aria-label={`Togli il conguaglio di ${squadra}`}
          className="grid size-10 flex-none place-items-center rounded-full text-primario transition-colors hover:bg-attivo"
        >
          <IconaPiu className="ruota size-5 rotate-45" />
        </button>
        <label className={`compare flex min-w-0 flex-1 items-center gap-1.5 ${destra ? 'pl-3.5' : 'pr-3.5'}`}>
          <span className="sr-only">Crediti che {squadra} paga</span>
          <input
            // Si apre per scrivere: il cursore va subito nel campo.
            autoFocus
            inputMode="numeric"
            value={crediti}
            disabled={bloccato}
            onChange={(e) => onCrediti(e.target.value.replace(/\D/g, ''))}
            placeholder="Crediti"
            className="num w-full min-w-0 flex-1 bg-transparent text-right text-base font-semibold outline-none placeholder:text-sm placeholder:font-normal placeholder:text-tenue disabled:cursor-not-allowed"
          />
          <span className="flex-none text-sm text-tenue">fm</span>
        </label>
      </div>
    </div>
  );
}

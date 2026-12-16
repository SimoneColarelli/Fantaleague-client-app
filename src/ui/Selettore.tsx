import { useId, useRef, type ReactNode } from 'react';
import { IconaChiudi, IconaGiu, IconaSpunta } from './Icone';

export interface OpzioneSelettore {
  valore: string;
  testo: string;
  dettaglio?: string;
  /** Prima del testo nell'elenco, per esempio il cerchietto di un ruolo. */
  prima?: ReactNode;
  /** Riga dell'elenco fatta a mano, al posto di testo e dettaglio (il testo resta sul pulsante). */
  contenuto?: ReactNode;
}

/**
 * Selettore a tutta larghezza, come «Campionato 26/27» in Leghe Fantacalcio:
 * mostra la scelta attuale e apre l'elenco in un pannello che sale dal basso
 * (al centro dagli schermi larghi).
 */
export function Selettore({
  etichetta,
  valore,
  opzioni,
  onCambia,
  piccolo = false,
  segnaposto,
  sfondo = 'bg-superficie hover:bg-rialzo active:bg-attivo',
  disabled = false,
  comeTitolo = false,
  className = '',
}: {
  /** Cosa si sceglie, per esempio «Fantasquadra»: titolo del pannello e nome del pulsante. */
  etichetta: string;
  valore: string;
  opzioni: OpzioneSelettore[];
  onCambia: (valore: string) => void;
  /** Pillola bassa, per i filtri di una lista. */
  piccolo?: boolean;
  /** Testo del pulsante quando nessuna opzione è scelta, per esempio «Aggiungi». */
  segnaposto?: ReactNode;
  /** Colori del pulsante: dentro una card serve uno sfondo più chiaro. */
  sfondo?: string;
  disabled?: boolean;
  /** Al posto della pillola, la scelta come titolo con una freccia: va a capo invece di tagliarsi. */
  comeTitolo?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  const scelta = opzioni.find((o) => o.valore === valore);
  const chiudi = () => ref.current?.close();

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => ref.current?.showModal()}
        className={
          comeTitolo
            ? `inline-flex max-w-full items-start gap-1 rounded-md text-[15px] leading-5 font-semibold transition-colors hover:text-primario ${className}`
            : `flex w-full items-center rounded-full text-left transition-colors disabled:pointer-events-none disabled:opacity-50 ${sfondo} ${
                piccolo ? 'h-11 gap-2 pr-3.5 pl-4' : 'h-14 gap-3 pr-5 pl-6'
              } ${className}`
        }
      >
        <span
          className={
            comeTitolo
              ? 'min-w-0'
              : `min-w-0 flex-1 truncate ${piccolo ? 'text-sm font-medium' : 'text-base font-semibold'}`
          }
        >
          <span className="sr-only">{etichetta}: </span>
          {scelta ? scelta.testo : <span className="text-secondario">{segnaposto}</span>}
        </span>
        <IconaGiu
          className={`flex-none text-secondario ${comeTitolo ? 'mt-0.5 size-4' : piccolo ? 'size-4' : 'size-5'}`}
        />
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
        <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 rounded-full bg-controllo lg:hidden" />
        <header className="flex items-center gap-3 px-5 pt-3 pb-2 lg:pt-5">
          <h2 id={idTitolo} className="min-w-0 flex-1 text-lg font-semibold">
            {etichetta}
          </h2>
          <button
            type="button"
            onClick={chiudi}
            aria-label="Chiudi"
            className="-mr-2 grid size-10 flex-none place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
          >
            <IconaChiudi className="size-5" />
          </button>
        </header>
        <ul className="px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {opzioni.map((o) => {
            const attiva = o.valore === valore;
            return (
              <li key={o.valore}>
                <button
                  type="button"
                  aria-current={attiva ? 'true' : undefined}
                  onClick={() => {
                    if (!attiva) onCambia(o.valore);
                    chiudi();
                  }}
                  className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-3 py-1.5 text-left transition-colors hover:bg-rialzo active:bg-attivo"
                >
                  {o.prima && <span className="flex-none">{o.prima}</span>}
                  {o.contenuto ?? (
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-base ${attiva ? 'font-semibold text-dato' : 'font-medium'}`}
                      >
                        {o.testo}
                      </span>
                      {o.dettaglio && <span className="num block truncate text-[13px] text-tenue">{o.dettaglio}</span>}
                    </span>
                  )}
                  {attiva && <IconaSpunta className="size-5 flex-none text-dato" />}
                </button>
              </li>
            );
          })}
        </ul>
      </dialog>
    </>
  );
}

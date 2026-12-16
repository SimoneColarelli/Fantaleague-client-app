import { useId, useRef } from 'react';
import { IconaChiudi, IconaGiu, IconaSpunta } from './Icone';

export interface OpzioneSelettore {
  valore: string;
  testo: string;
  dettaglio?: string;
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
  className = '',
}: {
  /** Cosa si sceglie, per esempio «Fantasquadra»: titolo del pannello e nome del pulsante. */
  etichetta: string;
  valore: string;
  opzioni: OpzioneSelettore[];
  onCambia: (valore: string) => void;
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
        onClick={() => ref.current?.showModal()}
        className={`flex h-14 w-full items-center gap-3 rounded-full bg-superficie pr-5 pl-6 text-left transition-colors hover:bg-rialzo active:bg-attivo ${className}`}
      >
        <span className="min-w-0 flex-1 truncate text-base font-semibold">
          <span className="sr-only">{etichetta}: </span>
          {scelta?.testo}
        </span>
        <IconaGiu className="size-5 flex-none text-secondario" />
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
                  className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-colors hover:bg-rialzo active:bg-attivo"
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-base ${attiva ? 'font-semibold text-dato' : 'font-medium'}`}>
                      {o.testo}
                    </span>
                    {o.dettaglio && <span className="num block truncate text-[13px] text-tenue">{o.dettaglio}</span>}
                  </span>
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

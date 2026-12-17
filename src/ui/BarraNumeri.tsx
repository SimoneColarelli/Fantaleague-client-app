import type { ReactNode } from 'react';
import { numero } from './formato';
import { IconaAvanti } from './Icone';

export interface VoceBarra {
  etichetta: string;
  valore: ReactNode;
  /** Riga piccola sotto l'etichetta, per esempio lo scostamento dalla media. */
  nota?: ReactNode;
  /** La casella si tocca e apre un pannello, per esempio l'elenco dei cambi. */
  apri?: { onClick: () => void; descrizione: string };
}

/**
 * Barra di numeri come quella della dashboard di Leghe Fantacalcio: un
 * riquadro scuro diviso in colonne, ognuna con il numero grande e
 * l'etichetta sotto.
 */
export function BarraNumeri({
  etichetta,
  voci,
  sfondo = 'bg-superficie',
  className = '',
}: {
  /** Nome della barra per gli screen reader. */
  etichetta: string;
  voci: VoceBarra[];
  /** Dentro un pannello scuro serve uno sfondo più chiaro. */
  sfondo?: string;
  className?: string;
}) {
  return (
    <dl aria-label={etichetta} className={`flex rounded-3xl py-4 ${sfondo} ${className}`}>
      {voci.map((v, i) => (
        <div
          key={v.etichetta}
          className={`flex min-w-0 flex-1 flex-col items-center justify-center px-2 text-center ${i > 0 ? 'border-l border-linea' : ''} ${v.apri ? 'group relative' : ''}`}
        >
          <dt
            className={`order-2 mt-0.5 flex max-w-full items-center text-[13px] text-secondario ${v.apri ? 'transition-colors group-hover:text-primario' : ''}`}
          >
            <span className="truncate">{v.etichetta}</span>
            {v.apri && <IconaAvanti className="-mr-1 size-3.5 flex-none" />}
          </dt>
          <dd className="num order-1 text-2xl leading-8 font-bold tracking-tight">
            {v.apri ? (
              // Il pulsante copre tutta la casella, così si tocca ovunque.
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={v.apri.onClick}
                className="rounded-lg outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:outline-2 focus-visible:after:outline-testo"
              >
                {v.valore}
                <span className="sr-only">: {v.apri.descrizione}</span>
              </button>
            ) : (
              v.valore
            )}
          </dd>
          {v.nota !== undefined && <dd className="num order-3 mt-0.5 text-xs">{v.nota}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** Un importo in grande con l'unità di misura accanto, più piccola. */
export function InFm({ valore }: { valore: number }) {
  return (
    <>
      {numero(valore)}
      <span className="ml-1 text-sm font-semibold text-tenue">fm</span>
    </>
  );
}

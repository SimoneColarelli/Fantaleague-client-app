import type { ReactNode } from 'react';

export interface VoceBarra {
  etichetta: string;
  valore: ReactNode;
  /** Riga piccola sotto l'etichetta, per esempio lo scostamento dalla media. */
  nota?: ReactNode;
}

/**
 * Barra di numeri come quella della dashboard di Leghe Fantacalcio: un
 * riquadro scuro diviso in colonne, ognuna con il numero grande e
 * l'etichetta sotto.
 */
export function BarraNumeri({
  etichetta,
  voci,
  className = '',
}: {
  /** Nome della barra per gli screen reader. */
  etichetta: string;
  voci: VoceBarra[];
  className?: string;
}) {
  return (
    <dl aria-label={etichetta} className={`flex rounded-3xl bg-superficie py-4 ${className}`}>
      {voci.map((v, i) => (
        <div
          key={v.etichetta}
          className={`flex min-w-0 flex-1 flex-col items-center justify-center px-2 text-center ${i > 0 ? 'border-l border-linea' : ''}`}
        >
          <dt className="order-2 mt-0.5 max-w-full truncate text-[13px] text-secondario">{v.etichetta}</dt>
          <dd className="num order-1 text-2xl leading-8 font-bold tracking-tight">{v.valore}</dd>
          {v.nota !== undefined && <dd className="num order-3 mt-0.5 text-xs">{v.nota}</dd>}
        </div>
      ))}
    </dl>
  );
}

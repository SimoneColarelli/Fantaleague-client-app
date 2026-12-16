/**
 * Controllo a segmenti come quelli di Fantacalcio.it: una pillola scura con
 * le scelte affiancate e quella attiva piena di blu. Se non c'è spazio, scorre.
 */
export function Segmenti<T extends string>({
  etichetta,
  valore,
  opzioni,
  onCambia,
  className = '',
}: {
  /** Nome del gruppo per gli screen reader. */
  etichetta: string;
  valore: T;
  /** `scelta`: colori del segmento scelto, se non è il blu di sempre. */
  opzioni: { valore: T; testo: string; scelta?: string }[];
  onCambia: (valore: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={etichetta}
      className={`senza-barra flex gap-1 overflow-x-auto rounded-full bg-superficie p-1 ${className}`}
    >
      {opzioni.map((o) => {
        const scelta = o.valore === valore;
        return (
          <button
            key={o.valore}
            type="button"
            aria-pressed={scelta}
            onClick={() => onCambia(o.valore)}
            className={`h-9 flex-auto rounded-full px-2 text-[13px] font-medium whitespace-nowrap transition-colors ${
              scelta ? (o.scelta ?? 'bg-accento text-white') : 'text-secondario hover:bg-rialzo hover:text-testo'
            }`}
          >
            {o.testo}
          </button>
        );
      })}
    </div>
  );
}

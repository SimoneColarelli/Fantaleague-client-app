import { IconaCerca, IconaChiudi, IconaGiu } from './Icone';

/** Testo confrontabile senza maiuscole né accenti. */
export function semplice(testo: string): string {
  return testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const SELECT =
  'h-11 w-full min-w-0 appearance-none truncate rounded-full bg-superficie pr-9 pl-4 text-sm text-testo transition-colors hover:bg-rialzo';

/** Menu a tendina di un filtro, con l'etichetta letta dagli screen reader. */
export function Selezione({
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

/** Campo di ricerca con la lente e il pulsante per cancellare. */
export function CampoRicerca({
  etichetta,
  valore,
  onCambia,
  segnaposto,
  className = '',
}: {
  etichetta: string;
  valore: string;
  onCambia: (valore: string) => void;
  segnaposto: string;
  className?: string;
}) {
  return (
    <label className={`relative block ${className}`}>
      <span className="sr-only">{etichetta}</span>
      <IconaCerca className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-secondario" />
      <input
        type="search"
        value={valore}
        onChange={(e) => onCambia(e.target.value)}
        placeholder={segnaposto}
        enterKeyHint="search"
        className="h-11 w-full rounded-full bg-superficie pr-10 pl-10 text-sm text-testo transition-colors outline-none hover:bg-rialzo focus-visible:outline-2 focus-visible:outline-testo [&::-webkit-search-cancel-button]:hidden"
      />
      {valore && (
        <button
          type="button"
          onClick={() => onCambia('')}
          aria-label="Cancella la ricerca"
          className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-full text-secondario hover:text-testo"
        >
          <IconaChiudi className="size-4" />
        </button>
      )}
    </label>
  );
}

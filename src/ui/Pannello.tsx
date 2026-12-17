import { IconaChiudi } from './Icone';

/**
 * Testata dei pannelli che salgono dal basso (al centro sui desktop): la
 * maniglia, il titolo e la ×. Resta in vista mentre l'elenco sotto scorre.
 */
export function TestataPannello({
  id,
  titolo,
  sottotitolo,
  onChiudi,
}: {
  /** Id del titolo, per `aria-labelledby` del pannello. */
  id: string;
  titolo: string;
  sottotitolo?: string;
  onChiudi: () => void;
}) {
  return (
    <div className="sticky top-0 z-10 bg-superficie pt-2 lg:pt-0">
      <div aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-controllo lg:hidden" />
      <header className="flex items-center gap-3 px-5 pt-3 pb-2 lg:pt-5">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="text-lg font-semibold">
            {titolo}
          </h2>
          {sottotitolo && <p className="truncate text-[13px] text-tenue">{sottotitolo}</p>}
        </div>
        <button
          type="button"
          onClick={onChiudi}
          aria-label="Chiudi"
          className="-mr-2 grid size-10 flex-none place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
        >
          <IconaChiudi className="size-5" />
        </button>
      </header>
    </div>
  );
}

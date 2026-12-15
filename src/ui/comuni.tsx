import type { ReactNode } from 'react';

/** Titolo della schermata, con una riga sotto e le azioni a destra. */
export function TitoloPagina({
  titolo,
  sottotitolo,
  azioni,
}: {
  titolo: ReactNode;
  sottotitolo?: ReactNode;
  azioni?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <div className="min-w-0">
        <h1 className="text-[22px] leading-7 font-semibold tracking-tight">{titolo}</h1>
        {sottotitolo && <div className="mt-1 text-sm text-secondario">{sottotitolo}</div>}
      </div>
      {azioni && <div className="flex shrink-0 items-center gap-2">{azioni}</div>}
    </div>
  );
}

type Tono = 'neutro' | 'positivo' | 'negativo' | 'avviso';

const TONI: Record<Tono, string> = {
  neutro: 'bg-rialzo text-secondario',
  positivo: 'bg-positivo-fondo text-positivo',
  negativo: 'bg-negativo-fondo text-negativo',
  avviso: 'bg-avviso-fondo text-avviso',
};

/** Etichetta di stato dentro una riga o accanto a un valore. */
export function Pillola({ tono = 'neutro', children }: { tono?: Tono; children: ReactNode }) {
  return (
    <span
      className={`inline-flex h-[22px] flex-none items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap ${TONI[tono]}`}
    >
      {children}
    </span>
  );
}

/** Errore dentro il blocco che non si è caricato, con "Riprova". */
export function BloccoErrore({ messaggio, onRiprova }: { messaggio: string; onRiprova?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-superficie px-5 py-4">
      <p className="text-sm text-secondario">
        <span className="font-medium text-negativo">Non riesco a caricare i dati.</span> {messaggio}
      </p>
      {onRiprova && (
        <button
          type="button"
          onClick={onRiprova}
          className="h-9 rounded-full px-4 text-sm font-medium text-testo transition-colors hover:bg-rialzo active:bg-attivo"
        >
          Riprova
        </button>
      )}
    </div>
  );
}

/** Barra grigia al posto di un valore in caricamento, alla sua altezza reale. */
export function Barra({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`block rounded bg-rialzo ${className}`} />;
}

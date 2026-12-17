// Azioni e voci dell'area admin, ognuna con la sua icona e la sua tinta: le stesse
// nella home, nella scelta del tipo di operazione e nelle card delle
// operazioni registrate, così si riconoscono a colpo d'occhio.

import type { ComponentType, SVGProps } from 'react';
import type { TipoOperazione } from '../shared/api';
import {
  IconaAggiornamento,
  IconaBackup,
  IconaFasce,
  IconaImpostazioni,
  IconaRegolamento,
  IconaSquadre,
  IconaAsta,
  IconaConvocati,
  IconaFinePrestito,
  IconaListone,
  IconaMovimentoFm,
  IconaOperazioni,
  IconaPrestiti,
  IconaProlungamento,
  IconaQuotazioni,
  IconaScadenze,
  IconaSvincolo,
} from '../ui/Icone';

export interface Azione {
  Icona: ComponentType<SVGProps<SVGSVGElement>>;
  /** Cerchio dell'icona: la tinta chiara su un fondo della stessa tinta. */
  bolla: string;
}

// Classi scritte per intero: Tailwind le trova solo così.
export const AZIONI = {
  convocati: { Icona: IconaConvocati, bolla: 'bg-op-convocati/15 text-op-convocati' },
  scambio: { Icona: IconaOperazioni, bolla: 'bg-op-scambio/15 text-op-scambio' },
  prestiti: { Icona: IconaPrestiti, bolla: 'bg-op-prestiti/15 text-op-prestiti' },
  svincolo: { Icona: IconaSvincolo, bolla: 'bg-op-svincolo/15 text-op-svincolo' },
  prolungamento: { Icona: IconaProlungamento, bolla: 'bg-op-prolungamento/15 text-op-prolungamento' },
  'fine-prestito': { Icona: IconaFinePrestito, bolla: 'bg-op-fine-prestito/15 text-op-fine-prestito' },
  'movimento-fm': { Icona: IconaMovimentoFm, bolla: 'bg-op-movimento/15 text-op-movimento' },
  aggiornamenti: { Icona: IconaAggiornamento, bolla: 'bg-op-aggiornamento/15 text-op-aggiornamento' },
  // I tre aggiornamenti dal listone: la tinta degli aggiornamenti, ognuno con la sua icona.
  'aggiornamento-totale': { Icona: IconaAggiornamento, bolla: 'bg-op-aggiornamento/15 text-op-aggiornamento' },
  'aggiornamento-quotazioni': { Icona: IconaQuotazioni, bolla: 'bg-op-aggiornamento/15 text-op-aggiornamento' },
  'aggiornamento-listone': { Icona: IconaListone, bolla: 'bg-op-aggiornamento/15 text-op-aggiornamento' },
  asta: { Icona: IconaAsta, bolla: 'bg-op-asta/15 text-op-asta' },
  scadenze: { Icona: IconaScadenze, bolla: 'bg-op-scadenze/15 text-op-scadenze' },
  // Le voci delle impostazioni.
  parametri: { Icona: IconaImpostazioni, bolla: 'bg-imp-parametri/15 text-imp-parametri' },
  fasce: { Icona: IconaFasce, bolla: 'bg-imp-fasce/15 text-imp-fasce' },
  fantasquadre: { Icona: IconaSquadre, bolla: 'bg-imp-squadre/15 text-imp-squadre' },
  regolamento: { Icona: IconaRegolamento, bolla: 'bg-imp-regolamento/15 text-imp-regolamento' },
  backup: { Icona: IconaBackup, bolla: 'bg-imp-backup/15 text-imp-backup' },
} satisfies Record<string, Azione>;

export type IdAzione = keyof typeof AZIONI;

/** L'azione che ha registrato un'operazione. */
export const AZIONE_DEL_TIPO: Record<TipoOperazione, IdAzione> = {
  asta: 'asta',
  scambio_definitivo: 'scambio',
  scambio_prestiti: 'prestiti',
  svincolo: 'svincolo',
  prolungamento: 'prolungamento',
  fine_prestito: 'fine-prestito',
  movimento_fm: 'movimento-fm',
  scadenze_contratti: 'scadenze',
  aggiornamento_totale: 'aggiornamento-totale',
  aggiornamento_quotazioni: 'aggiornamento-quotazioni',
  aggiornamento_serie_a: 'aggiornamento-listone',
};

/** L'icona dell'azione in un cerchio della sua tinta. */
export function Bolla({ azione, piccola = false }: { azione: IdAzione; piccola?: boolean }) {
  const { Icona, bolla } = AZIONI[azione];
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-full ${bolla} ${piccola ? 'size-8' : 'size-11'}`}
    >
      <Icona className={piccola ? 'size-4' : 'size-[22px]'} />
    </span>
  );
}

/**
 * Riquadro che apre la modale di un'azione: l'icona colorata e sotto il nome.
 * `rialzata` dentro una card, dove serve uno sfondo più chiaro.
 */
export function Tessera({
  azione,
  etichetta,
  onClick,
  rialzata = false,
}: {
  azione: IdAzione;
  etichetta: string;
  onClick: () => void;
  rialzata?: boolean;
}) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onClick}
      className={`flex flex-col items-center gap-2 rounded-2xl px-1 pt-3 pb-2.5 text-center transition-colors ${
        rialzata ? 'bg-rialzo hover:bg-attivo active:bg-controllo' : 'bg-superficie hover:bg-rialzo active:bg-attivo'
      }`}
    >
      <Bolla azione={azione} />
      <span className="text-[13px] leading-4 font-semibold">{etichetta}</span>
    </button>
  );
}

// Azioni dell'area admin, ognuna con la sua icona e la sua tinta: le stesse
// nella home, nella scelta del tipo di operazione e nelle card delle
// operazioni registrate, così si riconoscono a colpo d'occhio.

import type { ComponentType, SVGProps } from 'react';
import type { TipoOperazione } from '../shared/api';
import {
  IconaAggiornamento,
  IconaAsta,
  IconaConvocati,
  IconaFinePrestito,
  IconaMovimentoFm,
  IconaOperazioni,
  IconaPrestiti,
  IconaProlungamento,
  IconaScadenze,
  IconaSvincolo,
} from '../ui/Icone';

export interface Azione {
  Icona: ComponentType<SVGProps<SVGSVGElement>>;
  /** Cerchio dell'icona: la tinta chiara su un fondo della stessa tinta. */
  bolla: string;
  /** Bordo della scelta attiva. */
  anello: string;
}

// Classi scritte per intero: Tailwind le trova solo così.
export const AZIONI = {
  convocati: {
    Icona: IconaConvocati,
    bolla: 'bg-op-convocati/15 text-op-convocati',
    anello: 'ring-op-convocati',
  },
  scambio: { Icona: IconaOperazioni, bolla: 'bg-op-scambio/15 text-op-scambio', anello: 'ring-op-scambio' },
  prestiti: { Icona: IconaPrestiti, bolla: 'bg-op-prestiti/15 text-op-prestiti', anello: 'ring-op-prestiti' },
  svincolo: { Icona: IconaSvincolo, bolla: 'bg-op-svincolo/15 text-op-svincolo', anello: 'ring-op-svincolo' },
  prolungamento: {
    Icona: IconaProlungamento,
    bolla: 'bg-op-prolungamento/15 text-op-prolungamento',
    anello: 'ring-op-prolungamento',
  },
  'fine-prestito': {
    Icona: IconaFinePrestito,
    bolla: 'bg-op-fine-prestito/15 text-op-fine-prestito',
    anello: 'ring-op-fine-prestito',
  },
  'movimento-fm': {
    Icona: IconaMovimentoFm,
    bolla: 'bg-op-movimento/15 text-op-movimento',
    anello: 'ring-op-movimento',
  },
  aggiornamenti: {
    Icona: IconaAggiornamento,
    bolla: 'bg-op-aggiornamento/15 text-op-aggiornamento',
    anello: 'ring-op-aggiornamento',
  },
  asta: { Icona: IconaAsta, bolla: 'bg-op-asta/15 text-op-asta', anello: 'ring-op-asta' },
  scadenze: { Icona: IconaScadenze, bolla: 'bg-op-scadenze/15 text-op-scadenze', anello: 'ring-op-scadenze' },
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
  aggiornamento_totale: 'aggiornamenti',
  aggiornamento_quotazioni: 'aggiornamenti',
  aggiornamento_serie_a: 'aggiornamenti',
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

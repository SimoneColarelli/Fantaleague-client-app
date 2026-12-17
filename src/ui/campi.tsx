// Campi dei moduli dell'area admin.
// 16 px nei campi, così il telefono non ingrandisce la pagina.

import type { ReactNode } from 'react';

/** Campo di testo o numero: 16 px, così il telefono non ingrandisce la pagina. */
const CAMPO =
  'h-11 w-full min-w-0 rounded-xl px-3.5 text-base text-testo transition-colors outline-none placeholder:text-tenue focus-visible:outline-2 focus-visible:outline-testo disabled:opacity-60';
/** Campo su una superficie. */
export const CLASSE_CAMPO = `${CAMPO} bg-rialzo hover:bg-attivo`;
/** Campo dentro un riquadro già rialzato. */
export const CLASSE_CAMPO_RIALZATO = `${CAMPO} bg-attivo hover:bg-controllo`;
/** Rialzato sul telefono, dove sta in un riquadro; su una superficie dagli schermi medi in su. */
export const CLASSE_CAMPO_RIALZATO_TELEFONO = `${CAMPO} bg-attivo hover:bg-controllo sm:bg-rialzo sm:hover:bg-attivo`;

export function Campo({
  etichetta,
  aiuto,
  children,
  className = '',
}: {
  etichetta: string;
  aiuto?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-sm text-secondario">{etichetta}</span>
      {children}
      {aiuto && <span className="mt-1.5 block text-xs text-tenue">{aiuto}</span>}
    </label>
  );
}

// Campi dei moduli, comuni all'area admin e ai simulatori pubblici.
// 16 px nei campi, così il telefono non ingrandisce la pagina.

import type { ReactNode } from 'react';
import type { Pagamento } from '../domain/controlli';
import { RUOLI } from '../domain/tipi';
import { NOMI_RUOLI } from '../public/giocatori/elenco';
import type { VistaGiocatore, VistaLega } from '../shared/lega';
import { numero } from './formato';
import { IconaChiudi, IconaGiu } from './Icone';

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

/** Menu per aggiungere un giocatore, diviso per ruolo; si azzera dopo ogni scelta. */
export function AggiungiGiocatore({
  etichetta,
  opzioni,
  testoOpzione = (g) => `${g.contratto.giocatore.nome} · valore ${numero(g.contratto.valoreSvincolo)}`,
  onAggiungi,
}: {
  etichetta: string;
  opzioni: VistaGiocatore[];
  testoOpzione?: (g: VistaGiocatore) => string;
  onAggiungi: (g: VistaGiocatore) => void;
}) {
  return (
    <label className="relative block">
      <span className="sr-only">{etichetta}</span>
      <select
        value=""
        disabled={opzioni.length === 0}
        onChange={(e) => {
          const g = opzioni.find((o) => o.contratto.id === Number(e.target.value));
          if (g) onAggiungi(g);
        }}
        className={`${CLASSE_CAMPO} appearance-none pr-10 text-secondario`}
      >
        <option value="">{opzioni.length > 0 ? `${etichetta}…` : 'Nessun giocatore disponibile'}</option>
        {RUOLI.map((ruolo) => {
          const delRuolo = opzioni.filter((g) => g.contratto.giocatore.ruolo === ruolo);
          if (delRuolo.length === 0) return null;
          return (
            <optgroup key={ruolo} label={NOMI_RUOLI[ruolo]}>
              {delRuolo.map((g) => (
                <option key={g.contratto.id} value={g.contratto.id}>
                  {testoOpzione(g)}
                </option>
              ))}
            </optgroup>
          );
        })}
      </select>
      <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
    </label>
  );
}

/** Giocatore scelto in un modulo, con i suoi campi e il pulsante per toglierlo. */
export function GiocatoreScelto({
  g,
  dettaglio,
  onTogli,
  children,
}: {
  g: VistaGiocatore;
  dettaglio: string;
  onTogli: () => void;
  children?: ReactNode;
}) {
  const nome = g.contratto.giocatore.nome;
  return (
    <li className="rounded-xl bg-rialzo py-2 pr-1 pl-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">
            {nome} <span className="text-xs font-normal text-tenue">{g.contratto.giocatore.ruolo}</span>
          </p>
          <p className="num truncate text-xs text-tenue">{dettaglio}</p>
        </div>
        <button
          type="button"
          onClick={onTogli}
          aria-label={`Togli ${nome}`}
          className="grid size-10 flex-none place-items-center rounded-full text-secondario transition-colors hover:bg-attivo hover:text-testo"
        >
          <IconaChiudi className="size-4" />
        </button>
      </div>
      {children && <div className="mt-1 mb-1 grid grid-cols-2 gap-2 pr-2">{children}</div>}
    </li>
  );
}

/** Campo numerico intero dentro un giocatore scelto. */
export function CampoNumeroRialzato({
  etichetta,
  valore,
  onCambia,
  segnaposto,
}: {
  etichetta: string;
  valore: string;
  onCambia: (v: string) => void;
  segnaposto?: string;
}) {
  return (
    <Campo etichetta={etichetta}>
      <input
        inputMode="numeric"
        value={valore}
        onChange={(e) => onCambia(e.target.value.replace(/\D/g, ''))}
        placeholder={segnaposto}
        className={`${CLASSE_CAMPO_RIALZATO} num`}
      />
    </Campo>
  );
}

export function SceltaSquadra({
  etichetta,
  valore,
  onCambia,
  lega,
}: {
  etichetta: string;
  valore: number;
  onCambia: (id: number) => void;
  lega: VistaLega;
}) {
  return (
    <Campo etichetta={etichetta}>
      <span className="relative block">
        <select
          value={valore}
          onChange={(e) => onCambia(Number(e.target.value))}
          className={`${CLASSE_CAMPO} appearance-none pr-10`}
        >
          {lega.squadre.map((s) => (
            <option key={s.squadra.id} value={s.squadra.id}>
              {s.squadra.nome} · {numero(s.squadra.fm)} FM
            </option>
          ))}
        </select>
        <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
      </span>
    </Campo>
  );
}

export interface ValorePagamento {
  /** Id della squadra che paga, 0 se nessuna. */
  pagatoDa: number;
  importo: string;
}

export const NESSUN_PAGAMENTO: ValorePagamento = { pagatoDa: 0, importo: '' };

/** `undefined` se il pagamento è scelto ma l'importo manca. */
export function pagamentoRichiesta(p: ValorePagamento): Pagamento | null | undefined {
  if (p.pagatoDa === 0) return null;
  const importo = Number(p.importo);
  return p.importo !== '' && Number.isInteger(importo) ? { importo, pagatoDa: p.pagatoDa } : undefined;
}

export function CampoPagamento({
  etichetta,
  aiuto,
  squadre,
  valore,
  onCambia,
  lega,
}: {
  etichetta: string;
  aiuto?: string;
  squadre: [number, number];
  valore: ValorePagamento;
  onCambia: (v: ValorePagamento) => void;
  lega: VistaLega;
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm text-secondario">{etichetta}</legend>
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-2">
        <span className="relative block min-w-0">
          <select
            aria-label={`${etichetta}: chi paga`}
            value={valore.pagatoDa}
            onChange={(e) => onCambia({ ...valore, pagatoDa: Number(e.target.value) })}
            className={`${CLASSE_CAMPO} appearance-none pr-10`}
          >
            <option value={0}>Nessuno</option>
            {squadre.map((id) => (
              <option key={id} value={id}>
                Paga {lega.nomi.get(id)}
              </option>
            ))}
          </select>
          <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
        </span>
        <input
          aria-label={`${etichetta}: FM`}
          inputMode="numeric"
          value={valore.importo}
          disabled={valore.pagatoDa === 0}
          onChange={(e) => onCambia({ ...valore, importo: e.target.value.replace(/\D/g, '') })}
          placeholder="FM"
          className={`${CLASSE_CAMPO} num`}
        />
      </div>
      {aiuto && <p className="mt-1.5 text-xs text-tenue">{aiuto}</p>}
    </fieldset>
  );
}

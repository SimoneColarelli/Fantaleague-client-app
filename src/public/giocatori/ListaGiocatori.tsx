import { useMemo, useState } from 'react';
import type { VistaGiocatore, VistaLega } from '../../shared/lega';
import { conSegno, data, numero } from '../../ui/formato';
import { posizioneMantra, RuoliMantra } from '../../ui/RuoliMantra';

export type Ordine = 'ruolo' | 'scadenza' | 'dq' | 'valore';

type Confronto = (a: VistaGiocatore, b: VistaGiocatore) => number;

/** Per ruolo Mantra, poi per valore, poi per nome. */
const perRuolo: Confronto = (a, b) =>
  posizioneMantra(a.contratto.giocatore) - posizioneMantra(b.contratto.giocatore) ||
  b.contratto.valoreSvincolo - a.contratto.valoreSvincolo ||
  a.contratto.giocatore.nome.localeCompare(b.contratto.giocatore.nome, 'it');

const per: Record<Ordine, Confronto> = {
  ruolo: perRuolo,
  scadenza: (a, b) => a.contratto.scadenza.localeCompare(b.contratto.scadenza) || perRuolo(a, b),
  dq: (a, b) => b.contratto.dq - a.contratto.dq || perRuolo(a, b),
  valore: (a, b) => b.contratto.valoreSvincolo - a.contratto.valoreSvincolo || perRuolo(a, b),
};

/** Colonne: giocatore, poi (dagli schermi medi) quotazione e acquisto, poi scadenza, dq e valore. */
const GRIGLIA =
  'grid grid-cols-[minmax(0,1fr)_40px_36px_48px] items-center gap-x-3 md:grid-cols-[minmax(0,1fr)_56px_96px_56px_48px_64px] md:gap-x-4';

/** Il prestito da segnalare accanto al nome: le etichette servono solo a questo. */
function prestito(g: VistaGiocatore, lega: VistaLega, squadraId: number | undefined): string {
  const c = g.contratto;
  if (squadraId !== undefined && c.fantasquadraId !== squadraId) {
    return `In prestito da ${lega.nomi.get(c.fantasquadraId)}`;
  }
  if (g.inPrestito) return `In prestito a ${lega.nomi.get(g.listaId)}`;
  return '';
}

function Intestazione({
  colonna,
  ordine,
  onOrdina,
  className = '',
  children,
}: {
  colonna?: Ordine;
  ordine: Ordine;
  onOrdina: (o: Ordine) => void;
  className?: string;
  children: string;
}) {
  if (!colonna) return <span className={`text-xs text-tenue ${className}`}>{children}</span>;
  const attiva = colonna === ordine;
  const verso = colonna === 'scadenza' ? '↑' : '↓';
  return (
    <button
      type="button"
      onClick={() => onOrdina(colonna)}
      aria-pressed={attiva}
      className={`-my-2 py-2 text-xs transition-colors ${attiva ? 'font-medium text-dato' : 'text-tenue hover:text-secondario'} ${className}`}
    >
      {children}
      {attiva && colonna !== 'ruolo' && <span aria-hidden="true"> {verso}</span>}
    </button>
  );
}

/**
 * Lista dei giocatori come quella di Fantacalcio.it, senza foto: nome,
 * squadra di Serie A e ruoli Mantra a sinistra; scadenza, dq e valore di
 * svincolo (in evidenza) a destra. Si ordina toccando l'intestazione.
 */
export function ListaGiocatori({
  voci,
  lega,
  squadraId,
  etichetta,
  onApri,
  ordine: ordineEsterno,
  onOrdina,
}: {
  voci: VistaGiocatore[];
  lega: VistaLega;
  /** Lista di una fantasquadra; senza, l'elenco di tutta la lega mostra anche la fantasquadra. */
  squadraId?: number;
  /** Nome della lista per gli screen reader. */
  etichetta: string;
  onApri: (giocatoreId: number) => void;
  /** Ordine condiviso fra più liste della stessa pagina; senza, la lista ha il suo. */
  ordine?: Ordine;
  onOrdina?: (o: Ordine) => void;
}) {
  const [ordineInterno, setOrdineInterno] = useState<Ordine>('ruolo');
  const ordine = ordineEsterno ?? ordineInterno;
  const setOrdine = onOrdina ?? setOrdineInterno;
  const ordinati = useMemo(() => [...voci].sort(per[ordine]), [voci, ordine]);

  return (
    <div className="-mx-4 md:mx-0">
      <div className={`${GRIGLIA} h-10 border-b border-linea px-4 text-right md:px-3`}>
        <Intestazione colonna="ruolo" ordine={ordine} onOrdina={setOrdine} className="text-left">
          Giocatore
        </Intestazione>
        <Intestazione ordine={ordine} onOrdina={setOrdine} className="hidden md:block">
          Quot.
        </Intestazione>
        <Intestazione ordine={ordine} onOrdina={setOrdine} className="hidden md:block">
          Acquisto
        </Intestazione>
        <Intestazione colonna="scadenza" ordine={ordine} onOrdina={setOrdine}>
          Scad.
        </Intestazione>
        <Intestazione colonna="dq" ordine={ordine} onOrdina={setOrdine}>
          Dq
        </Intestazione>
        <Intestazione colonna="valore" ordine={ordine} onOrdina={setOrdine}>
          Valore
        </Intestazione>
      </div>
      <ul aria-label={etichetta}>
        {ordinati.map((g) => {
          const c = g.contratto;
          const nota = prestito(g, lega, squadraId);
          const fantasquadra = squadraId === undefined ? lega.nomi.get(c.fantasquadraId) : null;
          return (
            <li key={c.id} className="border-b border-linea">
              <button
                type="button"
                onClick={() => onApri(c.giocatore.id)}
                className={`${GRIGLIA} w-full px-4 py-3 text-left transition-colors hover:bg-superficie active:bg-rialzo md:px-3`}
              >
                <span className="min-w-0">
                  {/* Se l'etichetta non sta accanto al nome, va a capo sotto. */}
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="max-w-full truncate text-[17px] leading-6 font-semibold">{c.giocatore.nome}</span>
                    {nota && (
                      <span className="h-5 max-w-full truncate rounded-full bg-rialzo px-2 text-[11px] leading-5 font-medium text-secondario">
                        {nota}
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-sm text-tenue">
                    {c.giocatore.squadraSerieA}
                    {fantasquadra && ` · ${fantasquadra}`}
                    {g.stato === 'fuori_serie_a' && <span className="text-avviso"> · Fuori Serie A</span>}
                  </span>
                  <RuoliMantra giocatore={c.giocatore} className="mt-1.5" />
                </span>
                <span className="num hidden text-right text-secondario md:block">{numero(c.quotazione)}</span>
                <span className="num hidden text-right text-sm text-secondario md:block">
                  {numero(c.prezzoAcquisto)}
                  <span className="block text-xs text-tenue">{data(c.dataAcquisto)}</span>
                </span>
                <span className="num text-right text-secondario">{c.scadenza.slice(0, 4)}</span>
                <span className="num text-right text-secondario">{conSegno(c.dq)}</span>
                <span className="num text-right text-lg font-bold text-dato">{numero(c.valoreSvincolo)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

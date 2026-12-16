import { useMemo, useState } from 'react';
import type { VistaGiocatore, VistaLega } from '../../shared/lega';
import { conSegno, data, numero } from '../../ui/formato';
import { posizioneMantra, RuoliMantra } from '../../ui/RuoliMantra';

type Ordine = 'ruolo' | 'scadenza' | 'dq' | 'valore';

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

/** Etichetta di stato accanto ai ruoli: si accorcia se non c'è spazio. */
function Etichetta({ tono, children }: { tono: 'neutro' | 'avviso'; children: string }) {
  const colori = tono === 'avviso' ? 'bg-avviso-fondo text-avviso' : 'bg-rialzo text-secondario';
  return (
    <span className={`h-5 min-w-0 truncate rounded-full px-2 text-[11px] leading-5 font-medium ${colori}`}>
      {children}
    </span>
  );
}

/** Lo stato da segnalare in una riga; nessuno per un convocato della squadra. */
function stato(g: VistaGiocatore, lega: VistaLega, squadraId: number | undefined): string {
  const c = g.contratto;
  if (g.stato === 'fuori_serie_a') return 'Fuori Serie A';
  if (squadraId !== undefined && c.fantasquadraId !== squadraId) return `Di ${lega.nomi.get(c.fantasquadraId)}`;
  if (g.inPrestito) return `In prestito a ${lega.nomi.get(g.listaId)}`;
  if (g.stato === 'non_convocato') return 'Non convocato';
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
}: {
  voci: VistaGiocatore[];
  lega: VistaLega;
  /** Lista di una fantasquadra; senza, l'elenco di tutta la lega mostra anche la fantasquadra. */
  squadraId?: number;
  /** Nome della lista per gli screen reader. */
  etichetta: string;
  onApri: (giocatoreId: number) => void;
}) {
  const [ordine, setOrdine] = useState<Ordine>('ruolo');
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
          const nota = stato(g, lega, squadraId);
          const fantasquadra = squadraId === undefined ? lega.nomi.get(c.fantasquadraId) : null;
          return (
            <li key={c.id} className="border-b border-linea">
              <button
                type="button"
                onClick={() => onApri(c.giocatore.id)}
                className={`${GRIGLIA} w-full px-4 py-3 text-left transition-colors hover:bg-superficie active:bg-rialzo md:px-3`}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[17px] leading-6 font-semibold">{c.giocatore.nome}</span>
                  <span className="mt-0.5 block truncate text-sm text-tenue">
                    {c.giocatore.squadraSerieA}
                    {fantasquadra && ` · ${fantasquadra}`}
                  </span>
                  <span className="mt-1.5 flex min-w-0 items-center gap-2">
                    <RuoliMantra giocatore={c.giocatore} className="flex-none" />
                    {nota && <Etichetta tono={g.stato === 'fuori_serie_a' ? 'avviso' : 'neutro'}>{nota}</Etichetta>}
                  </span>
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

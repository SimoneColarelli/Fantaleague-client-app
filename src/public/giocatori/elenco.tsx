import type { Ruolo } from '../../domain/tipi';
import type { VistaGiocatore, VistaLega } from '../../shared/lega';
import { Pillola } from '../../ui/comuni';
import { conSegno, data, numero } from '../../ui/formato';

export const NOMI_RUOLI: Record<Ruolo, string> = {
  P: 'Portieri',
  D: 'Difensori',
  C: 'Centrocampisti',
  A: 'Attaccanti',
};

export const NOME_RUOLO: Record<Ruolo, string> = {
  P: 'Portiere',
  D: 'Difensore',
  C: 'Centrocampista',
  A: 'Attaccante',
};

/** Ruoli Mantra ("Dd/Dc"), o il ruolo classico se mancano. */
export function ruoliMantra(g: VistaGiocatore): string {
  const { ruoli, ruolo } = g.contratto.giocatore;
  return ruoli.length > 0 ? ruoli.join('/') : ruolo;
}

/** Scadenza come mese e anno: 2030-06-30 → "06/2030". */
export function meseAnno(d: string): string {
  const [anno, mese] = d.split('-');
  return `${mese}/${anno}`;
}

/** L'eccezione da segnalare in una riga; nessuna per un convocato. */
export function PillolaStato({ g }: { g: VistaGiocatore }) {
  if (g.stato === 'fuori_serie_a') return <Pillola tono="avviso">Fuori Serie A</Pillola>;
  if (g.stato === 'non_convocato') return <Pillola>Non convocato</Pillola>;
  return null;
}

/** Nella rosa di una squadra: da chi arriva un giocatore preso in prestito. */
function provenienza(g: VistaGiocatore, lega: VistaLega, squadraId: number | undefined): string | null {
  const c = g.contratto;
  if (squadraId === undefined || c.fantasquadraId === squadraId || !c.prestito) return null;
  return `In prestito da ${lega.nomi.get(c.fantasquadraId)} fino al ${data(c.prestito.dataFine)}`;
}

/** Nell'elenco della lega: a chi è prestato un giocatore. */
function destinazione(g: VistaGiocatore, lega: VistaLega): string | null {
  return g.inPrestito ? `in prestito a ${lega.nomi.get(g.listaId)}` : null;
}

export interface PropsElenco {
  voci: VistaGiocatore[];
  lega: VistaLega;
  /** Rosa di una squadra (`squadraId`) o elenco di tutta la lega. */
  squadraId?: number;
  /** Raggruppa per ruolo, con un'intestazione per gruppo. */
  perRuolo?: boolean;
  onApri: (giocatoreId: number) => void;
}

function gruppi(voci: VistaGiocatore[], perRuolo: boolean): { ruolo: Ruolo | null; voci: VistaGiocatore[] }[] {
  if (!perRuolo) return [{ ruolo: null, voci }];
  return (['P', 'D', 'C', 'A'] as const)
    .map((ruolo) => ({ ruolo, voci: voci.filter((g) => g.contratto.giocatore.ruolo === ruolo) }))
    .filter((g) => g.voci.length > 0);
}

/** Righe a due livelli per il telefono. */
export function RigheGiocatori({ voci, lega, squadraId, perRuolo = false, onApri }: PropsElenco) {
  return (
    <div className="rounded-2xl bg-superficie py-1">
      {gruppi(voci, perRuolo).map(({ ruolo, voci: righe }) => (
        <section key={ruolo ?? 'tutti'} aria-label={ruolo ? NOMI_RUOLI[ruolo] : undefined}>
          {ruolo && (
            <h3 className="px-4 pt-4 pb-1 text-[13px] font-medium text-secondario">
              {NOMI_RUOLI[ruolo]} <span className="num text-tenue">{righe.length}</span>
            </h3>
          )}
          <ul>
            {righe.map((g) => {
              const c = g.contratto;
              const lega_ = squadraId === undefined;
              const nota = lega_ ? destinazione(g, lega) : provenienza(g, lega, squadraId);
              const riga = [
                lega_ ? lega.nomi.get(c.fantasquadraId) : null,
                ruoliMantra(g),
                c.giocatore.squadraSerieA,
                lega_ ? null : `scade ${meseAnno(c.scadenza)}`,
              ]
                .filter(Boolean)
                .join(' · ');
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onApri(c.giocatore.id)}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-rialzo active:bg-attivo"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-base font-medium">{c.giocatore.nome}</span>
                        <PillolaStato g={g} />
                      </span>
                      <span className="mt-0.5 block truncate text-[13px] text-tenue">{riga}</span>
                      {nota && <span className="block truncate text-[13px] text-secondario">{nota}</span>}
                    </span>
                    <span className="flex-none text-right">
                      <span className="num block text-base font-medium">{numero(c.valoreSvincolo)}</span>
                      <span className="num block text-[13px] text-tenue">dq {conSegno(c.dq)}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const TH = 'h-10 px-3 text-xs font-normal text-tenue';
const TH_NUM = `${TH} text-right`;
const TD = 'px-3 py-2 align-middle';
const TD_NUM = `${TD} num text-right`;

/** Tabella per gli schermi da 768px in su. */
export function TabellaGiocatori({ voci, lega, squadraId, perRuolo = false, onApri }: PropsElenco) {
  const lega_ = squadraId === undefined;
  const colonne = lega_ ? 9 : 8;
  return (
    <div className="rounded-2xl bg-superficie px-2 pb-2">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="text-left">
            <th scope="col" className={`${TH} sticky top-14 z-10 bg-superficie lg:top-0`}>
              Giocatore
            </th>
            {lega_ && (
              <th scope="col" className={`${TH} sticky top-14 z-10 bg-superficie lg:top-0`}>
                Fantasquadra
              </th>
            )}
            <th scope="col" className={`${TH} sticky top-14 z-10 bg-superficie lg:top-0`}>
              Ruoli
            </th>
            <th scope="col" className={`${TH_NUM} sticky top-14 z-10 hidden bg-superficie lg:top-0 lg:table-cell`}>
              Acquisto
            </th>
            <th scope="col" className={`${TH_NUM} sticky top-14 z-10 bg-superficie lg:top-0`}>
              Quot.
            </th>
            <th scope="col" className={`${TH_NUM} sticky top-14 z-10 bg-superficie lg:top-0`}>
              Dq
            </th>
            <th scope="col" className={`${TH_NUM} sticky top-14 z-10 bg-superficie lg:top-0`}>
              Valore
            </th>
            <th scope="col" className={`${TH_NUM} sticky top-14 z-10 hidden bg-superficie lg:top-0 lg:table-cell`}>
              Scadenza
            </th>
            <th scope="col" className={`${TH} sticky top-14 z-10 bg-superficie lg:top-0`}>
              Stato
            </th>
          </tr>
        </thead>
        {gruppi(voci, perRuolo).map(({ ruolo, voci: righe }) => (
          <tbody key={ruolo ?? 'tutti'}>
            {ruolo && (
              <tr>
                <th scope="colgroup" colSpan={colonne} className="px-3 pt-5 pb-2 text-left text-[13px] font-medium text-secondario">
                  {NOMI_RUOLI[ruolo]} <span className="num text-tenue">{righe.length}</span>
                </th>
              </tr>
            )}
            {righe.map((g) => {
              const c = g.contratto;
              const nota = lega_ ? destinazione(g, lega) : provenienza(g, lega, squadraId);
              return (
                <tr
                  key={c.id}
                  onClick={() => onApri(c.giocatore.id)}
                  className="cursor-pointer border-t border-linea transition-colors hover:bg-rialzo"
                >
                  <td className={`${TD} max-w-0 w-[34%]`}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onApri(c.giocatore.id);
                      }}
                      className="block max-w-full truncate text-left font-medium hover:underline"
                    >
                      {c.giocatore.nome}
                    </button>
                    <span className="block truncate text-xs text-tenue">
                      {c.giocatore.squadraSerieA}
                      {nota && <span className="text-secondario"> · {nota}</span>}
                    </span>
                  </td>
                  {lega_ && <td className={`${TD} whitespace-nowrap text-secondario`}>{lega.nomi.get(c.fantasquadraId)}</td>}
                  <td className={`${TD} whitespace-nowrap text-secondario`}>{ruoliMantra(g)}</td>
                  <td className={`${TD_NUM} hidden lg:table-cell`}>
                    {numero(c.prezzoAcquisto)}
                    <span className="block text-xs text-tenue">{data(c.dataAcquisto)}</span>
                  </td>
                  <td className={TD_NUM}>{numero(c.quotazione)}</td>
                  <td className={`${TD_NUM} text-secondario`}>{conSegno(c.dq)}</td>
                  <td className={`${TD_NUM} font-medium`}>{numero(c.valoreSvincolo)}</td>
                  <td className={`${TD_NUM} hidden text-secondario lg:table-cell`}>{data(c.scadenza)}</td>
                  <td className={TD}>
                    {g.stato === 'convocato' ? (
                      <span className="text-tenue">Convocato</span>
                    ) : (
                      <PillolaStato g={g} />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    </div>
  );
}

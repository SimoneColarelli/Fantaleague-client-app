// I cambi dei convocati del periodo in corso di una fantasquadra, in un
// pannello che sale dal basso (al centro sui desktop). Si apre dal contatore
// dei cambi: nella pagina della fantasquadra e nelle Rose dell'area admin.

import { useId, type RefObject } from 'react';
import type { CambioConvocatoApi } from '../shared/api';
import { plurale } from './formato';
import { TestataPannello } from './Pannello';
import { RuoliMantra } from './RuoliMantra';

const momento = new Intl.DateTimeFormat('it-IT', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Rome',
});
const giorno = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', timeZone: 'Europe/Rome' });

/** A mercato chiuso, la squadra ha usato tutti i cambi del periodo. */
export function cambiFiniti(usati: number, max: number, mercatoAperto: boolean): boolean {
  return !mercatoAperto && usati >= max;
}

/** I cambi salvati insieme (stesso istante), dal salvataggio più recente. */
function perSalvataggio(cambi: CambioConvocatoApi[]): { il: string; cambi: CambioConvocatoApi[] }[] {
  const gruppi: { il: string; cambi: CambioConvocatoApi[] }[] = [];
  for (const c of cambi) {
    const ultimo = gruppi.at(-1);
    if (ultimo?.il === c.il) ultimo.cambi.push(c);
    else gruppi.push({ il: c.il, cambi: [c] });
  }
  return gruppi;
}

export function PannelloCambi({
  pannello,
  squadra,
  cambi,
  usati,
  max,
  mercatoAperto,
  inizioPeriodo,
}: {
  pannello: RefObject<HTMLDialogElement | null>;
  squadra: string;
  /** I cambi della squadra nel periodo, dal più recente. */
  cambi: CambioConvocatoApi[];
  /** Cambi che contano per il limite. */
  usati: number;
  max: number;
  mercatoAperto: boolean;
  inizioPeriodo: string | null;
}) {
  const idTitolo = useId();
  const chiudi = () => pannello.current?.close();
  const gruppi = perSalvataggio(cambi);
  const dal = inizioPeriodo ? ` dal ${giorno.format(new Date(inizioPeriodo))}` : '';

  return (
    <dialog
      ref={pannello}
      className="pannello pannello-scelta"
      aria-labelledby={idTitolo}
      onClick={(e) => {
        // Un clic fuori dal pannello (sullo sfondo) lo chiude.
        if (e.target === e.currentTarget) chiudi();
      }}
    >
      <TestataPannello id={idTitolo} titolo="Cambi dei convocati" sottotitolo={squadra} onChiudi={chiudi} />
      <div className="space-y-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <p className="text-sm text-secondario">
          {mercatoAperto ? (
            `Mercato aperto${dal}: i cambi sono liberi e non contano.`
          ) : (
            <>
              Mercato chiuso{dal}:{' '}
              <span
                className={`font-semibold ${cambiFiniti(usati, max, mercatoAperto) ? 'text-avviso' : 'text-testo'}`}
              >
                {plurale(usati, 'cambio usato', 'cambi usati')} su {max}
                {cambiFiniti(usati, max, mercatoAperto) && ', cambi finiti'}
              </span>
              . Conta ogni giocatore che entra tra i convocati; chi esce non conta.
            </>
          )}
        </p>
        {gruppi.length === 0 ? (
          <p className="rounded-2xl bg-rialzo px-4 py-4 text-sm text-tenue">Nessun cambio in questo periodo.</p>
        ) : (
          <ol className="space-y-2.5">
            {gruppi.map((g) => {
              const contati = g.cambi.filter((c) => c.conteggiato).length;
              return (
                <li key={`${g.il}-${g.cambi[0]!.id}`} className="rounded-2xl bg-rialzo px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="num text-[13px] text-secondario">
                      <span className="sr-only">Salvati </span>
                      {momento.format(new Date(g.il))}
                    </span>
                    {contati > 0 && (
                      <span className="num flex-none text-[13px] font-semibold text-primario">
                        {plurale(contati, 'cambio', 'cambi')}
                      </span>
                    )}
                  </div>
                  <ul className="mt-2 space-y-2">
                    {g.cambi.map((c) => (
                      <li key={c.id} className="flex items-center gap-3">
                        <span
                          className={`inline-flex h-6 w-14 flex-none items-center justify-center rounded-full text-xs font-semibold ${
                            c.azione === 'entrata'
                              ? 'bg-positivo-fondo text-positivo'
                              : 'bg-negativo-fondo text-negativo'
                          }`}
                        >
                          {c.azione === 'entrata' ? 'Entra' : 'Esce'}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{c.nome}</span>
                        <RuoliMantra giocatore={c} className="flex-none" />
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </dialog>
  );
}

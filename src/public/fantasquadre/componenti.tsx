import { useId, useRef, useState } from 'react';
import type { Parametri } from '../../domain/tipi';
import type { VistaGiocatore, VistaSquadra } from '../../shared/lega';
import { BarraNumeri, InFm } from '../../ui/BarraNumeri';
import { percentualeConSegno, plurale } from '../../ui/formato';
import { cambiFiniti, PannelloCambi } from '../../ui/CambiConvocati';
import { IconaAttenzione, IconaAvanti, IconaFatto } from '../../ui/Icone';

/**
 * L'esito della rosa in breve, accanto al nome: in regola, o il primo
 * problema. Le regole della rosa valgono solo a mercato chiuso.
 */
function esitoRosa(vista: VistaSquadra, p: Parametri): { inRegola: boolean; testo: string } {
  const r = vista.riepilogo;
  if (vista.avvisi.length === 0) return { inRegola: true, testo: 'Rosa in regola' };
  if (r.rosa > p.maxRosa) return { inRegola: false, testo: 'Rosa in eccesso' };
  if (r.rosa < p.minRosa) return { inRegola: false, testo: 'Rosa incompleta' };
  if (r.convocati > p.maxConvocati || r.convocati < p.minConvocati) {
    return { inRegola: false, testo: 'Convocati da sistemare' };
  }
  return { inRegola: false, testo: 'Pochi portieri' };
}

const ETICHETTA = 'inline-flex h-6 flex-none items-center gap-1 rounded-full pr-2 pl-1.5 text-xs font-medium';

/**
 * Nome della squadra con l'esito della rosa e, sulla stessa riga a destra,
 * i cambi dei convocati usati sul massimo, come nell'area admin (∞ a mercato
 * aperto): toccandoli si apre l'elenco dei cambi del periodo. Se la rosa non è in regola,
 * toccando l'esito si leggono gli avvisi completi.
 */
export function Intestazione({
  vista,
  parametri,
  mercatoAperto,
  inizioPeriodo,
}: {
  vista: VistaSquadra;
  parametri: Parametri;
  mercatoAperto: boolean;
  inizioPeriodo: string | null;
}) {
  const [avvisiAperti, setAvvisiAperti] = useState(false);
  const pannelloCambi = useRef<HTMLDialogElement>(null);
  const idAvvisi = useId();
  const esito = mercatoAperto ? null : esitoRosa(vista, parametri);
  const max = parametri.maxCambiNonMercato;
  const usati = vista.cambiUsati;
  // Cambi finiti: la pillola diventa ambra, con il triangolo e «cambi finiti».
  const finiti = cambiFiniti(usati, max, mercatoAperto);

  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1.5">
          <h1 className="min-w-0 text-[22px] leading-8 font-bold tracking-tight">{vista.squadra.nome}</h1>
          {esito?.inRegola && (
            <span className={`${ETICHETTA} bg-positivo-fondo text-positivo`}>
              <IconaFatto className="size-3.5" />
              {esito.testo}
            </span>
          )}
          {esito && !esito.inRegola && (
            <button
              type="button"
              aria-expanded={avvisiAperti}
              aria-controls={idAvvisi}
              onClick={() => setAvvisiAperti((a) => !a)}
              className={`${ETICHETTA} bg-avviso-fondo text-avviso transition-opacity hover:opacity-90`}
            >
              <IconaAttenzione className="size-3.5" />
              {esito.testo}
            </button>
          )}
        </div>
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => pannelloCambi.current?.showModal()}
          className={`flex flex-none items-center gap-1.5 rounded-full py-1.5 pr-2 pl-3 text-left transition-colors ${
            finiti
              ? 'bg-avviso-fondo text-avviso hover:bg-[#3a2e15] active:bg-[#45371a]'
              : 'bg-accento/20 hover:bg-accento/30 active:bg-accento/40'
          }`}
          aria-label={`${
            mercatoAperto
              ? 'Cambi dei convocati illimitati: mercato aperto'
              : `${plurale(usati, 'cambio dei convocati usato', 'cambi dei convocati usati')} su ${max}${finiti ? ': cambi finiti' : ''}`
          }. Apri l'elenco dei cambi del periodo`}
        >
          {finiti && <IconaAttenzione className="size-4 flex-none" />}
          <span aria-hidden="true" className="num text-xl leading-6 font-bold">
            {mercatoAperto ? '∞' : `${usati}/${max}`}
          </span>
          {/* Sul telefono va su due righe corte, per lasciare spazio a nome ed esito. */}
          <span
            aria-hidden="true"
            className={`w-min text-[11px] leading-tight sm:w-auto sm:text-sm ${finiti ? '' : 'text-primario'}`}
          >
            {mercatoAperto ? 'cambi liberi' : finiti ? 'cambi finiti' : 'cambi usati'}
          </span>
          <IconaAvanti className={`size-4 flex-none ${finiti ? '' : 'text-primario'}`} />
        </button>
        <PannelloCambi
          pannello={pannelloCambi}
          squadra={vista.squadra.nome}
          cambi={vista.cambi}
          usati={usati}
          max={max}
          mercatoAperto={mercatoAperto}
          inizioPeriodo={inizioPeriodo}
        />
      </div>
      {esito && !esito.inRegola && avvisiAperti && (
        <ul id={idAvvisi} className="mt-3 space-y-1.5 rounded-2xl bg-avviso-fondo px-4 py-3 text-sm text-avviso">
          {vista.avvisi.map((avviso) => (
            <li key={avviso}>{avviso}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Scostamento({ valore }: { valore: number }) {
  const arrotondato = Math.round(valore * 10) / 10;
  const colore = arrotondato > 0 ? 'text-positivo' : arrotondato < 0 ? 'text-negativo' : 'text-tenue';
  return (
    <span className={colore}>
      {percentualeConSegno(valore)}
      <span className="sr-only"> sulla media di lega</span>
    </span>
  );
}

/** Crediti, valore rosa e patrimonio, con lo scostamento dalla media di lega (§5.15). */
export function BarraValori({ vista }: { vista: VistaSquadra }) {
  const { valori, scostamenti } = vista;
  return (
    <BarraNumeri
      etichetta="Crediti e valori"
      voci={[
        { etichetta: 'Crediti', valore: <InFm valore={valori.fm} />, nota: <Scostamento valore={scostamenti.fm} /> },
        {
          etichetta: 'Valore rosa',
          valore: <InFm valore={valori.valoreRosa} />,
          nota: <Scostamento valore={scostamenti.valoreRosa} />,
        },
        {
          etichetta: 'Patrimonio',
          valore: <InFm valore={valori.patrimonio} />,
          nota: <Scostamento valore={scostamenti.patrimonio} />,
        },
      ]}
    />
  );
}

function Casella({ g }: { g: VistaGiocatore }) {
  const convocato = g.stato === 'convocato';
  return (
    <span
      title={`${g.contratto.giocatore.nome}: ${convocato ? 'convocato' : 'non convocato'}`}
      className={`h-8 min-w-[3px] flex-1 rounded-[3px] ${convocato ? 'bg-dato' : 'bg-spento'}`}
    />
  );
}

/**
 * La rosa in caselle, in una sola fila: prima i convocati in blu, poi i non
 * convocati in grigio, poi i posti liberi fino al massimo della rosa.
 */
export function RosaInCaselle({ vista, parametri }: { vista: VistaSquadra; parametri: Parametri }) {
  const inRosa = vista.lista
    .filter((g) => g.stato !== 'fuori_serie_a')
    .sort((a, b) => Number(b.stato === 'convocato') - Number(a.stato === 'convocato'));
  const { rosa, convocati } = vista.riepilogo;
  const nonConvocati = rosa - convocati;
  const liberi = Math.max(0, parametri.maxRosa - rosa);
  const descrizione = `${rosa} giocatori in rosa su ${parametri.maxRosa}: ${convocati} convocati, ${nonConvocati} non convocati, ${liberi} posti liberi.`;

  return (
    <section aria-labelledby="titolo-rosa" className="rounded-3xl bg-superficie p-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="titolo-rosa" className="text-base font-semibold">
          Rosa e convocati
        </h2>
        <p className="num text-base font-semibold">
          {rosa}
          <span className="font-normal text-tenue">/{parametri.maxRosa}</span>
        </p>
      </div>

      <div role="img" aria-label={descrizione} className="mt-4 flex gap-0.5">
        {inRosa.map((g) => (
          <Casella key={g.contratto.id} g={g} />
        ))}
        {Array.from({ length: liberi }, (_, i) => (
          <span key={i} className="h-8 min-w-[3px] flex-1 rounded-[3px] border border-dashed border-controllo" />
        ))}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-secondario">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-dato" />
          <span className="num text-testo">{convocati}</span> convocati
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-spento" />
          <span className="num text-testo">{nonConvocati}</span> non convocati
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] border border-dashed border-controllo" />
          <span className="num text-testo">{liberi}</span> posti liberi
        </li>
      </ul>
    </section>
  );
}

/** Il palmarès in una riga, in fondo alla pagina. */
export function Palmares({ vista }: { vista: VistaSquadra }) {
  const q = vista.squadra;
  return (
    <p className="text-sm text-tenue">
      <span className="font-medium text-secondario">Palmarès:</span>{' '}
      <span className="num">
        {plurale(q.campionati, 'campionato', 'campionati')} · {plurale(q.coppe, 'coppa', 'coppe')} ·{' '}
        {plurale(q.supercoppe, 'supercoppa', 'supercoppe')}
      </span>
    </p>
  );
}

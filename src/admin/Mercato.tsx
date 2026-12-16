import { useSearchParams } from 'react-router';
import { TitoloPagina } from '../ui/comuni';
import { isAggiornamento } from '../ui/operazioni';
import { Segmenti } from '../ui/Segmenti';
import { ModuloAggiornamento } from './Aggiornamento';
import { Bolla } from './azioni';
import { ConDatiAdmin } from './comuni';
import { Sezione } from './componenti';
import { SchedaOperazioni, UltimeOperazioni } from './Operazioni';

type Scheda = 'operazioni' | 'aggiornamenti' | 'asta';

/** Ogni scheda si accende della tinta della sua azione, come nella home. */
const SCHEDE: { valore: Scheda; testo: string; scelta?: string }[] = [
  { valore: 'operazioni', testo: 'Operazioni' },
  { valore: 'aggiornamenti', testo: 'Aggiornamenti', scelta: 'bg-op-aggiornamento text-su-primario' },
  { valore: 'asta', testo: 'Asta', scelta: 'bg-op-asta text-su-primario' },
];

/** Macro scheda Mercato: operazioni, aggiornamenti dal listone e asta, scelte con `?scheda=`. */
export function Mercato() {
  const [params, setParams] = useSearchParams();
  const scheda = SCHEDE.find((s) => s.valore === params.get('scheda'))?.valore ?? 'operazioni';

  return (
    <div className="space-y-5">
      <TitoloPagina titolo="Mercato" />
      <Segmenti
        etichetta="Sezioni del mercato"
        valore={scheda}
        opzioni={SCHEDE}
        onCambia={(v) => setParams(v === 'operazioni' ? {} : { scheda: v }, { replace: true })}
      />
      {scheda === 'operazioni' && <SchedaOperazioni />}
      {scheda === 'aggiornamenti' && <SchedaAggiornamenti />}
      {scheda === 'asta' && <SchedaAsta />}
    </div>
  );
}

function SchedaAggiornamenti() {
  return (
    <ConDatiAdmin>
      {(lega) => (
        <div className="space-y-4">
          <Sezione
            id="aggiornamento"
            icona={<Bolla azione="aggiornamenti" />}
            titolo="Aggiornamento dal listone"
            descrizione="Carica il listone di Fantacalcio.it (file 1). Ogni tipo aggiorna anche ruoli, nome e squadra di Serie A; l’anteprima elenca ogni giocatore che cambia e segnala i cambi di ruolo. Prima di registrarlo si salva un backup."
          >
            <ModuloAggiornamento lega={lega} />
          </Sezione>
          <UltimeOperazioni
            lega={lega}
            titolo="Ultimi aggiornamenti"
            filtro={isAggiornamento}
            vuoto="Nessun aggiornamento registrato."
          />
        </div>
      )}
    </ConDatiAdmin>
  );
}

/** L'import dell'asta arriva con la M5 (docs/progettazione-v2.md §5.9 e §12). */
function SchedaAsta() {
  return (
    <Sezione
      icona={<Bolla azione="asta" />}
      titolo="Import dell'asta"
      descrizione="Dal listone di Fantacalcio.it e dalle rose esportate da Leghe dopo l'asta: i giocatori nuovi di ogni squadra diventano acquisti al prezzo pagato e gli FM della squadra scendono di conseguenza."
    >
      <p className="rounded-xl bg-op-asta/10 px-4 py-3 text-sm text-testo">
        <span className="font-semibold text-op-asta">In arrivo.</span> L&apos;import sarà pronto prima dell&apos;asta
        invernale di febbraio.
      </p>
    </Sezione>
  );
}

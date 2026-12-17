import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { EsitoScritturaApi } from '../shared/admin';
import { TitoloPagina } from '../ui/comuni';
import { isAggiornamento } from '../ui/operazioni';
import { Segmenti } from '../ui/Segmenti';
import { ModuloAggiornamento, TIPI_AGGIORNAMENTO } from './Aggiornamento';
import { Bolla, Tessera } from './azioni';
import { ConDatiAdmin } from './comuni';
import { MessaggioEsito, Sezione } from './componenti';
import { ModaleOperazione } from './modale';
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

/**
 * Scheda Aggiornamenti: la spiegazione con i tre tipi di aggiornamento dal
 * listone, ognuno apre la sua modale, e gli ultimi aggiornamenti.
 */
function SchedaAggiornamenti() {
  const [aperto, setAperto] = useState<(typeof TIPI_AGGIORNAMENTO)[number] | null>(null);
  const [esito, setEsito] = useState<{ testo: string; esito: EsitoScritturaApi } | null>(null);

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
            <div role="group" aria-label="Nuovo aggiornamento" className="grid grid-cols-3 gap-2">
              {TIPI_AGGIORNAMENTO.map((t) => (
                <Tessera
                  key={t.id}
                  azione={t.azione}
                  etichetta={t.etichetta}
                  rialzata
                  onClick={() => {
                    setEsito(null);
                    setAperto(t);
                  }}
                />
              ))}
            </div>
          </Sezione>
          {esito && <MessaggioEsito esito={esito.esito} testo={esito.testo} />}
          {aperto && (
            <ModaleOperazione
              titolo={aperto.titolo}
              onChiudi={() => setAperto(null)}
              onRegistrata={(testo, e) => setEsito({ testo, esito: e })}
            >
              <ModuloAggiornamento tipo={aperto.id} lega={lega} />
            </ModaleOperazione>
          )}
          <UltimeOperazioni
            lega={lega}
            titolo="Ultimi aggiornamenti"
            filtro={isAggiornamento}
            vuoto="Nessun aggiornamento registrato."
            onAnnullata={() => setEsito(null)}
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

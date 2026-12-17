import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import type { EsitoOperazioneApi, EsitoScritturaApi, RichiestaAnnullamento } from '../shared/admin';
import type { TipoOperazione } from '../shared/api';
import type { VistaLega } from '../shared/lega';
import { Barra, BloccoErrore } from '../ui/comuni';
import { CardOperazione, isAggiornamento } from '../ui/operazioni';
import { inviaJson, queryOperazioniAdmin, useScrittura } from './api';
import { AZIONE_DEL_TIPO, Bolla } from './azioni';
import { ConDatiAdmin } from './comuni';
import { MessaggioErrore, MessaggioEsito, Pulsante, Sezione } from './componenti';
import { ModaleOperazione } from './modale';
import { ModuloNuova, TIPI, type TipoNuova } from './moduliOperazioni';

/** Le operazioni della scheda: tutte tranne aggiornamenti e asta, che hanno la loro. */
const DELLA_SCHEDA = (tipo: TipoOperazione) => !isAggiornamento(tipo) && tipo !== 'asta';

/**
 * Scheda Operazioni del Mercato: i tipi da registrare, ognuno apre la sua
 * modale (anche da un link, per esempio dalla pagina Rose), e le ultime
 * operazioni.
 */
export function SchedaOperazioni() {
  const [params, setParams] = useSearchParams();
  const nuova = TIPI.find((t) => t.id === params.get('nuova'));
  const numeroParametro = (nome: string) => Number(params.get(nome)) || undefined;
  const [esito, setEsito] = useState<{ testo: string; esito: EsitoScritturaApi } | null>(null);

  const apri = (id: TipoNuova) => {
    setEsito(null);
    setParams({ nuova: id }, { replace: true });
  };
  const chiudi = () => setParams({}, { replace: true });

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Nuova operazione" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {TIPI.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-haspopup="dialog"
            onClick={() => apri(t.id)}
            className="flex flex-col items-center gap-2 rounded-2xl bg-superficie px-1 pt-3 pb-2.5 text-center transition-colors hover:bg-rialzo active:bg-attivo"
          >
            <Bolla azione={t.id} />
            <span className="text-[13px] leading-4 font-semibold">{t.etichetta}</span>
          </button>
        ))}
      </div>
      {esito && <MessaggioEsito esito={esito.esito} testo={esito.testo} />}

      <ConDatiAdmin>
        {(lega) => (
          <>
            {nuova && (
              // La chiave azzera il modulo quando cambiano i dati di partenza.
              <ModaleOperazione
                key={params.toString()}
                titolo={nuova.titolo}
                onChiudi={chiudi}
                onRegistrata={(testo, e) => setEsito({ testo, esito: e })}
              >
                <ModuloNuova
                  tipo={nuova}
                  lega={lega}
                  contratto={numeroParametro('contratto')}
                  prestito={numeroParametro('prestito')}
                  squadra={numeroParametro('squadra')}
                />
              </ModaleOperazione>
            )}
            <UltimeOperazioni
              lega={lega}
              titolo="Ultime operazioni"
              filtro={DELLA_SCHEDA}
              vuoto="Nessuna operazione registrata."
              onAnnullata={() => setEsito(null)}
            />
          </>
        )}
      </ConDatiAdmin>
    </div>
  );
}

/**
 * Ultime operazioni registrate dei tipi della scheda, con l'icona colorata del
 * tipo. Si annulla solo la più recente in assoluto (§5.14): se è di un'altra
 * scheda, qui non compare «Annulla».
 */
export function UltimeOperazioni({
  lega,
  titolo,
  filtro,
  vuoto,
  onAnnullata,
}: {
  lega: VistaLega;
  titolo: string;
  filtro: (tipo: TipoOperazione) => boolean;
  vuoto: string;
  /** Per togliere dalla pagina l'esito di una registrazione che non c'è più. */
  onAnnullata?: () => void;
}) {
  const query = useQuery(queryOperazioniAdmin);
  const [conferma, setConferma] = useState<number | null>(null);
  const annulla = useScrittura((r: RichiestaAnnullamento) =>
    inviaJson<EsitoOperazioneApi>('POST', '/api/admin/operazioni/ultima/annulla', r),
  );

  let corpo;
  if (query.data) {
    const { annullabile } = query.data;
    const operazioni = query.data.operazioni.filter((op) => filtro(op.tipo));
    corpo =
      operazioni.length === 0 ? (
        <p className="text-sm text-secondario">{vuoto}</p>
      ) : (
        <ul className="space-y-3">
          {operazioni.map((op) => {
            const ultima = annullabile?.operazioneId === op.id;
            return (
              <li key={op.id}>
                <CardOperazione
                  op={op}
                  nomi={lega.nomi}
                  icona={<Bolla azione={AZIONE_DEL_TIPO[op.tipo]} piccola />}
                  rialzata
                  piede={
                    ultima &&
                    (annullabile.errori.length > 0 ? (
                      <div className="text-sm text-secondario">
                        <p>Non si può annullare:</p>
                        <ul className="mt-1 list-disc space-y-1 pl-5">
                          {annullabile.errori.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </ul>
                      </div>
                    ) : conferma === op.id ? (
                      <div className="space-y-3 rounded-xl bg-negativo-fondo p-3 text-sm">
                        <p>
                          Annullare questa operazione? Contratti, prestiti e FM tornano come prima. I cambi di convocati
                          e Serie A fatti dopo restano.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Pulsante
                            tono="pericolo"
                            className="bg-negativo! text-fondo! hover:opacity-90"
                            inCorso={annulla.isPending}
                            onClick={() =>
                              annulla.mutate(
                                { versione: lega.versione, operazioneId: op.id },
                                {
                                  onSuccess: () => {
                                    setConferma(null);
                                    onAnnullata?.();
                                  },
                                },
                              )
                            }
                          >
                            Sì, annulla
                          </Pulsante>
                          <Pulsante tono="piatto" disabled={annulla.isPending} onClick={() => setConferma(null)}>
                            No
                          </Pulsante>
                        </div>
                      </div>
                    ) : (
                      <Pulsante
                        tono="pericolo"
                        onClick={() => {
                          annulla.reset();
                          setConferma(op.id);
                        }}
                      >
                        Annulla questa operazione
                      </Pulsante>
                    ))
                  }
                />
              </li>
            );
          })}
        </ul>
      );
  } else if (query.isError) {
    corpo = <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />;
  } else {
    corpo = (
      <div aria-busy="true" aria-label="Caricamento delle operazioni" className="space-y-3">
        <Barra className="h-28 rounded-2xl" />
        <Barra className="h-28 rounded-2xl" />
      </div>
    );
  }

  return (
    <Sezione id="ultime" titolo={titolo} descrizione="Dalla più recente. Si annulla solo l'ultima registrata.">
      <div className="space-y-3">
        <MessaggioErrore errore={annulla.error} />
        <MessaggioEsito esito={annulla.data} testo="Operazione annullata." />
        {corpo}
      </div>
    </Sezione>
  );
}

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { chiavi as chiaviPubbliche } from '../dati/query';
import { dataNelFuso, stagioneDi } from '../domain/date';
import { PAROLA_CONFERMA, type EsitoMercatoApi } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { TitoloPagina } from '../ui/comuni';
import { IconaAttenzione } from '../ui/Icone';
import { inviaJson, useScrittura } from './api';
import { ConDatiAdmin, giorno } from './comuni';
import { ConfermaParola, MessaggioErrore, MessaggioEsito, Pulsante, Sezione } from './componenti';

export function Home() {
  return (
    <div className="space-y-4">
      <TitoloPagina titolo="Area admin" sottotitolo={`Stagione ${stagioneDi(dataNelFuso(new Date()))}`} />
      <ConDatiAdmin>
        {(lega, dati) => (
          <>
            <Mercato lega={lega} inizio={dati.periodo?.inizio} />
            <AvvisiRose lega={lega} />
            <Scorciatoie />
            <SitoPubblico />
          </>
        )}
      </ConDatiAdmin>
    </div>
  );
}

function Mercato({ lega, inizio }: { lega: VistaLega; inizio: string | undefined }) {
  const [conferma, setConferma] = useState(false);
  const cambia = useScrittura((richiesta: { aperto: boolean; conferma?: string }) =>
    inviaJson<EsitoMercatoApi>('POST', '/api/admin/mercato', {
      versione: lega.versione,
      ...richiesta,
    }),
  );
  const aperto = lega.mercatoAperto;
  const { maxCambiNonMercato } = lega.parametri;
  // Chiudere il mercato chiude per sempre anche i prolungamenti (§5.6).
  const prolungabili = lega.giocatori.filter((g) => g.contratto.prolungabile && !g.contratto.prolungato).length;
  const nuovoPeriodo = aperto
    ? `Chiudendo il mercato si apre un nuovo periodo: i cambi dei convocati ripartono da zero e ognuna può farne ${maxCambiNonMercato}.`
    : 'Aprendo il mercato si apre un nuovo periodo: i cambi dei convocati non contano più fino alla chiusura.';
  const chiudi = (parola?: string) =>
    cambia.mutate({ aperto: false, conferma: parola }, { onSettled: () => setConferma(false) });
  const prolungamentiChiusi = cambia.data?.prolungamentiChiusi ?? 0;

  return (
    <Sezione
      titolo={aperto ? 'Mercato aperto' : 'Mercato chiuso'}
      descrizione={
        <>
          {inizio && <>Dal {giorno(inizio)}. </>}
          {aperto
            ? 'I cambi dei convocati sono liberi e gli avvisi sulle rose sono sospesi.'
            : `Ogni squadra può fare ${maxCambiNonMercato} ${maxCambiNonMercato === 1 ? 'cambio' : 'cambi'} dei convocati fino alla prossima apertura.`}
          {prolungabili > 0 &&
            ` ${prolungabili === 1 ? 'Un contratto si può' : `${prolungabili} contratti si possono`} ancora prolungare fino alla ${aperto ? '' : 'prossima '}chiusura del mercato.`}
        </>
      }
      azioni={
        !conferma && (
          <Pulsante
            tono={aperto ? 'neutro' : 'primario'}
            onClick={() => {
              cambia.reset();
              setConferma(true);
            }}
          >
            {aperto ? 'Chiudi il mercato' : 'Apri il mercato'}
          </Pulsante>
        )
      }
    >
      {(conferma || cambia.error || cambia.data) && (
        <div className="space-y-3">
          {conferma && aperto && prolungabili > 0 && (
            <ConfermaParola
              parola={PAROLA_CONFERMA}
              descrizione={
                <>
                  <p>{nuovoPeriodo}</p>
                  <p className="mt-2">
                    Si chiudono anche i prolungamenti:{' '}
                    {prolungabili === 1
                      ? 'il contratto ancora prolungabile'
                      : `i ${prolungabili} contratti ancora prolungabili`}{' '}
                    non si potranno più prolungare, nemmeno riaprendo il mercato. È definitivo.
                  </p>
                </>
              }
              testoPulsante="Chiudi il mercato"
              inCorso={cambia.isPending}
              onConferma={chiudi}
              onAnnulla={() => setConferma(false)}
            />
          )}
          {conferma && !(aperto && prolungabili > 0) && (
            <div className="space-y-3 rounded-xl bg-rialzo p-4">
              <p className="text-sm">{nuovoPeriodo}</p>
              <div className="flex flex-wrap gap-2">
                <Pulsante
                  tono="primario"
                  inCorso={cambia.isPending}
                  onClick={() =>
                    aperto ? chiudi() : cambia.mutate({ aperto: true }, { onSettled: () => setConferma(false) })
                  }
                >
                  {aperto ? 'Chiudi il mercato' : 'Apri il mercato'}
                </Pulsante>
                <Pulsante tono="piatto" disabled={cambia.isPending} onClick={() => setConferma(false)}>
                  Annulla
                </Pulsante>
              </div>
            </div>
          )}
          <MessaggioErrore errore={cambia.error} />
          {!conferma && (
            <MessaggioEsito
              esito={cambia.data}
              testo={
                aperto
                  ? 'Mercato aperto.'
                  : `Mercato chiuso.${prolungamentiChiusi > 0 ? ` Prolungamenti chiusi: ${prolungamentiChiusi === 1 ? '1 contratto' : `${prolungamentiChiusi} contratti`}.` : ''}`
              }
            />
          )}
        </div>
      )}
    </Sezione>
  );
}

function AvvisiRose({ lega }: { lega: VistaLega }) {
  const conAvvisi = lega.squadre.filter((s) => s.avvisi.length > 0);
  return (
    <Sezione
      titolo="Rose"
      descrizione={
        lega.mercatoAperto
          ? 'A mercato aperto le rose possono essere fuori regola: gli avvisi riprendono alla chiusura.'
          : conAvvisi.length === 0
            ? 'Tutte le rose sono in regola.'
            : `${conAvvisi.length} ${conAvvisi.length === 1 ? 'squadra ha' : 'squadre hanno'} la rosa fuori regola.`
      }
    >
      {!lega.mercatoAperto && conAvvisi.length > 0 && (
        <ul className="-mx-2 space-y-1">
          {conAvvisi.map((s) => (
            <li key={s.squadra.id}>
              <Link
                to={`/admin/rose?squadra=${s.squadra.id}`}
                className="block rounded-xl px-2 py-2.5 transition-colors hover:bg-rialzo active:bg-attivo"
              >
                <span className="block text-sm font-medium">{s.squadra.nome}</span>
                <ul className="mt-1 space-y-1">
                  {s.avvisi.map((a) => (
                    <li key={a} className="flex gap-2 text-sm text-secondario">
                      <IconaAttenzione className="mt-0.5 size-4 flex-none text-avviso" />
                      {a}
                    </li>
                  ))}
                </ul>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Sezione>
  );
}

const SCORCIATOIE = [
  {
    a: '/admin/rose',
    titolo: 'Convocati e Serie A',
    testo: 'Cambia i convocati e chi è in Serie A, poi salva.',
  },
  {
    a: '/admin/operazioni',
    titolo: 'Operazioni',
    testo: 'Scambi, prestiti, svincoli, prolungamenti e FM. Annulla l’ultima.',
  },
  {
    a: '/admin/operazioni?nuova=aggiornamento',
    titolo: 'Aggiornamento dal listone',
    testo: 'Quotazioni, dq, valori, Serie A e ruoli dal file di Fantacalcio.it.',
  },
  {
    a: '/admin/impostazioni#backup',
    titolo: 'Backup',
    testo: 'Scarica una copia di tutti i dati o ripristinala.',
  },
  {
    a: '/admin/impostazioni#regolamento',
    titolo: 'Regolamento',
    testo: 'Carica la nuova versione del file .md.',
  },
] as const;

function Scorciatoie() {
  return (
    <nav aria-label="Scorciatoie" className="grid gap-2 sm:grid-cols-2">
      {SCORCIATOIE.map((s) => (
        <Link
          key={s.a}
          to={s.a}
          className="block rounded-2xl bg-superficie px-4 py-3.5 transition-colors hover:bg-rialzo active:bg-attivo sm:odd:last:col-span-2"
        >
          <span className="block text-sm font-medium">{s.titolo}</span>
          <span className="mt-0.5 block text-sm text-secondario">{s.testo}</span>
        </Link>
      ))}
    </nav>
  );
}

function SitoPubblico() {
  const client = useQueryClient();
  const svuota = useMutation({
    mutationFn: () => inviaJson<{ cacheSvuotata: boolean }>('POST', '/api/admin/cache'),
    onSuccess: () => client.invalidateQueries({ queryKey: chiaviPubbliche.dati }),
  });
  return (
    <Sezione
      titolo="Sito pubblico"
      descrizione="Ogni modifica aggiorna il sito da sola. Se una modifica non compare, forza l'aggiornamento."
      azioni={
        <Pulsante tono="neutro" inCorso={svuota.isPending} onClick={() => svuota.mutate()}>
          Aggiorna il sito
        </Pulsante>
      }
    >
      {(svuota.error || svuota.isSuccess) && (
        <div>
          <MessaggioErrore errore={svuota.error} />
          {svuota.isSuccess && (
            <p role="status" className="rounded-xl bg-positivo-fondo px-4 py-3 text-sm font-medium text-positivo">
              Il sito pubblico mostrerà i dati aggiornati alla prossima apertura.
            </p>
          )}
        </div>
      )}
    </Sezione>
  );
}

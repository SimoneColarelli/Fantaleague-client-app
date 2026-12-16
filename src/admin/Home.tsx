import { useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { dataNelFuso, stagioneDi } from '../domain/date';
import { PAROLA_CONFERMA, type EsitoMercatoApi } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { IconaAttenzione, IconaAvanti, IconaFatto } from '../ui/Icone';
import { TestataPannello } from '../ui/Pannello';
import { inviaJson, useScrittura } from './api';
import { Bolla, type IdAzione } from './azioni';
import { ConDatiAdmin, giorno, useDatiAdmin } from './comuni';
import { ConfermaParola, Interruttore, MessaggioErrore, MessaggioEsito, Pulsante } from './componenti';

export function Home() {
  const { lega, query } = useDatiAdmin();
  const mercato = useMercato(lega);
  const inizio = query.data?.periodo?.inizio;

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <div>
          {/* Il titolo si stringe un poco sui telefoni stretti, perché il mercato stia sulla sua riga. */}
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h1 className="text-[clamp(22px,6.5vw,28px)] leading-9 font-bold tracking-tight">
              Stagione {stagioneDi(dataNelFuso(new Date()))}
            </h1>
            {lega && <InterruttoreMercato aperto={lega.mercatoAperto} onCambia={mercato.chiedi} />}
          </div>
          {lega && (
            <p className="mt-1 text-sm text-secondario">
              Mercato {lega.mercatoAperto ? 'aperto' : 'chiuso'}
              {inizio && ` dal ${giorno(inizio)}`}
            </p>
          )}
        </div>
        {lega && <TagRose lega={lega} />}
        {lega && mercato.dialogo}
      </div>
      <ConDatiAdmin>
        {() => (
          <>
            {mercato.esito}
            <Gruppo titolo="Rose" voci={[VOCI.convocati]} />
            <Gruppo titolo="Mercato" voci={[VOCI.operazioni, VOCI.aggiornamenti, VOCI.asta]} />
          </>
        )}
      </ConDatiAdmin>
    </div>
  );
}

// ——— Mercato ———

/** La pillola del mercato sulla riga del titolo: la scritta muta da chiuso, verde da aperto. */
function InterruttoreMercato({ aperto, onCambia }: { aperto: boolean; onCambia: () => void }) {
  return (
    <div className="-mr-0.5 ml-auto flex items-center gap-0.5">
      <span className={`text-[13px] ${aperto ? 'font-semibold text-positivo' : 'text-tenue'}`}>
        {aperto ? 'Aperto' : 'Chiuso'}
      </span>
      <Interruttore compatto acceso={aperto} etichetta="Mercato aperto" onCambia={onCambia} />
    </div>
  );
}

/**
 * Aprire o chiudere il mercato passa da un pannello di conferma; l'esito
 * resta sotto il titolo. Chiudere il mercato chiude per sempre anche i
 * prolungamenti (§5.6): se ce ne sono ancora serve la parola di conferma.
 */
function useMercato(lega: VistaLega | undefined) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  const cambia = useScrittura((richiesta: { versione: number; aperto: boolean; conferma?: string }) =>
    inviaJson<EsitoMercatoApi>('POST', '/api/admin/mercato', richiesta),
  );
  // Il pannello resta sullo stato di quando è stato aperto, anche se i dati si aggiornano.
  const [aperto, setAperto] = useState(false);

  const chiedi = () => {
    if (!lega) return;
    cambia.reset();
    setAperto(lega.mercatoAperto);
    ref.current?.showModal();
  };
  const chiudiPannello = () => ref.current?.close();

  if (!lega) return { chiedi, dialogo: null, esito: null };

  const { maxCambiNonMercato } = lega.parametri;
  const prolungabili = lega.giocatori.filter((g) => g.contratto.prolungabile && !g.contratto.prolungato).length;
  const conParola = aperto && prolungabili > 0;
  const invia = (conferma?: string) =>
    cambia.mutate({ versione: lega.versione, aperto: !aperto, conferma }, { onSuccess: chiudiPannello });
  const prolungamentiChiusi = cambia.data?.prolungamentiChiusi ?? 0;

  const spiegazione = (
    <>
      <p>
        {aperto
          ? `Si apre un nuovo periodo: i cambi dei convocati ripartono da zero e ognuna può farne ${maxCambiNonMercato}. Gli avvisi sulle rose riprendono.`
          : 'Si apre un nuovo periodo: i cambi dei convocati sono liberi e gli avvisi sulle rose si sospendono fino alla chiusura.'}
      </p>
      {conParola && (
        <p className="mt-2">
          Si chiudono anche i prolungamenti:{' '}
          {prolungabili === 1 ? 'il contratto ancora prolungabile' : `i ${prolungabili} contratti ancora prolungabili`}{' '}
          non si potranno più prolungare, nemmeno riaprendo il mercato. È definitivo.
        </p>
      )}
    </>
  );

  const dialogo = (
    <dialog
      ref={ref}
      className="pannello pannello-scelta"
      aria-labelledby={idTitolo}
      onClick={(e) => {
        // Un clic fuori dal pannello (sullo sfondo) lo chiude.
        if (e.target === e.currentTarget && !cambia.isPending) chiudiPannello();
      }}
    >
      <TestataPannello
        id={idTitolo}
        titolo={aperto ? 'Chiudere il mercato?' : 'Aprire il mercato?'}
        onChiudi={chiudiPannello}
      />
      <div className="space-y-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {conParola ? (
          <ConfermaParola
            parola={PAROLA_CONFERMA}
            descrizione={spiegazione}
            testoPulsante="Chiudi il mercato"
            inCorso={cambia.isPending}
            onConferma={invia}
            onAnnulla={chiudiPannello}
          />
        ) : (
          <>
            <div className="text-sm text-secondario">{spiegazione}</div>
            <div className="flex flex-wrap gap-2">
              <Pulsante tono="primario" inCorso={cambia.isPending} onClick={() => invia()}>
                {aperto ? 'Chiudi il mercato' : 'Apri il mercato'}
              </Pulsante>
              <Pulsante tono="piatto" disabled={cambia.isPending} onClick={chiudiPannello}>
                Annulla
              </Pulsante>
            </div>
          </>
        )}
        <MessaggioErrore errore={cambia.error} />
      </div>
    </dialog>
  );

  const esito = cambia.data && (
    <MessaggioEsito
      esito={cambia.data}
      testo={
        aperto
          ? `Mercato chiuso.${prolungamentiChiusi > 0 ? ` Prolungamenti chiusi: ${prolungamentiChiusi === 1 ? '1 contratto' : `${prolungamentiChiusi} contratti`}.` : ''}`
          : 'Mercato aperto.'
      }
    />
  );

  return { chiedi, dialogo, esito };
}

// ——— Rose ———

/**
 * Le rose in un'etichetta: verde se sono tutte in regola, arancione se una
 * squadra è fuori regola (tocca per vedere chi e perché). A mercato aperto gli
 * avvisi sono sospesi.
 */
function TagRose({ lega }: { lega: VistaLega }) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  const conAvvisi = lega.squadre.filter((s) => s.avvisi.length > 0);
  const tag = 'inline-flex h-8 items-center gap-1.5 rounded-full pr-3.5 pl-2.5 text-[13px] font-semibold';

  if (lega.mercatoAperto) {
    return <p className={`${tag} bg-superficie text-tenue`}>Avvisi sulle rose sospesi a mercato aperto</p>;
  }
  if (conAvvisi.length === 0) {
    return (
      <p className={`${tag} bg-positivo-fondo text-positivo`}>
        <IconaFatto className="size-4" />
        Rose in regola
      </p>
    );
  }
  const chiudi = () => ref.current?.close();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => ref.current?.showModal()}
        className={`${tag} bg-arancio-fondo text-arancio transition-[filter] hover:brightness-125`}
      >
        <IconaAttenzione className="size-4" />
        {conAvvisi.length === 1 ? '1 rosa fuori regola' : `${conAvvisi.length} rose fuori regola`}
      </button>
      <dialog
        ref={ref}
        className="pannello pannello-scelta"
        aria-labelledby={idTitolo}
        onClick={(e) => {
          if (e.target === e.currentTarget) chiudi();
        }}
      >
        <TestataPannello id={idTitolo} titolo="Rose fuori regola" onChiudi={chiudi} />
        <ul className="space-y-2 px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {conAvvisi.map((s) => (
            <li key={s.squadra.id}>
              <Link
                to={`/admin/rose?squadra=${s.squadra.id}`}
                onClick={chiudi}
                className="flex items-center gap-3 rounded-2xl px-3 py-3 transition-colors hover:bg-rialzo active:bg-attivo"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{s.squadra.nome}</span>
                  <ul className="mt-1 space-y-1">
                    {s.avvisi.map((a) => (
                      <li key={a} className="flex gap-2 text-sm text-secondario">
                        <IconaAttenzione className="mt-0.5 size-4 flex-none text-arancio" />
                        {a}
                      </li>
                    ))}
                  </ul>
                </span>
                <IconaAvanti className="size-5 flex-none text-tenue" />
              </Link>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}

// ——— Azioni rapide ———

interface Voce {
  a: string;
  azione: IdAzione;
  titolo: string;
  testo: string;
}

const VOCI = {
  convocati: {
    a: '/admin/rose',
    azione: 'convocati',
    titolo: 'Convocati e Serie A',
    testo: 'Cambia i convocati e chi è in Serie A, poi salva.',
  },
  operazioni: {
    a: '/admin/mercato',
    azione: 'scambio',
    titolo: 'Operazioni',
    testo: 'Scambi, prestiti, svincoli, prolungamenti e FM.',
  },
  aggiornamenti: {
    a: '/admin/mercato?scheda=aggiornamenti',
    azione: 'aggiornamenti',
    titolo: 'Aggiornamenti',
    testo: 'Quotazioni, dq, valori, Serie A e ruoli dal listone.',
  },
  asta: {
    a: '/admin/mercato?scheda=asta',
    azione: 'asta',
    titolo: 'Asta',
    testo: 'I nuovi acquisti dal file di Leghe.',
  },
} satisfies Record<string, Voce>;

/** Un gruppo di azioni rapide: righe sul telefono, riquadri affiancati dagli schermi medi. */
function Gruppo({ titolo, voci }: { titolo: string; voci: Voce[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-lg font-semibold">
        {titolo}
      </h2>
      <ul className={`mt-3 grid gap-2 ${voci.length > 1 ? 'sm:grid-cols-3' : ''}`}>
        {voci.map((v) => (
          <li key={v.a}>
            <Link
              to={v.a}
              className={`flex h-full items-center gap-3.5 rounded-3xl bg-superficie p-4 transition-colors hover:bg-rialzo active:bg-attivo ${
                voci.length > 1 ? 'sm:flex-col sm:items-start sm:gap-3' : ''
              }`}
            >
              <Bolla azione={v.azione} />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{v.titolo}</span>
                <span className="mt-0.5 block text-[13px] leading-5 text-secondario">{v.testo}</span>
              </span>
              <IconaAvanti className={`size-5 flex-none text-tenue ${voci.length > 1 ? 'sm:hidden' : ''}`} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

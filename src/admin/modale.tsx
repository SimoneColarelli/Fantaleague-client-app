// La modale delle operazioni del Mercato. Ha l'aspetto della card delle
// Operazioni: l'icona colorata e il tipo in alto, la data a destra, sotto le
// colonne delle fantasquadre (la destra a specchio) e il riquadro delle
// clausole. Dentro c'è il flusso controlla → anteprima → registra.

import { useMutation } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { AnteprimaOperazioneApi, EsitoScritturaApi } from '../shared/admin';
import type { VistaGiocatore, VistaLega } from '../shared/lega';
import { conSegno, numero } from '../ui/formato';
import { IconaChiudi } from '../ui/Icone';
import { CardOperazione } from '../ui/operazioni';
import { RuoliMantra } from '../ui/RuoliMantra';
import { Selettore } from '../ui/Selettore';
import { inviaJson, useScrittura } from './api';
import { Bolla, type IdAzione } from './azioni';
import { Avvisi, MessaggioErrore, Pulsante } from './componenti';

interface Modale {
  chiudi: () => void;
  /** Operazione registrata: la pagina mostra l'esito e la modale si chiude. */
  registrata: (testo: string, esito: EsitoScritturaApi) => void;
}

const ContestoModale = createContext<Modale | null>(null);

/**
 * La modale si apre appena compare e avvisa quando si chiude (Annulla, Esc o
 * registrazione). Un clic sullo sfondo non la chiude: si perderebbe il modulo.
 */
export function ModaleOperazione({
  titolo,
  onChiudi,
  onRegistrata,
  children,
}: {
  titolo: string;
  onChiudi: () => void;
  onRegistrata: (testo: string, esito: EsitoScritturaApi) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const chiudi = () => ref.current?.close();

  return (
    <dialog
      ref={ref}
      aria-label={titolo}
      className="pannello pannello-modulo"
      // React fa risalire anche la chiusura degli elenchi aperti dentro la modale: conta solo la sua.
      onClose={(e) => {
        if (e.target === e.currentTarget) onChiudi();
      }}
    >
      <ContestoModale.Provider
        value={{
          chiudi,
          registrata: (testo, esito) => {
            onRegistrata(testo, esito);
            chiudi();
          },
        }}
      >
        {children}
      </ContestoModale.Provider>
    </dialog>
  );
}

/**
 * Il modulo dentro la modale. «Controlla» chiede l'anteprima al server e la
 * mostra al posto del modulo, come comparirà nello storico; la conferma
 * registra esattamente la richiesta controllata.
 */
export function FlussoModale<R, A = AnteprimaOperazioneApi>({
  azione,
  titolo,
  descrizione,
  data,
  onData,
  minData,
  etichettaData = "Data dell'operazione",
  percorso,
  richiesta,
  lega,
  testoConferma,
  testoEsito,
  testoAnteprima = 'Anteprima: così comparirà nello storico.',
  anteprima: mostraAnteprima,
  children,
}: {
  azione: IdAzione;
  titolo: string;
  descrizione?: string;
  data: string;
  onData: (data: string) => void;
  minData?: string;
  etichettaData?: string;
  percorso: string;
  /** `null` finché il modulo non è completo. */
  richiesta: R | null;
  lega: VistaLega;
  testoConferma: string;
  testoEsito: string;
  /** Sopra l'anteprima: cosa mostra. */
  testoAnteprima?: string;
  /** Come mostrare l'anteprima, se non è un'operazione con la sua card. */
  anteprima?: (a: A) => ReactNode;
  children: ReactNode;
}) {
  const modale = useContext(ContestoModale);
  const chiave = richiesta === null ? null : JSON.stringify(richiesta);
  const [controllata, setControllata] = useState<{ chiave: string; richiesta: R } | null>(null);
  const anteprima = useMutation({
    mutationFn: (r: R) => inviaJson<A>('POST', `${percorso}?anteprima=1`, r),
  });
  const registra = useScrittura((r: R) => inviaJson<EsitoScritturaApi>('POST', percorso, r));

  const aggiornata = controllata !== null && controllata.chiave === chiave;
  const inAnteprima = aggiornata && anteprima.data !== undefined;

  const controlla = (e: FormEvent) => {
    e.preventDefault();
    if (richiesta === null || chiave === null) return;
    registra.reset();
    setControllata({ chiave, richiesta });
    anteprima.mutate(richiesta);
  };
  const conferma = () => {
    if (controllata) {
      registra.mutate(controllata.richiesta, { onSuccess: (esito) => modale?.registrata(testoEsito, esito) });
    }
  };
  const modifica = () => {
    setControllata(null);
    anteprima.reset();
    registra.reset();
  };

  return (
    <form onSubmit={controlla}>
      <div className="sticky top-0 z-10 bg-superficie pt-2 lg:pt-0">
        <div aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-controllo lg:hidden" />
        <header className="flex items-center gap-3 px-5 pt-3 pb-3 lg:pt-5">
          <Bolla azione={azione} />
          <h2 className="min-w-0 flex-1 text-lg leading-6 font-bold tracking-tight">{titolo}</h2>
          <label className="flex-none">
            <span className="sr-only">{etichettaData}</span>
            <input
              type="date"
              value={data}
              min={minData}
              max={lega.oggi}
              disabled={inAnteprima}
              onChange={(e) => onData(e.target.value)}
              // Sul telefono il calendarietto non si vede, per lasciare posto al titolo: si apre toccando la data.
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  // Senza showPicker la data si scrive a mano.
                }
              }}
              className="num h-9 rounded-full bg-rialzo px-2.5 text-base text-secondario outline-none hover:bg-attivo focus-visible:outline-2 focus-visible:outline-testo disabled:bg-transparent disabled:px-0 disabled:text-tenue max-lg:[&::-webkit-calendar-picker-indicator]:hidden lg:px-3 lg:text-sm"
            />
          </label>
        </header>
      </div>

      <div className="space-y-4 px-5 pt-1 pb-4">
        {inAnteprima ? (
          <>
            <p className="text-sm font-medium text-dato">{testoAnteprima}</p>
            {mostraAnteprima ? (
              mostraAnteprima(anteprima.data as A)
            ) : (
              <AnteprimaCard anteprima={anteprima.data as AnteprimaOperazioneApi} lega={lega} />
            )}
          </>
        ) : (
          <>
            {descrizione && <p className="-mt-1 text-sm text-secondario">{descrizione}</p>}
            {children}
          </>
        )}
      </div>

      <div className="sticky bottom-0 z-10 space-y-3 bg-superficie px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <div className="max-h-40 overflow-y-auto empty:hidden">
          <MessaggioErrore errore={(aggiornata ? anteprima.error : null) ?? registra.error} />
        </div>
        <div className="flex gap-2">
          {inAnteprima ? (
            <>
              <Pulsante tono="piatto" disabled={registra.isPending} onClick={modifica}>
                Modifica
              </Pulsante>
              <Pulsante tono="primario" className="flex-1" inCorso={registra.isPending} onClick={conferma}>
                {testoConferma}
              </Pulsante>
            </>
          ) : (
            <>
              <Pulsante tono="piatto" onClick={() => modale?.chiudi()}>
                Annulla
              </Pulsante>
              <Pulsante
                type="submit"
                tono="primario"
                className="flex-1"
                disabled={richiesta === null}
                inCorso={aggiornata && anteprima.isPending}
              >
                Controlla
              </Pulsante>
            </>
          )}
        </div>
      </div>
    </form>
  );
}

/** L'operazione calcolata dal server: gli avvisi, la card dello storico e gli FM che cambiano. */
function AnteprimaCard({ anteprima, lega }: { anteprima: AnteprimaOperazioneApi; lega: VistaLega }) {
  const cambiati = anteprima.fm.filter((s) => s.prima !== s.dopo);
  return (
    <div className="space-y-4" aria-live="polite">
      <Avvisi avvisi={anteprima.avvisi} />
      <CardOperazione op={anteprima.operazione} nomi={lega.nomi} contenuto />
      {cambiati.length > 0 && (
        <ul className="space-y-1 rounded-2xl bg-rialzo px-4 py-3 text-sm">
          {cambiati.map((s) => (
            <li key={s.fantasquadraId} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">FM di {lega.nomi.get(s.fantasquadraId)}</span>
              <span className="num flex-none">
                <span className="text-secondario">{numero(s.prima)} → </span>
                <span className={`font-semibold ${s.dopo < 0 ? 'text-negativo' : ''}`}>{numero(s.dopo)}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ——— Le parti della card ———

/** Le due colonne delle squadre, come nella card: la destra a specchio, separata da una riga. */
export function DueColonne({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-x-3">{children}</div>;
}

/**
 * La colonna di una squadra: il nome si sceglie come un titolo, sotto cosa fa
 * («cede», «presta», …), poi i suoi giocatori. Senza `onSquadra` il nome è fisso.
 */
export function ColonnaSquadra({
  lega,
  squadra,
  escludi,
  onSquadra,
  azione,
  destra = false,
  accanto,
  children,
}: {
  lega: VistaLega;
  squadra: number;
  /** La squadra dell'altra colonna, che non si può scegliere. */
  escludi?: number;
  onSquadra?: (id: number) => void;
  /** Sotto il nome, piccolo: cosa fa la squadra. */
  azione?: string;
  destra?: boolean;
  /** Accanto al nome, dall'altra parte: per esempio gli FM della squadra. */
  accanto?: ReactNode;
  children: ReactNode;
}) {
  const nome = lega.nomi.get(squadra) ?? '';
  return (
    <fieldset className={`min-w-0 ${destra ? 'border-l border-linea pl-3 text-right' : ''}`}>
      <legend className="sr-only">{azione ? `${nome} ${azione}` : nome}</legend>
      <div className={`flex items-start justify-between gap-3 ${destra ? 'flex-row-reverse' : ''}`}>
        {onSquadra ? (
          <Selettore
            comeTitolo
            etichetta="Fantasquadra"
            valore={String(squadra)}
            opzioni={lega.squadre
              .filter((s) => s.squadra.id !== escludi)
              .map(({ squadra: q }) => ({ valore: String(q.id), testo: q.nome, dettaglio: `${numero(q.fm)} fm` }))}
            onCambia={(v) => onSquadra(Number(v))}
          />
        ) : (
          <p className="min-w-0 text-[15px] leading-5 font-semibold">{nome}</p>
        )}
        {accanto}
      </div>
      {azione && <p className="text-xs text-tenue">{azione}</p>}
      {children}
    </fieldset>
  );
}

/** I giocatori scelti di una colonna. */
export function RigheScelte({ children }: { children: ReactNode }) {
  return <ul className="mt-3 space-y-3">{children}</ul>;
}

/**
 * Un giocatore scelto, come nelle righe della card: nome e valore, la × per
 * toglierlo; sotto i ruoli e, dall'altra parte, un campo (per esempio la
 * quotazione). Nella colonna di destra è a specchio.
 */
export function RigaScelta({
  g,
  destra = false,
  onTogli,
  campo,
  children,
}: {
  g: VistaGiocatore;
  destra?: boolean;
  onTogli?: () => void;
  /** Sulla riga dei ruoli, dalla parte opposta. */
  campo?: ReactNode;
  /** Righe in più sotto, per esempio una nota. */
  children?: ReactNode;
}) {
  const nome = g.contratto.giocatore.nome;
  const specchio = destra ? 'flex-row-reverse' : '';
  return (
    <li>
      <div className={`flex min-h-8 items-center gap-1 ${specchio}`}>
        <p className={`flex min-w-0 flex-1 items-baseline gap-2 ${specchio}`}>
          <span className="min-w-0 truncate text-[15px] leading-5 font-semibold">{nome}</span>
          <span className="num flex-none text-lg leading-5 font-bold text-dato">
            {numero(g.contratto.valoreSvincolo)}
          </span>
        </p>
        {onTogli && (
          <button
            type="button"
            onClick={onTogli}
            aria-label={`Togli ${nome}`}
            className="grid size-8 flex-none place-items-center rounded-full text-tenue transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
          >
            <IconaChiudi className="size-4" />
          </button>
        )}
      </div>
      <div className={`mt-1 flex items-center justify-between gap-2 ${specchio}`}>
        <RuoliMantra giocatore={g.contratto.giocatore} />
        {campo}
      </div>
      {children}
    </li>
  );
}

/** La nota piccola sotto una riga, come «riscatto dal prestito» nella card. */
export function NotaRiga({ children }: { children: ReactNode }) {
  return <p className="mt-1 text-xs text-tenue">{children}</p>;
}

/** Il campo piccolo e tondo di una riga (quotazione, data). */
export const CAMPO_RIGA =
  'num h-8 rounded-full bg-rialzo text-center text-base font-semibold text-testo outline-none placeholder:font-normal placeholder:text-secondario hover:bg-attivo focus-visible:outline-2 focus-visible:outline-testo';

/** La quotazione accanto ai ruoli: «Q.» e il numero, modificabile. */
export function CampoQuotazione({
  g,
  valore,
  onCambia,
}: {
  g: VistaGiocatore;
  valore: string;
  onCambia: (v: string) => void;
}) {
  return (
    <label className="flex flex-none items-center gap-1 text-xs text-tenue">
      <span aria-hidden="true">Q.</span>
      <span className="sr-only">Quotazione di {g.contratto.giocatore.nome}</span>
      <input
        inputMode="numeric"
        value={valore}
        onChange={(e) => onCambia(e.target.value.replace(/\D/g, ''))}
        placeholder={String(g.contratto.quotazione)}
        className={`${CAMPO_RIGA} w-11`}
      />
    </label>
  );
}

/** Il riquadro di testo in fondo alla card, come «Clausole e dettagli»; con `riga` è su una riga sola. */
export function RiquadroTesto({
  etichetta,
  valore,
  onCambia,
  segnaposto,
  riga = false,
  maxLength = 2000,
}: {
  etichetta: string;
  valore: string;
  onCambia: (v: string) => void;
  segnaposto?: string;
  riga?: boolean;
  maxLength?: number;
}) {
  const classe =
    'mt-0.5 block w-full resize-none bg-transparent text-base leading-6 outline-none placeholder:text-tenue lg:text-sm';
  return (
    <label className="block rounded-2xl bg-rialzo px-4 py-3 transition-colors hover:bg-attivo has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-testo">
      <span className="text-xs text-tenue">{etichetta}</span>
      {riga ? (
        <input
          value={valore}
          onChange={(e) => onCambia(e.target.value)}
          maxLength={maxLength}
          placeholder={segnaposto}
          className={classe}
        />
      ) : (
        <textarea
          value={valore}
          onChange={(e) => onCambia(e.target.value)}
          maxLength={maxLength}
          rows={2}
          placeholder={segnaposto}
          className={classe}
        />
      )}
    </label>
  );
}

/** Gli FM che una squadra paga o incassa, come nella card: rossi con il meno, verdi con il più. */
export function RigaFm({ importo }: { importo: number }) {
  if (importo === 0) return null;
  return (
    <p className={`num mt-3 text-base font-bold ${importo < 0 ? 'text-negativo' : 'text-positivo'}`}>
      {conSegno(importo)} <span className="text-sm font-semibold">fm</span>
    </p>
  );
}

/** Una spiegazione breve in fondo al modulo. */
export function NotaModulo({ children }: { children: ReactNode }) {
  return <p className="text-xs text-tenue">{children}</p>;
}

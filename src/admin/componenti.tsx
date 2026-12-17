import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from 'react';
import type { EsitoScritturaApi } from '../shared/admin';
import { IconaAttenzione, IconaCarica, IconaChiudi, IconaMeno, IconaPiu } from '../ui/Icone';
import { TestataPannello } from '../ui/Pannello';
import { erroriDi, inviaJson } from './api';
import { Campo, CLASSE_CAMPO, CLASSE_CAMPO_RIALZATO, CLASSE_CAMPO_RIALZATO_TELEFONO } from '../ui/campi';

/** Riquadro di una sezione dell'area admin. */
export function Sezione({
  titolo,
  descrizione,
  azioni,
  icona,
  children,
  id,
}: {
  titolo: string;
  descrizione?: ReactNode;
  azioni?: ReactNode;
  /** Prima del titolo, per esempio l'icona colorata dell'azione. */
  icona?: ReactNode;
  children?: ReactNode;
  id?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-titolo` : undefined}
      className="scroll-mt-20 rounded-2xl bg-superficie p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-start gap-3">
          {icona}
          <div className="min-w-0">
            <h2 id={id ? `${id}-titolo` : undefined} className={`text-base font-semibold ${icona ? 'leading-11' : ''}`}>
              {titolo}
            </h2>
            {descrizione && <div className={`text-sm text-secondario ${icona ? '-mt-1' : 'mt-1'}`}>{descrizione}</div>}
          </div>
        </div>
        {azioni && <div className="flex shrink-0 items-center gap-2">{azioni}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}

type TonoPulsante = 'primario' | 'neutro' | 'pericolo' | 'piatto';

const TONI_PULSANTE: Record<TonoPulsante, string> = {
  primario: 'bg-primario text-su-primario hover:brightness-110 active:brightness-95',
  neutro: 'bg-rialzo text-testo hover:bg-attivo active:bg-controllo',
  pericolo: 'bg-negativo-fondo text-negativo hover:bg-[#3b1d27] active:bg-[#46212d]',
  piatto: 'text-secondario hover:bg-rialzo hover:text-testo active:bg-attivo',
};

export function Pulsante({
  tono = 'neutro',
  inCorso = false,
  className = '',
  children,
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  tono?: TonoPulsante;
  inCorso?: boolean;
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || inCorso}
      aria-busy={inCorso || undefined}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${TONI_PULSANTE[tono]} ${className}`}
    >
      {inCorso && (
        <span
          aria-hidden="true"
          className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
        />
      )}
      {children}
    </button>
  );
}

// Campi dei moduli: stanno in ui/campi perché li usano anche i simulatori pubblici.
export { Campo, CLASSE_CAMPO, CLASSE_CAMPO_RIALZATO, CLASSE_CAMPO_RIALZATO_TELEFONO };

/** Interruttore acceso/spento, con l'etichetta letta dagli screen reader. */
export function Interruttore({
  acceso,
  onCambia,
  etichetta,
  disabilitato = false,
  modificato = false,
  compatto = false,
  tono = 'positivo',
}: {
  acceso: boolean;
  onCambia: (acceso: boolean) => void;
  etichetta: string;
  disabilitato?: boolean;
  /** Diverso dal valore salvato: mostra un punto accanto. */
  modificato?: boolean;
  /** Più stretto, per stare sulla riga di un titolo. */
  compatto?: boolean;
  /** Acceso verde (per esempio il mercato aperto) o azzurro chiaro come in Leghe (le scelte delle rose). */
  tono?: 'positivo' | 'primario';
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={acceso}
      aria-label={etichetta}
      disabled={disabilitato}
      onClick={() => onCambia(!acceso)}
      className={`relative grid h-11 flex-none place-items-center disabled:cursor-not-allowed disabled:opacity-40 ${
        compatto ? 'w-12' : 'w-14'
      }`}
    >
      <span
        className={`relative rounded-full transition-colors ${compatto ? 'h-6 w-11' : 'h-7 w-12'} ${
          acceso ? (tono === 'primario' ? 'bg-primario' : 'bg-positivo') : 'bg-controllo'
        }`}
      >
        <span
          className={`absolute rounded-full transition-transform motion-reduce:transition-none ${
            acceso && tono === 'primario' ? 'bg-su-primario' : 'bg-testo'
          } ${compatto ? 'top-[3px] left-[3px] size-[18px]' : 'top-1 left-1 size-5'} ${acceso ? 'translate-x-5' : ''}`}
        />
      </span>
      {modificato && <span aria-hidden="true" className="absolute top-1.5 right-0.5 size-2 rounded-full bg-avviso" />}
    </button>
  );
}

/** Errore di una scrittura, con tutte le regole violate. */
export function MessaggioErrore({ errore }: { errore: unknown }) {
  if (!errore) return null;
  const { messaggio, errori } = erroriDi(errore);
  return (
    <div role="alert" className="rounded-xl bg-negativo-fondo px-4 py-3 text-sm">
      <p className="font-medium text-negativo">{messaggio}</p>
      {errori.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-1 pl-5 text-testo">
          {errori.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Avvisi che non bloccano (per esempio FM sotto zero). */
export function Avvisi({ avvisi }: { avvisi: string[] }) {
  if (avvisi.length === 0) return null;
  return (
    <ul className="space-y-1.5 rounded-xl bg-avviso-fondo px-4 py-3 text-sm text-testo">
      {avvisi.map((a) => (
        <li key={a} className="flex gap-2">
          <IconaAttenzione className="mt-0.5 size-4 flex-none text-avviso" />
          {a}
        </li>
      ))}
    </ul>
  );
}

/** Conferma di una scrittura riuscita; se la cache non si è svuotata permette di riprovare. */
export function MessaggioEsito({ esito, testo }: { esito: EsitoScritturaApi | undefined; testo: string }) {
  const [cache, setCache] = useState<'da-fare' | 'in-corso' | 'fatto' | 'errore'>('da-fare');
  if (!esito) return null;
  const riprova = async () => {
    setCache('in-corso');
    try {
      await inviaJson('POST', '/api/admin/cache');
      setCache('fatto');
    } catch {
      setCache('errore');
    }
  };
  return (
    <div role="status" className="space-y-2">
      <p className="rounded-xl bg-positivo-fondo px-4 py-3 text-sm text-testo">
        <span className="font-medium text-positivo">{testo}</span>
      </p>
      <Avvisi avvisi={esito.avvisi} />
      {!esito.cacheSvuotata && cache !== 'fatto' && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-avviso-fondo px-4 py-3 text-sm">
          <p>
            Modifica salvata, ma il sito pubblico potrebbe mostrare ancora i dati di prima.
            {cache === 'errore' && ' Netlify non ha risposto: riprova tra poco.'}
          </p>
          <Pulsante tono="neutro" inCorso={cache === 'in-corso'} onClick={riprova}>
            Aggiorna il sito
          </Pulsante>
        </div>
      )}
    </div>
  );
}

/**
 * Doppia conferma (§9): la modifica parte solo dopo aver scritto la parola
 * indicata. Il server la controlla di nuovo.
 */
export function ConfermaParola({
  parola,
  descrizione,
  testoPulsante,
  inCorso,
  onConferma,
  onAnnulla,
}: {
  parola: string;
  descrizione: ReactNode;
  testoPulsante: string;
  inCorso: boolean;
  onConferma: (parola: string) => void;
  onAnnulla: () => void;
}) {
  const [scritta, setScritta] = useState('');
  const giusta = scritta.trim() === parola;
  return (
    <form
      className="space-y-3 rounded-xl bg-rialzo p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (giusta) onConferma(scritta.trim());
      }}
    >
      <div className="text-sm text-testo">{descrizione}</div>
      <Campo etichetta={`Per confermare scrivi ${parola}`}>
        <input
          value={scritta}
          onChange={(e) => setScritta(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className={CLASSE_CAMPO_RIALZATO}
          autoFocus
        />
      </Campo>
      <div className="flex flex-wrap gap-2">
        <Pulsante type="submit" tono="pericolo" disabled={!giusta} inCorso={inCorso}>
          {testoPulsante}
        </Pulsante>
        <Pulsante tono="piatto" onClick={onAnnulla} disabled={inCorso}>
          Annulla
        </Pulsante>
      </div>
    </form>
  );
}

/** Un file scelto in un `RiquadroFile`: il nome e sotto una riga breve (quanti giocatori, quanto pesa…). */
export interface FileScelto {
  nome: string;
  dettaglio: ReactNode;
  /** Il file non si può usare: la riga sotto il nome diventa rossa. */
  errore?: boolean;
}

/**
 * La scelta di un file: un riquadro grande da toccare (o su cui trascinare il
 * file dai desktop); scelto il file, la sua riga con la × per cambiarlo.
 */
export function RiquadroFile({
  accetta,
  titolo,
  descrizione,
  file,
  iconaFile,
  inLettura = false,
  onFile,
  onTogli,
}: {
  accetta: string;
  titolo: string;
  descrizione: ReactNode;
  file: FileScelto | null;
  /** L'icona colorata nella riga del file scelto. */
  iconaFile: ReactNode;
  inLettura?: boolean;
  onFile: (file: File) => void;
  onTogli: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [sopra, setSopra] = useState(false);

  const trascina = (e: DragEvent) => {
    e.preventDefault();
    setSopra(e.type === 'dragover');
    if (e.type === 'drop') {
      const f = e.dataTransfer.files[0];
      if (f) onFile(f);
    }
  };

  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accetta}
        className="sr-only"
        tabIndex={-1}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
      {file ? (
        <div className="flex items-center gap-3 rounded-2xl bg-rialzo py-3 pr-2 pl-4">
          {iconaFile}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] leading-5 font-semibold">{file.nome}</p>
            <p className={`num mt-0.5 text-xs ${file.errore ? 'text-negativo' : 'text-tenue'}`}>{file.dettaglio}</p>
          </div>
          <button
            type="button"
            onClick={onTogli}
            aria-label="Togli il file per sceglierne un altro"
            className="grid size-10 flex-none place-items-center rounded-full text-tenue transition-colors hover:bg-attivo hover:text-testo active:bg-controllo"
          >
            <IconaChiudi className="size-5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={inLettura}
          onClick={() => input.current?.click()}
          onDragOver={trascina}
          onDragLeave={() => setSopra(false)}
          onDrop={trascina}
          className={`flex w-full items-center gap-4 rounded-2xl px-4 py-4 text-left transition-colors hover:bg-attivo active:bg-controllo disabled:cursor-wait ${
            sopra ? 'bg-attivo' : 'bg-rialzo'
          }`}
        >
          <span className="grid size-12 flex-none place-items-center rounded-full bg-primario/15 text-primario">
            {inLettura ? (
              <span
                aria-hidden="true"
                className="size-5 animate-spin rounded-full border-2 border-current border-r-transparent"
              />
            ) : (
              <IconaCarica className="size-6" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] leading-5 font-semibold">
              {inLettura ? 'Lettura del file…' : titolo}
            </span>
            <span className="mt-1 block text-xs text-tenue">{descrizione}</span>
          </span>
        </button>
      )}
    </>
  );
}

/**
 * La conferma con la parola in un pannello (al centro sui desktop): si apre
 * quando `aperto` diventa vero e avvisa quando si chiude.
 */
export function ConfermaInPannello({
  aperto,
  titolo,
  parola,
  descrizione,
  testoPulsante,
  inCorso,
  errore,
  onConferma,
  onChiudi,
}: {
  aperto: boolean;
  titolo: string;
  parola: string;
  descrizione: ReactNode;
  testoPulsante: string;
  inCorso: boolean;
  errore: unknown;
  onConferma: (parola: string) => void;
  onChiudi: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (aperto && !d.open) d.showModal();
    if (!aperto && d.open) d.close();
  }, [aperto]);
  const chiudi = () => {
    if (!inCorso) ref.current?.close();
  };

  return (
    <dialog
      ref={ref}
      className="pannello pannello-scelta"
      aria-labelledby={idTitolo}
      onClose={(e) => {
        if (e.target === e.currentTarget) onChiudi();
      }}
      onClick={(e) => {
        // Un clic fuori dal pannello (sullo sfondo) lo chiude.
        if (e.target === e.currentTarget) chiudi();
      }}
    >
      <TestataPannello id={idTitolo} titolo={titolo} onChiudi={chiudi} />
      <div className="space-y-4 px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {/* Si monta a ogni apertura: la parola va riscritta ogni volta. */}
        {aperto && (
          <ConfermaParola
            parola={parola}
            descrizione={descrizione}
            testoPulsante={testoPulsante}
            inCorso={inCorso}
            onConferma={onConferma}
            onAnnulla={chiudi}
          />
        )}
        <MessaggioErrore errore={errore} />
      </div>
    </dialog>
  );
}

/** Un numero intero con − e + ai lati, per i valori che si cambiano di poco (i parametri della lega). */
export function NumeroConPassi({
  etichetta,
  valore,
  onCambia,
  min = 0,
  max = 999,
}: {
  /** Per gli screen reader: il campo e i due pulsanti. */
  etichetta: string;
  valore: string;
  onCambia: (valore: string) => void;
  min?: number;
  max?: number;
}) {
  const n = Number(valore) || 0;
  return (
    <div className="flex flex-none items-center gap-0.5 rounded-full bg-rialzo p-1">
      <button
        type="button"
        aria-label={`${etichetta}: uno in meno`}
        disabled={n <= min}
        onClick={() => onCambia(String(Math.max(min, n - 1)))}
        className="grid size-9 place-items-center rounded-full text-secondario transition-colors hover:bg-attivo hover:text-testo disabled:opacity-35 disabled:hover:bg-transparent"
      >
        <IconaMeno className="size-5" />
      </button>
      <input
        aria-label={etichetta}
        inputMode="numeric"
        value={valore}
        onChange={(e) => onCambia(e.target.value.replace(/\D/g, '').slice(0, String(max).length))}
        className="num h-9 w-11 bg-transparent text-center text-base font-semibold outline-none focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-testo"
      />
      <button
        type="button"
        aria-label={`${etichetta}: uno in più`}
        disabled={n >= max}
        onClick={() => onCambia(String(Math.min(max, n + 1)))}
        className="grid size-9 place-items-center rounded-full bg-primario text-su-primario transition-[filter] hover:brightness-110 disabled:opacity-35"
      >
        <IconaPiu className="size-5" />
      </button>
    </div>
  );
}

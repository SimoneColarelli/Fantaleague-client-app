import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { EsitoScritturaApi } from '../shared/admin';
import { IconaAttenzione } from '../ui/Icone';
import { erroriDi, inviaJson } from './api';

/** Riquadro di una sezione dell'area admin. */
export function Sezione({
  titolo,
  descrizione,
  azioni,
  children,
  id,
}: {
  titolo: string;
  descrizione?: ReactNode;
  azioni?: ReactNode;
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
        <div className="min-w-0">
          <h2 id={id ? `${id}-titolo` : undefined} className="text-base font-semibold">
            {titolo}
          </h2>
          {descrizione && <div className="mt-1 text-sm text-secondario">{descrizione}</div>}
        </div>
        {azioni && <div className="flex shrink-0 items-center gap-2">{azioni}</div>}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}

type TonoPulsante = 'primario' | 'neutro' | 'pericolo' | 'piatto';

const TONI_PULSANTE: Record<TonoPulsante, string> = {
  primario: 'bg-testo text-fondo hover:bg-white/85 active:bg-white/75',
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

/** Campo di testo o numero: 16 px, così il telefono non ingrandisce la pagina. */
const CAMPO =
  'h-11 w-full min-w-0 rounded-xl px-3.5 text-base text-testo transition-colors outline-none placeholder:text-tenue focus-visible:outline-2 focus-visible:outline-testo disabled:opacity-60';
/** Campo su una superficie. */
export const CLASSE_CAMPO = `${CAMPO} bg-rialzo hover:bg-attivo`;
/** Campo dentro un riquadro già rialzato. */
export const CLASSE_CAMPO_RIALZATO = `${CAMPO} bg-attivo hover:bg-controllo`;
/** Rialzato sul telefono, dove sta in un riquadro; su una superficie dagli schermi medi in su. */
export const CLASSE_CAMPO_RIALZATO_TELEFONO = `${CAMPO} bg-attivo hover:bg-controllo sm:bg-rialzo sm:hover:bg-attivo`;

export function Campo({
  etichetta,
  aiuto,
  children,
  className = '',
}: {
  etichetta: string;
  aiuto?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="mb-1.5 block text-sm text-secondario">{etichetta}</span>
      {children}
      {aiuto && <span className="mt-1.5 block text-xs text-tenue">{aiuto}</span>}
    </label>
  );
}

/** Interruttore acceso/spento, con l'etichetta letta dagli screen reader. */
export function Interruttore({
  acceso,
  onCambia,
  etichetta,
  disabilitato = false,
  modificato = false,
}: {
  acceso: boolean;
  onCambia: (acceso: boolean) => void;
  etichetta: string;
  disabilitato?: boolean;
  /** Diverso dal valore salvato: mostra un punto accanto. */
  modificato?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={acceso}
      aria-label={etichetta}
      disabled={disabilitato}
      onClick={() => onCambia(!acceso)}
      className="relative grid h-11 w-14 flex-none place-items-center disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span className={`relative h-7 w-12 rounded-full transition-colors ${acceso ? 'bg-positivo' : 'bg-controllo'}`}>
        <span
          className={`absolute top-1 left-1 size-5 rounded-full bg-testo transition-transform motion-reduce:transition-none ${
            acceso ? 'translate-x-5' : ''
          }`}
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

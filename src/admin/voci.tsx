// Pezzi delle Impostazioni, sui riferimenti di Leghe (docs/riprogettazione-ux-ui.md
// §4): l'elenco a gruppi come «Opzioni di lega» e le pagine di dettaglio come
// «Calcolo», con la freccia indietro e «Salva» a pillola in fondo.

import { useId, type ReactNode } from 'react';
import { Link } from 'react-router';
import { IconaAvanti, IconaIndietro, IconaScarica } from '../ui/Icone';
import { Bolla, type IdAzione } from './azioni';

/** Una pagina delle impostazioni: la freccia indietro col titolo, la descrizione e sotto il contenuto. */
export function PaginaVoce({
  titolo,
  descrizione,
  indietro = '/admin/impostazioni',
  etichettaIndietro = 'Torna alle impostazioni',
  children,
}: {
  titolo: string;
  descrizione?: ReactNode;
  indietro?: string;
  etichettaIndietro?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div>
        <div className="-ml-2.5 flex items-center gap-1">
          <Link
            to={indietro}
            aria-label={etichettaIndietro}
            className="grid size-11 flex-none place-items-center rounded-full text-secondario transition-colors hover:bg-superficie hover:text-testo active:bg-rialzo"
          >
            <IconaIndietro className="size-6" />
          </Link>
          <h1 className="min-w-0 truncate text-[22px] leading-8 font-bold tracking-tight">{titolo}</h1>
        </div>
        {descrizione && <div className="mt-2 text-sm text-secondario">{descrizione}</div>}
      </div>
      {children}
    </div>
  );
}

/** Un gruppo di righe in un riquadro molto arrotondato, con il titolo sopra se serve. */
export function Gruppo({ titolo, nota, children }: { titolo?: string; nota?: ReactNode; children: ReactNode }) {
  const id = useId();
  const elenco = (
    <>
      <ul className="divide-y divide-linea overflow-hidden rounded-3xl bg-superficie">{children}</ul>
      {nota && <p className="mt-2 px-1 text-xs text-tenue">{nota}</p>}
    </>
  );
  if (!titolo) return <div>{elenco}</div>;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 px-1 text-[15px] font-semibold">
        {titolo}
      </h2>
      {elenco}
    </section>
  );
}

const RIGA = 'flex min-h-[4.5rem] items-center gap-3.5 px-4 py-3';

function TestoRiga({ titolo, sottotitolo }: { titolo: ReactNode; sottotitolo?: ReactNode }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-[15px] leading-5 font-semibold">{titolo}</span>
      {sottotitolo && <span className="mt-0.5 block text-[13px] leading-5 text-secondario">{sottotitolo}</span>}
    </span>
  );
}

/**
 * Una riga che porta a un'altra pagina (o scarica un file): l'icona colorata,
 * il nome, il valore in azzurro a destra e la freccia.
 */
export function RigaLink({
  a,
  azione,
  titolo,
  sottotitolo,
  valore,
  scarica = false,
}: {
  a: string;
  azione?: IdAzione;
  titolo: ReactNode;
  sottotitolo?: ReactNode;
  valore?: ReactNode;
  /** Un file da scaricare: un link vero, con la freccia in giù. */
  scarica?: boolean;
}) {
  const classe = `${RIGA} transition-colors hover:bg-rialzo active:bg-attivo`;
  const contenuto = (
    <>
      {azione && <Bolla azione={azione} />}
      <TestoRiga titolo={titolo} sottotitolo={sottotitolo} />
      {valore !== undefined && <span className="num flex-none text-sm text-primario">{valore}</span>}
      {scarica ? (
        <IconaScarica className="size-5 flex-none text-tenue" />
      ) : (
        <IconaAvanti className="size-5 flex-none text-tenue" />
      )}
    </>
  );
  return (
    <li>
      {scarica ? (
        <a href={a} download className={classe}>
          {contenuto}
        </a>
      ) : (
        <Link to={a} className={classe}>
          {contenuto}
        </Link>
      )}
    </li>
  );
}

/** Un riquadro libero (per esempio la scelta di un file), con il titolo sopra come i gruppi. */
export function Riquadro({ titolo, children }: { titolo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 px-1 text-[15px] font-semibold">
        {titolo}
      </h2>
      <div className="space-y-3 rounded-3xl bg-superficie p-3">{children}</div>
    </section>
  );
}

/** Una riga che fa qualcosa nella pagina stessa, come aggiungere una fascia. */
export function RigaPulsante({
  icona,
  titolo,
  disabled = false,
  onClick,
}: {
  icona: ReactNode;
  titolo: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        onClick={onClick}
        className="flex min-h-14 w-full items-center gap-3.5 px-4 py-2.5 text-left transition-colors hover:bg-rialzo active:bg-attivo disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
      >
        <span className="grid size-9 flex-none place-items-center rounded-full bg-rialzo text-secondario">{icona}</span>
        <span className="text-[15px] font-medium">{titolo}</span>
      </button>
    </li>
  );
}

/** Una riga con un comando a destra, come le voci di «Calcolo» in Leghe. */
export function RigaControllo({
  titolo,
  sottotitolo,
  children,
}: {
  titolo: ReactNode;
  sottotitolo?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className={RIGA}>
      <TestoRiga titolo={titolo} sottotitolo={sottotitolo} />
      {children}
    </li>
  );
}

/**
 * «Salva» a pillola in fondo alla pagina: resta in vista sopra la barra di
 * navigazione finché la pagina scorre. Spento finché non c'è niente da salvare.
 */
export function PillolaSalva({
  testo = 'Salva',
  disabled = false,
  inCorso = false,
  pericolo = false,
  onClick,
  annulla,
}: {
  testo?: string;
  disabled?: boolean;
  inCorso?: boolean;
  /** Per un'azione che sostituisce dati, come il ripristino. */
  pericolo?: boolean;
  onClick: () => void;
  /** Accanto alla pillola, per tornare ai valori salvati. */
  annulla?: () => void;
}) {
  return (
    <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-10 flex justify-center gap-2 pt-2 lg:bottom-6">
      {annulla && (
        <button
          type="button"
          onClick={annulla}
          disabled={inCorso}
          className="h-12 flex-none rounded-full bg-attivo px-5 text-[15px] font-medium shadow-[0_8px_24px_rgb(0_0_0/0.4)] transition-colors hover:bg-controllo disabled:opacity-60"
        >
          Annulla
        </button>
      )}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || inCorso}
        aria-busy={inCorso || undefined}
        className={`inline-flex h-12 w-full max-w-xs min-w-0 items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold shadow-[0_8px_24px_rgb(0_0_0/0.4)] transition-[filter,background-color,color] hover:brightness-110 active:brightness-95 disabled:cursor-not-allowed disabled:shadow-none disabled:hover:brightness-100 ${
          pericolo
            ? 'bg-negativo-fondo text-negativo hover:bg-[#3b1d27] hover:brightness-100'
            : 'bg-primario text-su-primario disabled:bg-[#4a5d80] disabled:text-[#1b2940]'
        }`}
      >
        {inCorso && (
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
          />
        )}
        {testo}
      </button>
    </div>
  );
}

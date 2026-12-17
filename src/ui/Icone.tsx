import type { SVGProps } from 'react';

type PropsIcona = SVGProps<SVGSVGElement>;

function Icona({ children, ...props }: PropsIcona) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export const IconaSquadre = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M12 3 4 6v6c0 4.4 3.4 8 8 9 4.6-1 8-4.6 8-9V6l-8-3Z" />
  </Icona>
);

export const IconaGiocatori = (p: PropsIcona) => (
  <Icona {...p}>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
  </Icona>
);

export const IconaOperazioni = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" />
  </Icona>
);

export const IconaSimulatori = (p: PropsIcona) => (
  <Icona {...p}>
    <rect x="5" y="3" width="14" height="18" rx="2" />
    <path d="M8 7h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01" />
  </Icona>
);

export const IconaRegolamento = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5v-15Z" />
    <path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19M9 7h6" />
  </Icona>
);

export const IconaAdmin = (p: PropsIcona) => (
  <Icona {...p}>
    <rect x="5" y="10" width="14" height="10" rx="2" />
    <path d="M8 10V7a4 4 0 0 1 8 0v3" />
  </Icona>
);

export const IconaCerca = (p: PropsIcona) => (
  <Icona {...p}>
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </Icona>
);

export const IconaPiu = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M12 5v14M5 12h14" />
  </Icona>
);

export const IconaMeno = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M5 12h14" />
  </Icona>
);

export const IconaChiudi = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icona>
);

export const IconaAttenzione = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M12 4 2.8 19.5h18.4L12 4Z" />
    <path d="M12 10v4.5M12 17.2h.01" />
  </Icona>
);

export const IconaGiu = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icona>
);

export const IconaCasa = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4v-9.5Z" />
  </Icona>
);

export const IconaImpostazioni = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icona>
);

export const IconaEsci = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9" />
  </Icona>
);

export const IconaIndietro = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m15 6-6 6 6 6" />
  </Icona>
);

/** Cerchio con la spunta: qualcosa in regola. */
export const IconaFatto = (p: PropsIcona) => (
  <Icona {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="m8.3 12.2 2.5 2.5 4.9-5.2" />
  </Icona>
);

export const IconaSpunta = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icona>
);

/** Negozio con la tenda: il mercato dell'area admin. */
export const IconaMercato = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M4.5 4h15L21 9H3l1.5-5Z" />
    <path d="M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0" />
    <path d="M5 11.5V20h14v-8.5M10 20v-4.5h4V20" />
  </Icona>
);

/** Lista con la spunta: convocati e Serie A. */
export const IconaConvocati = (p: PropsIcona) => (
  <Icona {...p}>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4V3h6v1M9 12.5l2 2 4-4.5" />
  </Icona>
);

/** Frecce che girano: il prestito, che poi torna indietro. */
export const IconaPrestiti = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" />
  </Icona>
);

/** Persona con il meno: lo svincolo. */
export const IconaSvincolo = (p: PropsIcona) => (
  <Icona {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20c.7-3.4 3.3-5.5 6.5-5.5s5.8 2.1 6.5 5.5M16 11h6" />
  </Icona>
);

/** Calendario con il più: il prolungamento del contratto. */
export const IconaProlungamento = (p: PropsIcona) => (
  <Icona {...p}>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5" />
  </Icona>
);

/** Freccia che torna: la fine anticipata del prestito. */
export const IconaFinePrestito = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h11a5 5 0 0 1 0 10h-3" />
  </Icona>
);

/** Banconota: i movimenti di FM. */
export const IconaMovimentoFm = (p: PropsIcona) => (
  <Icona {...p}>
    <rect x="2.5" y="6" width="19" height="12" rx="2" />
    <circle cx="12" cy="12" r="2.5" />
    <path d="M6 12h.01M18 12h.01" />
  </Icona>
);

/** Frecce in cerchio: gli aggiornamenti dal listone. */
export const IconaAggiornamento = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M20 12a8 8 0 0 1-14 5.3L4 15.5M4 20.5v-5h5M4 12a8 8 0 0 1 14-5.3l2 1.8M20 3.5v5h-5" />
  </Icona>
);

/** Linea che sale: l'aggiornamento delle quotazioni. */
export const IconaQuotazioni = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m3 17 6-6 4 4 8-8M15 7h6v6" />
  </Icona>
);

/** Foglio con le righe: il listone, che dice chi è in Serie A. */
export const IconaListone = (p: PropsIcona) => (
  <Icona {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2" />
    <path d="M3 9.5h18M3 15h18M9 4v16" />
  </Icona>
);

/** Foglio con la freccia in su: un file da caricare. */
export const IconaCarica = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z" />
    <path d="M14 3v5h5M12 17.5v-6M9.5 14 12 11.5l2.5 2.5" />
  </Icona>
);

/** Martelletto: l'asta. */
export const IconaAsta = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m14 13-7.5 7.5a2.1 2.1 0 0 1-3-3L11 10M16 16l5-5M8 8l5-5M9.5 6.5l8 8M20 12l-8-8" />
  </Icona>
);

/** Clessidra: la scadenza dei contratti. */
export const IconaScadenze = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M6 3h12M6 21h12M7 3v3.5a5 5 0 0 0 10 0V3M7 21v-3.5a5 5 0 0 1 10 0V21" />
  </Icona>
);

/** Barre che salgono: le fasce di valore. */
export const IconaFasce = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M5 20v-5M11 20v-9M17 20V5M3 20h18" />
  </Icona>
);

/** Archivio di dati: backup e ripristino. */
export const IconaBackup = (p: PropsIcona) => (
  <Icona {...p}>
    <ellipse cx="12" cy="6" rx="7" ry="3" />
    <path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3" />
  </Icona>
);

/** Freccia verso il basso: scaricare un file. */
export const IconaScarica = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14" />
  </Icona>
);

/** Freccia a destra, in fondo alle righe che portano a un'altra pagina. */
export const IconaAvanti = (p: PropsIcona) => (
  <Icona {...p}>
    <path d="m9 6 6 6-6 6" />
  </Icona>
);

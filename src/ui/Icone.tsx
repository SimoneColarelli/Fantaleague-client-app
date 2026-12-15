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

/** Il marchio della lega: una M dentro lo scudo delle fantasquadre. */
export const Marchio = (p: PropsIcona) => (
  <svg viewBox="0 0 32 32" aria-hidden="true" {...p}>
    <path d="M16 2 4 6.5v9C4 22.6 9.2 28.3 16 30c6.8-1.7 12-7.4 12-14.5v-9L16 2Z" fill="#60a5fa" />
    <path
      d="M9.5 21V11.5l6.5 7 6.5-7V21"
      fill="none"
      stroke="#0b1120"
      strokeWidth={2.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

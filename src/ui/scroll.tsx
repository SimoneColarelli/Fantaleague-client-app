import { ScrollRestoration } from 'react-router';

/**
 * Una posizione di scroll per pagina. Cambiare filtri, schede o il giocatore
 * aperto (parametri dell'indirizzo) non fa saltare la pagina; aprendo un'altra
 * pagina si parte dall'alto, o da dove la si era lasciata se ci si torna.
 */
export function PosizioneScroll() {
  return <ScrollRestoration getKey={(posizione) => posizione.pathname} />;
}

/**
 * Porta al centro della sua fila che scorre di lato (schede, chip) l'elemento
 * scelto, senza muovere la pagina in verticale come farebbe scrollIntoView.
 */
export function centraInFila(elemento: HTMLElement | null) {
  let fila = elemento?.parentElement ?? null;
  while (fila && !/(auto|scroll)/.test(getComputedStyle(fila).overflowX)) fila = fila.parentElement;
  if (!elemento || !fila) return;
  const f = fila.getBoundingClientRect();
  const e = elemento.getBoundingClientRect();
  fila.scrollLeft += e.left + e.width / 2 - (f.left + f.width / 2);
}

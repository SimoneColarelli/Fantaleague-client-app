import { fasciaDi } from './fasce';
import type { Fascia } from './tipi';

/** I dq delle fasce in centesimi interi: i conti restano esatti anche con i decimali. */
function centesimi(x: number): number {
  return Math.round(x * 100);
}

/**
 * Valore di svincolo: port della funzione Java `calculateCurrentValue`,
 * con la tabella fasce modificabile.
 *
 * - dq = 0: il valore è il prezzo.
 * - dq > 0: per dq volte si somma il dq+ della fascia del valore corrente,
 *   togliendo i decimali a ogni passo.
 * - dq < 0: una sola volta si somma dq− × |dq| della fascia del prezzo,
 *   togliendo i decimali.
 * - Il risultato è almeno 1.
 *
 * "Togliere i decimali" va verso lo zero, come il cast `(int)` di Java.
 */
export function valoreSvincolo(prezzo: number, dq: number, fasce: readonly Fascia[]): number {
  if (!Number.isInteger(prezzo) || !Number.isInteger(dq)) {
    throw new Error(`Prezzo e dq devono essere interi (prezzo ${prezzo}, dq ${dq})`);
  }
  let valore = prezzo;
  if (dq === 0) return valore;

  if (dq > 0) {
    for (let i = 0; i < dq; i++) {
      const f = fasciaDi(valore, fasce);
      // Come in Java: un valore fuori da tutte le fasce resta com'è.
      if (f) valore = Math.trunc((valore * 100 + centesimi(f.dqPiu)) / 100);
    }
  } else {
    const f = fasciaDi(valore, fasce);
    if (f) valore = Math.trunc((valore * 100 + centesimi(f.dqMeno) * -dq) / 100);
  }

  return valore > 0 ? valore : 1;
}

/** Una quotazione vuota, non numerica o ≤ 0 vale 1; le altre si arrotondano all'intero. */
export function normalizzaQuotazione(quotazione: unknown): number {
  const q = typeof quotazione === 'string' ? Number(quotazione.replace(',', '.')) : quotazione;
  if (typeof q !== 'number' || !Number.isFinite(q)) return 1;
  const intera = Math.round(q);
  return intera >= 1 ? intera : 1;
}

export interface ValoreContratto {
  prezzo: number;
  dq: number;
  quotazione: number;
}

export interface NuovoValore {
  dq: number;
  valoreSvincolo: number;
}

/**
 * Nuovi dq e valore di un contratto (non in prestito) quando la quotazione
 * diventa `nuovaQuotazione`: dq += nuova − precedente, valore ricalcolato dal prezzo.
 */
export function ricalcolaValore(
  contratto: ValoreContratto,
  nuovaQuotazione: number,
  fasce: readonly Fascia[],
): NuovoValore {
  const dq = contratto.dq + (nuovaQuotazione - contratto.quotazione);
  return { dq, valoreSvincolo: valoreSvincolo(contratto.prezzo, dq, fasce) };
}

export interface SimulazioneValore extends NuovoValore {
  /** Vero se il giocatore è in prestito: dq e valore restano fermi. */
  bloccatoDalPrestito: boolean;
}

/** Simulatore del valore (§5.16): un giocatore e un'ipotetica nuova quotazione. */
export function simulaValore(
  contratto: ValoreContratto & { valoreSvincolo: number; inPrestito: boolean },
  nuovaQuotazione: number,
  fasce: readonly Fascia[],
): SimulazioneValore {
  if (contratto.inPrestito) {
    return { dq: contratto.dq, valoreSvincolo: contratto.valoreSvincolo, bloccatoDalPrestito: true };
  }
  return {
    ...ricalcolaValore(contratto, normalizzaQuotazione(nuovaQuotazione), fasce),
    bloccatoDalPrestito: false,
  };
}

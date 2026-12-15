import { fallito, riuscito, type Esito } from './tipi';

export type AzioneConvocato = 'entrata' | 'uscita';

export interface InputCambioConvocato {
  azione: AzioneConvocato;
  nomeGiocatore: string;
  /** Il giocatore è in rosa nella squadra che lo convoca. */
  convocabile: boolean;
  mercatoAperto: boolean;
  /** Cambi già conteggiati per la squadra nel periodo corrente. */
  cambiUsati: number;
  maxCambi: number;
}

export interface CambioConvocato {
  /** Il cambio conta per il limite del periodo. */
  conteggiato: boolean;
}

/**
 * Convocazioni (§5.10): nei periodi di mercato i cambi sono liberi; nei
 * periodi di non mercato ogni ingresso in lista conta come un cambio, fino
 * al massimo. Le uscite sono sempre libere.
 */
export function verificaCambioConvocato(input: InputCambioConvocato): Esito<CambioConvocato> {
  if (input.azione === 'uscita') return riuscito({ conteggiato: false });

  if (!input.convocabile) {
    return fallito([`${input.nomeGiocatore} non è in rosa: non può essere convocato.`]);
  }
  if (input.mercatoAperto) return riuscito({ conteggiato: false });
  if (input.cambiUsati >= input.maxCambi) {
    return fallito([
      `Limite di cambi raggiunto: ${input.cambiUsati} su ${input.maxCambi} in questo periodo.`,
    ]);
  }
  return riuscito({ conteggiato: true });
}

/** Testo per il contatore dei cambi. */
export function descriviCambi(mercatoAperto: boolean, cambiUsati: number, maxCambi: number): string {
  return mercatoAperto ? 'Mercato aperto: cambi liberi' : `Cambi convocati ${cambiUsati} / ${maxCambi}`;
}

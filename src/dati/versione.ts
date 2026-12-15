import type { QueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import type { DatiApi, VersioneApi } from '../shared/api';
import { leggiJson, messaggioErrore } from './api';
import { chiavi } from './query';

/**
 * Controllo della versione dei dati (docs/progettazione-v2.md §3.5): l'app
 * chiede solo il numero di versione (risponde la CDN) e riscarica i dati solo
 * se è cambiato.
 */
export interface StatoVersione {
  inCorso: boolean;
  /** Ultima volta (ms) in cui i dati locali risultavano aggiornati. */
  ultimoControllo: number | null;
  /** Messaggio dell'ultimo controllo fallito; `null` se è andato bene. */
  errore: string | null;
}

const CHIAVE_ULTIMO_CONTROLLO = 'magic-fantaleague:ultimo-controllo';
/** Al ritorno sull'app si ricontrolla al massimo una volta al minuto. */
export const INTERVALLO_MINIMO_MS = 60_000;

function leggiUltimoControllo(): number | null {
  try {
    const valore = Number(localStorage.getItem(CHIAVE_ULTIMO_CONTROLLO));
    return Number.isFinite(valore) && valore > 0 ? valore : null;
  } catch {
    return null;
  }
}

function salvaUltimoControllo(istante: number) {
  try {
    localStorage.setItem(CHIAVE_ULTIMO_CONTROLLO, String(istante));
  } catch {
    // Senza localStorage l'indicatore vale solo per questa sessione.
  }
}

let stato: StatoVersione = { inCorso: false, ultimoControllo: leggiUltimoControllo(), errore: null };
let ultimoTentativo = 0;
const ascoltatori = new Set<() => void>();

function imposta(modifiche: Partial<StatoVersione>) {
  stato = { ...stato, ...modifiche };
  for (const ascoltatore of ascoltatori) ascoltatore();
}

function iscrivi(ascoltatore: () => void) {
  ascoltatori.add(ascoltatore);
  return () => ascoltatori.delete(ascoltatore);
}

export function useStatoVersione(): StatoVersione {
  return useSyncExternalStore(iscrivi, () => stato);
}

/**
 * Confronta la versione del server con quella dei dati locali e, se è
 * diversa, riscarica le query in uso (le altre si riscaricano quando servono).
 * Senza `forza` non ripete il controllo prima di un minuto dal precedente.
 */
export async function controllaVersione(client: QueryClient, forza = false): Promise<void> {
  const adesso = Date.now();
  if (stato.inCorso) return;
  if (!forza && adesso - ultimoTentativo < INTERVALLO_MINIMO_MS) return;
  ultimoTentativo = adesso;
  imposta({ inCorso: true });

  try {
    const { versione } = await leggiJson<VersioneApi>('/api/versione', { cache: 'no-cache' });
    const locale = client.getQueryData<DatiApi>(chiavi.dati)?.versione;
    // Senza dati locali la query dei dati sta già scaricando quelli nuovi.
    if (locale !== undefined && locale !== versione) {
      await client.invalidateQueries();
      const query = client.getQueryState<DatiApi>(chiavi.dati);
      if (query?.status === 'error') throw query.error;
      // La CDN può servire ancora la copia vecchia per qualche istante.
      const scaricata = query?.data?.versione;
      if (scaricata !== undefined && scaricata < versione) {
        imposta({ inCorso: false, errore: 'I dati nuovi non sono ancora disponibili: riprova tra poco.' });
        return;
      }
    }
    const fine = Date.now();
    salvaUltimoControllo(fine);
    imposta({ inCorso: false, ultimoControllo: fine, errore: null });
  } catch (errore) {
    imposta({ inCorso: false, errore: messaggioErrore(errore) });
  }
}

/** Ricontrolla quando l'utente torna sull'app o la connessione ritorna. */
export function avviaControlloAutomatico(client: QueryClient): () => void {
  const controlla = () => {
    if (document.visibilityState === 'visible') void controllaVersione(client);
  };
  document.addEventListener('visibilitychange', controlla);
  window.addEventListener('online', controlla);
  return () => {
    document.removeEventListener('visibilitychange', controlla);
    window.removeEventListener('online', controlla);
  };
}

import type { QueryClient } from '@tanstack/react-query';
import type { DatiApi, VersioneApi } from '../shared/api';
import { leggiJson } from './api';
import { chiavi } from './query';

/**
 * Controllo della versione dei dati (docs/progettazione-v2.md §3.5): l'app
 * chiede solo il numero di versione (risponde la CDN) e riscarica i dati solo
 * se è cambiato. Avviene in automatico, senza indicatori a schermo.
 */

/** Al ritorno sull'app si ricontrolla al massimo una volta al minuto. */
export const INTERVALLO_MINIMO_MS = 60_000;

let inCorso = false;
let ultimoTentativo = 0;

/**
 * Confronta la versione del server con quella dei dati locali e, se è
 * diversa, riscarica le query in uso (le altre si riscaricano quando servono).
 * Senza `forza` non ripete il controllo prima di un minuto dal precedente.
 * Se il server non risponde restano i dati locali: si riprova alla volta dopo.
 */
export async function controllaVersione(client: QueryClient, forza = false): Promise<void> {
  const adesso = Date.now();
  if (inCorso) return;
  if (!forza && adesso - ultimoTentativo < INTERVALLO_MINIMO_MS) return;
  ultimoTentativo = adesso;
  inCorso = true;

  try {
    const { versione } = await leggiJson<VersioneApi>('/api/versione', { cache: 'no-cache' });
    const locale = client.getQueryData<DatiApi>(chiavi.dati)?.versione;
    // Senza dati locali la query dei dati sta già scaricando quelli nuovi.
    if (locale !== undefined && locale !== versione) {
      await client.invalidateQueries();
      // La CDN può servire ancora la copia vecchia per qualche istante:
      // in quel caso il prossimo ritorno sull'app ricontrolla subito.
      const scaricata = client.getQueryData<DatiApi>(chiavi.dati)?.versione;
      if (scaricata !== undefined && scaricata < versione) ultimoTentativo = 0;
    }
  } catch {
    // Offline o server non raggiungibile: l'app continua con i dati locali.
  } finally {
    inCorso = false;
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

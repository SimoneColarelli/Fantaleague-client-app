import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { FORMATO_DATI } from '../shared/api';

const TRENTA_GIORNI = 30 * 24 * 60 * 60 * 1000;

/**
 * I dati restano validi finché la versione sul server non cambia
 * (docs/progettazione-v2.md §3.5): nessun aggiornamento automatico per
 * tempo, focus o riconnessione. Li rinnova solo il controllo della versione.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: Infinity,
      // Le query non si eliminano mai dalla memoria: sono poche e piccole.
      // Attenzione: un gcTime sopra i ~24,8 giorni supera il massimo di
      // setTimeout, il timer scatta subito e la libreria cancellerebbe i dati
      // appena ripresi dalla copia locale, riscaricandoli a ogni avvio.
      gcTime: Infinity,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      // Con i dati in cache l'app funziona anche offline.
      networkMode: 'offlineFirst',
    },
  },
});

/** Copia locale dei dati in IndexedDB; senza IndexedDB l'app funziona lo stesso, senza copia. */
const persister = createAsyncStoragePersister({
  storage:
    typeof indexedDB === 'undefined'
      ? undefined
      : {
          getItem: (chiave: string) => get<string>(chiave).then((v) => v ?? null),
          setItem: (chiave: string, valore: string) => set(chiave, valore),
          removeItem: (chiave: string) => del(chiave),
        },
  key: 'magic-fantaleague:dati',
  throttleTime: 1000,
});

export const opzioniPersistenza: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: TRENTA_GIORNI,
  // Se cambia la forma dei dati, la copia locale vecchia si scarta.
  buster: FORMATO_DATI,
  // I dati dell'area admin non si salvano: si leggono sempre dal database.
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => query.state.status === 'success' && query.queryKey[0] !== 'admin',
  },
};

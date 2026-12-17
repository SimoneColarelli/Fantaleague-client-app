import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { ErroreApi, leggiJson } from '../dati/api';
import { chiavi as chiaviPubbliche } from '../dati/query';
import type { DatiAdminApi, EsitoScritturaApi, OperazioniAdminApi, SessioneApi } from '../shared/admin';

export const chiaviAdmin = {
  sessione: ['admin', 'sessione'] as const,
  dati: ['admin', 'dati'] as const,
  backupSalvati: ['admin', 'backup-salvati'] as const,
  operazioni: ['admin', 'operazioni'] as const,
};

/** Le query dell'admin leggono sempre dal server e non si salvano in locale. */
const sempreFresche = {
  staleTime: 0,
  refetchOnMount: 'always',
  networkMode: 'online',
  retry: false,
} as const;

export const querySessione = queryOptions({
  queryKey: chiaviAdmin.sessione,
  queryFn: () => leggiJson<SessioneApi>('/api/admin/sessione'),
  ...sempreFresche,
});

export const queryDatiAdmin = queryOptions({
  queryKey: chiaviAdmin.dati,
  queryFn: () => leggiJson<DatiAdminApi>('/api/admin/dati'),
  ...sempreFresche,
});

export const queryOperazioniAdmin = queryOptions({
  queryKey: chiaviAdmin.operazioni,
  queryFn: () => leggiJson<OperazioniAdminApi>('/api/admin/operazioni'),
  ...sempreFresche,
});

/** Errore di una scrittura: il messaggio e l'elenco delle regole violate. */
export class ErroreScritturaApi extends ErroreApi {
  constructor(
    stato: number,
    messaggio: string,
    readonly errori: string[],
  ) {
    super(stato, messaggio);
  }
}

/** Invia una richiesta JSON alle API admin. */
export async function inviaJson<T>(metodo: 'POST' | 'PUT' | 'DELETE', percorso: string, corpo?: unknown): Promise<T> {
  let risposta: Response;
  try {
    risposta = await fetch(percorso, {
      method: metodo,
      headers:
        corpo === undefined
          ? { accept: 'application/json' }
          : { accept: 'application/json', 'content-type': 'application/json' },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch {
    throw new ErroreScritturaApi(0, 'Connessione assente: la modifica non è stata inviata.', []);
  }
  let json: unknown = null;
  try {
    json = await risposta.json();
  } catch {
    // Corpo non JSON: si usa il messaggio generico.
  }
  if (!risposta.ok) {
    const c = (json ?? {}) as { errore?: unknown; errori?: unknown };
    throw new ErroreScritturaApi(
      risposta.status,
      typeof c.errore === 'string' ? c.errore : `Il server ha risposto con l'errore ${risposta.status}.`,
      Array.isArray(c.errori) ? c.errori.filter((e): e is string => typeof e === 'string') : [],
    );
  }
  return json as T;
}

export function erroriDi(errore: unknown): {
  messaggio: string;
  errori: string[];
} {
  if (errore instanceof ErroreScritturaApi) return { messaggio: errore.message, errori: errore.errori };
  if (errore instanceof ErroreApi) return { messaggio: errore.message, errori: [] };
  return { messaggio: 'Errore imprevisto.', errori: [] };
}

/**
 * Scrittura dell'admin: dopo l'esito, ricarica i dati admin e quelli
 * pubblici, così anche le pagine del sito mostrano subito la modifica.
 * Se la sessione è scaduta torna alla pagina di accesso.
 */
export function useScrittura<V, R extends EsitoScritturaApi = EsitoScritturaApi>(esegui: (variabili: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: esegui,
    networkMode: 'online',
    onSettled: async (_r, errore) => {
      if (errore instanceof ErroreApi && errore.stato === 401) {
        await client.invalidateQueries({ queryKey: chiaviAdmin.sessione });
        return;
      }
      await Promise.all([
        client.invalidateQueries({ queryKey: ['admin'] }),
        client.invalidateQueries({ queryKey: chiaviPubbliche.dati }),
        client.invalidateQueries({ queryKey: chiaviPubbliche.regolamento }),
      ]);
    },
  });
}

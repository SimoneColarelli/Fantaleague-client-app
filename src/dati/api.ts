/** Errore di una chiamata alle API, con il messaggio da mostrare all'utente. */
export class ErroreApi extends Error {
  constructor(
    /** Stato HTTP; 0 se la richiesta non è arrivata al server. */
    readonly stato: number,
    messaggio: string,
  ) {
    super(messaggio);
    this.name = 'ErroreApi';
  }
}

/** GET di una risorsa JSON delle API. */
export async function leggiJson<T>(percorso: string, init?: RequestInit): Promise<T> {
  let risposta: Response;
  try {
    risposta = await fetch(percorso, { ...init, headers: { accept: 'application/json', ...init?.headers } });
  } catch {
    throw new ErroreApi(0, 'Connessione assente.');
  }
  if (!risposta.ok) {
    let messaggio = `Il server ha risposto con l'errore ${risposta.status}.`;
    try {
      const corpo: unknown = await risposta.json();
      if (corpo && typeof corpo === 'object' && 'errore' in corpo && typeof corpo.errore === 'string') {
        messaggio = corpo.errore;
      }
    } catch {
      // Corpo non JSON: resta il messaggio generico.
    }
    throw new ErroreApi(risposta.status, messaggio);
  }
  return (await risposta.json()) as T;
}

export function messaggioErrore(errore: unknown): string {
  if (errore instanceof ErroreApi) return errore.message;
  return 'Errore imprevisto.';
}

// Aiuti per i test delle API admin: app con dipendenze di prova, richieste
// con cookie e Origin, lettura dei dati e delle risposte.

import { expect } from 'vitest';
import type { DatiAdminApi } from '../../src/shared/admin';
import { configAdmin, cookieSessione, LimiteTentativi } from '../admin/sessione';
import { creaApp } from '../app';
import type { Db } from '../db';

export const PASSWORD = 'password-di-prova-lunga';
export const CONFIG = configAdmin(PASSWORD, 's'.repeat(40))!;
export const ORIGINE = 'http://localhost';
/** 15/12/2026 alle 11 in Italia. */
export const ADESSO = new Date('2026-12-15T10:00:00Z');

export type App = ReturnType<typeof creaApp>;

export function creaAppProva(db: Db | null, extra: { svuotaCache?: (tag: string[]) => Promise<void> } = {}) {
  return creaApp({
    db,
    admin: {
      config: CONFIG,
      adesso: () => ADESSO,
      attendi: async () => {},
      limite: new LimiteTentativi(),
      ...extra,
    },
  });
}

export interface OpzioniChiamata {
  corpo?: unknown;
  cookie?: string;
  origine?: string | null;
}

export function chiama(app: App, metodo: string, percorso: string, opzioni: OpzioniChiamata = {}) {
  const headers = new Headers();
  if (opzioni.corpo !== undefined) headers.set('Content-Type', 'application/json');
  if (opzioni.cookie) headers.set('Cookie', opzioni.cookie);
  const origine = opzioni.origine === undefined ? ORIGINE : opzioni.origine;
  if (origine) headers.set('Origin', origine);
  return app.fetch(
    new Request(`http://localhost${percorso}`, {
      method: metodo,
      headers,
      body: opzioni.corpo === undefined ? undefined : JSON.stringify(opzioni.corpo),
    }),
  );
}

/** Cookie valido adesso (la sessione la controlla l'orologio vero). */
export const sessione = () => cookieSessione(CONFIG).split(';')[0]!;

export async function dati(app: App): Promise<DatiAdminApi> {
  const risposta = await chiama(app, 'GET', '/api/admin/dati', {
    cookie: sessione(),
  });
  expect(risposta.status).toBe(200);
  return risposta.json();
}

export async function scrivi(app: App, metodo: string, percorso: string, corpo: Record<string, unknown>) {
  const { versione } = await dati(app);
  return chiama(app, metodo, percorso, {
    cookie: sessione(),
    corpo: { versione, ...corpo },
  });
}

export async function esito(risposta: Response, stato = 200) {
  const corpo = await risposta.json();
  expect(risposta.status, JSON.stringify(corpo)).toBe(stato);
  return corpo;
}

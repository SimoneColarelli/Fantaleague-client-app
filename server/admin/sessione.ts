// Accesso admin (docs/progettazione-v2.md §9): password unica, sessione in un
// cookie firmato HMAC di 8 ore, controllo dell'Origin sulle modifiche e un
// limite ai tentativi di login. Stesso schema dell'app v1.

import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const COOKIE_ADMIN = '__Host-fantaleague-admin';
export const DURATA_SESSIONE_S = 8 * 60 * 60;

export interface ConfigAdmin {
  password: string;
  segreto: string;
}

/** Configurazione valida solo con una password di almeno 16 caratteri e un segreto di almeno 32. */
export function configAdmin(password: string | undefined, segreto: string | undefined): ConfigAdmin | null {
  if (!password || password.length < 16 || !segreto || segreto.length < 32) return null;
  return { password, segreto };
}

function impronta(valore: string): Buffer {
  return createHash('sha256').update(valore).digest();
}

export function passwordCorretta(config: ConfigAdmin, tentativo: string): boolean {
  return timingSafeEqual(impronta(tentativo), impronta(config.password));
}

/** La firma dipende anche dalla password: cambiandola, le sessioni aperte scadono. */
function firma(config: ConfigAdmin, scadenza: number): string {
  return createHmac('sha256', config.segreto)
    .update(`${scadenza}:${impronta(config.password).toString('hex')}`)
    .digest('hex');
}

export function cookieSessione(config: ConfigAdmin, adessoMs = Date.now()): string {
  const scadenza = Math.floor(adessoMs / 1000) + DURATA_SESSIONE_S;
  return `${COOKIE_ADMIN}=${scadenza}.${firma(config, scadenza)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${DURATA_SESSIONE_S}`;
}

export function cookieUscita(): string {
  return `${COOKIE_ADMIN}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
}

export function sessioneValida(
  config: ConfigAdmin,
  intestazioneCookie: string | undefined,
  adessoMs = Date.now(),
): boolean {
  const token = (intestazioneCookie ?? '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(`${COOKIE_ADMIN}=`))
    ?.slice(COOKIE_ADMIN.length + 1);
  const parti = token ? /^(\d+)\.([a-f0-9]{64})$/.exec(token) : null;
  if (!parti) return false;
  const scadenza = Number(parti[1]);
  const adesso = Math.floor(adessoMs / 1000);
  if (scadenza <= adesso || scadenza > adesso + DURATA_SESSIONE_S) return false;
  return timingSafeEqual(Buffer.from(parti[2]!, 'hex'), Buffer.from(firma(config, scadenza), 'hex'));
}

/** Le modifiche arrivano solo da pagine dello stesso sito. */
export function stessaOrigine(richiesta: Request): boolean {
  return richiesta.headers.get('origin') === new URL(richiesta.url).origin;
}

/**
 * Limite ai tentativi di login sbagliati: 10 ogni 15 minuti per indirizzo.
 * Vale per l'istanza della function in esecuzione: frena i tentativi in
 * serie, che arrivano tutti alla stessa istanza ancora calda.
 */
export class LimiteTentativi {
  private readonly tentativi = new Map<string, { errori: number; dal: number }>();

  constructor(
    private readonly massimo = 10,
    private readonly finestraMs = 15 * 60 * 1000,
  ) {}

  bloccato(chiave: string, adessoMs = Date.now()): boolean {
    const voce = this.tentativi.get(chiave);
    if (!voce) return false;
    if (adessoMs - voce.dal > this.finestraMs) {
      this.tentativi.delete(chiave);
      return false;
    }
    return voce.errori >= this.massimo;
  }

  registraErrore(chiave: string, adessoMs = Date.now()): void {
    const voce = this.tentativi.get(chiave);
    if (!voce || adessoMs - voce.dal > this.finestraMs) this.tentativi.set(chiave, { errori: 1, dal: adessoMs });
    else voce.errori += 1;
  }

  azzera(chiave: string): void {
    this.tentativi.delete(chiave);
  }
}

/** Indirizzo del client: su Netlify arriva in un'intestazione dedicata. */
export function indirizzoClient(richiesta: Request): string {
  return (
    richiesta.headers.get('x-nf-client-connection-ip') ??
    richiesta.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'sconosciuto'
  );
}

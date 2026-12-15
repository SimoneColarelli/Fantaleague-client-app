import type { DataIso } from './tipi';

const FORMATO_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;

interface PartiData {
  anno: number;
  mese: number;
  giorno: number;
}

function giorniNelMese(anno: number, mese: number): number {
  return new Date(Date.UTC(anno, mese, 0)).getUTCDate();
}

function scomponi(data: DataIso): PartiData | null {
  const m = FORMATO_DATA.exec(data);
  if (!m) return null;
  const anno = Number(m[1]);
  const mese = Number(m[2]);
  const giorno = Number(m[3]);
  if (mese < 1 || mese > 12 || giorno < 1 || giorno > giorniNelMese(anno, mese)) return null;
  return { anno, mese, giorno };
}

function parti(data: DataIso): PartiData {
  const p = scomponi(data);
  if (!p) throw new Error(`Data non valida: ${data}`);
  return p;
}

function componi(anno: number, mese: number, giorno: number): DataIso {
  return `${String(anno).padStart(4, '0')}-${String(mese).padStart(2, '0')}-${String(giorno).padStart(2, '0')}`;
}

/** Vero se la stringa è una data reale nel formato `AAAA-MM-GG`. */
export function isDataValida(data: unknown): data is DataIso {
  return typeof data === 'string' && scomponi(data) !== null;
}

/** La stagione inizia il 1° luglio: 07/09/2026 e 15/01/2027 sono entrambe nella `2026-27`. */
export function stagioneDi(data: DataIso): string {
  const { anno, mese } = parti(data);
  const inizio = mese >= 7 ? anno : anno - 1;
  return `${inizio}-${String((inizio + 1) % 100).padStart(2, '0')}`;
}

/** Anno in cui finisce la stagione della data (il 30 giugno). */
export function annoFineStagione(data: DataIso): number {
  const { anno, mese } = parti(data);
  return mese >= 7 ? anno + 1 : anno;
}

/**
 * Scadenza di un contratto firmato in `dataAcquisto`: 30/06 dell'anno + 4 se
 * l'acquisto è tra luglio e dicembre, 30/06 dell'anno + 3 altrimenti.
 */
export function scadenzaContratto(dataAcquisto: DataIso): DataIso {
  return componi(annoFineStagione(dataAcquisto) + 3, 6, 30);
}

/** Acquisto nella sessione estiva (luglio–dicembre): decide il costo del prolungamento. */
export function isAcquistoEstivo(dataAcquisto: DataIso): boolean {
  return parti(dataAcquisto).mese >= 7;
}

/** Sposta la data di `anni` anni; il 29 febbraio diventa 28 negli anni non bisestili. */
export function aggiungiAnni(data: DataIso, anni: number): DataIso {
  const { anno, mese, giorno } = parti(data);
  const nuovoAnno = anno + anni;
  return componi(nuovoAnno, mese, Math.min(giorno, giorniNelMese(nuovoAnno, mese)));
}

export function aggiungiGiorni(data: DataIso, giorni: number): DataIso {
  const { anno, mese, giorno } = parti(data);
  const d = new Date(Date.UTC(anno, mese - 1, giorno + giorni));
  return componi(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

/** La data di calendario di un istante, nel fuso della lega. */
export function dataNelFuso(istante: Date, fuso = 'Europe/Rome'): DataIso {
  // en-CA formatta come AAAA-MM-GG.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(istante);
}

/** Formato italiano per i messaggi: 2026-09-07 → 07/09/2026. */
export function formattaData(data: DataIso): string {
  const { anno, mese, giorno } = parti(data);
  return `${String(giorno).padStart(2, '0')}/${String(mese).padStart(2, '0')}/${anno}`;
}

/** Errori sulla data di un'operazione: deve esistere e non essere futura. */
export function verificaDataOperazione(data: unknown, oggi: DataIso): string[] {
  if (!isDataValida(data)) return ['La data dell\'operazione non è valida.'];
  if (data > oggi) return ['La data dell\'operazione non può essere futura.'];
  return [];
}

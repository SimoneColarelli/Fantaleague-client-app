import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readSheet } from 'read-excel-file/node';

/** I file reali della stagione 2026-27, in `dati fanta/`. */
export function percorsoDati(nome: string): string {
  return fileURLToPath(new URL(`../../../dati fanta/${nome}`, import.meta.url));
}

export function leggiTesto(nome: string): string {
  return readFileSync(percorsoDati(nome), 'utf8');
}

export async function leggiFoglio(nome: string, foglio: string): Promise<unknown[][]> {
  return (await readSheet(percorsoDati(nome), foglio)) as unknown[][];
}

/** Le fantasquadre con gli id del data.json attuale e i nomi usati nei file di Leghe. */
export const SQUADRE_REALI = [
  { id: 1, nome: 'Zarro Team', nomeLeghe: null },
  { id: 2, nome: 'Bayern Muten', nomeLeghe: null },
  { id: 3, nome: 'DeLorean FC', nomeLeghe: 'Delorian FC' },
  { id: 4, nome: 'young girls', nomeLeghe: null },
  { id: 5, nome: 'JOGA BENITO', nomeLeghe: null },
  { id: 6, nome: 'Real Marcuccio', nomeLeghe: null },
  { id: 7, nome: 'Sleal Madrid', nomeLeghe: null },
  { id: 8, nome: 'U.S. Cremonegre', nomeLeghe: 'curatta' },
] as const;

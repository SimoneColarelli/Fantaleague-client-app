import type { Fascia } from './tipi';

/** Tabella fasce iniziale, dal regolamento. */
export const FASCE_PREDEFINITE: readonly Fascia[] = [
  { numero: 1, valoreMin: 1, valoreMax: 49, dqPiu: 21.5, dqMeno: -3 },
  { numero: 2, valoreMin: 50, valoreMax: 99, dqPiu: 18, dqMeno: -8 },
  { numero: 3, valoreMin: 100, valoreMax: 199, dqPiu: 12, dqMeno: -12 },
  { numero: 4, valoreMin: 200, valoreMax: 399, dqPiu: 8, dqMeno: -18 },
  { numero: 5, valoreMin: 400, valoreMax: 599, dqPiu: 3, dqMeno: -21.5 },
  { numero: 6, valoreMin: 600, valoreMax: null, dqPiu: 1, dqMeno: -30 },
];

/** La fascia il cui intervallo contiene il valore, se esiste. */
export function fasciaDi(valore: number, fasce: readonly Fascia[]): Fascia | undefined {
  return fasce.find(
    (f) => valore >= f.valoreMin && (f.valoreMax === null || valore <= f.valoreMax),
  );
}

/** Numero della fascia da assegnare a un acquisto. */
export function numeroFascia(prezzo: number, fasce: readonly Fascia[]): number {
  const f = fasciaDi(prezzo, fasce);
  if (!f) throw new Error(`Nessuna fascia per il valore ${prezzo}`);
  return f.numero;
}

function haAlPiuDueDecimali(x: number): boolean {
  return Math.abs(Math.round(x * 100) - x * 100) < 1e-6;
}

/**
 * Controlla una tabella fasce: numeri 1…n in ordine, intervalli interi che
 * partono da 1, contigui, senza buchi né sovrapposizioni; solo l'ultima
 * fascia è senza limite. dq+ ≥ 0 e dq− ≤ 0, con al più due decimali.
 */
export function validaFasce(fasce: readonly Fascia[]): string[] {
  const errori: string[] = [];
  if (fasce.length === 0) return ['Serve almeno una fascia.'];

  fasce.forEach((f, i) => {
    const nome = `Fascia ${i + 1}`;
    const ultima = i === fasce.length - 1;
    if (f.numero !== i + 1) errori.push(`${nome}: il numero deve essere ${i + 1}.`);
    if (!Number.isInteger(f.valoreMin)) errori.push(`${nome}: il valore minimo deve essere intero.`);
    if (f.valoreMax !== null && !Number.isInteger(f.valoreMax)) {
      errori.push(`${nome}: il valore massimo deve essere intero.`);
    }
    if (i === 0 && f.valoreMin !== 1) errori.push(`${nome}: deve partire da 1.`);
    if (i > 0) {
      const precedente = fasce[i - 1]!;
      if (precedente.valoreMax !== null && f.valoreMin !== precedente.valoreMax + 1) {
        errori.push(`${nome}: deve partire da ${precedente.valoreMax + 1}, subito dopo la fascia precedente.`);
      }
    }
    if (ultima && f.valoreMax !== null) errori.push(`${nome}: l'ultima fascia deve essere senza limite.`);
    if (!ultima && f.valoreMax === null) errori.push(`${nome}: solo l'ultima fascia può essere senza limite.`);
    if (f.valoreMax !== null && f.valoreMax < f.valoreMin) {
      errori.push(`${nome}: il valore massimo è minore del minimo.`);
    }
    if (!Number.isFinite(f.dqPiu) || f.dqPiu < 0 || !haAlPiuDueDecimali(f.dqPiu)) {
      errori.push(`${nome}: dq+ deve essere un numero ≥ 0 con al più due decimali.`);
    }
    if (!Number.isFinite(f.dqMeno) || f.dqMeno > 0 || !haAlPiuDueDecimali(f.dqMeno)) {
      errori.push(`${nome}: dq− deve essere un numero ≤ 0 con al più due decimali.`);
    }
  });

  return errori;
}

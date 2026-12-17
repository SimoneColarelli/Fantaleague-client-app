import type { ContrattoOperazione, Squadra } from '../tipi';

export const OGGI = '2026-12-14';

let prossimoId = 1000;

/** Contratto di prova: acquistato all'asta del 07/09/2026, valori modificabili. */
export function contratto(parziale: Partial<ContrattoOperazione> & { nome: string; fantasquadraId: number }): ContrattoOperazione {
  const id = prossimoId++;
  const prezzo = parziale.prezzo ?? 10;
  return {
    contrattoId: id,
    giocatoreId: id,
    prezzo,
    valoreSvincolo: prezzo,
    quotazione: 10,
    dataAcquisto: '2026-09-07',
    scadenza: '2030-06-30',
    convocato: false,
    prestito: null,
    ...parziale,
  };
}

export function squadra(id: number, nome: string, fm = 100): Squadra {
  return { id, nome, fm };
}

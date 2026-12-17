import { isInteroPositivo } from './numeri';
import type { ContrattoOperazione, MovimentoFm, Squadra } from './tipi';

/** FM che una squadra paga all'altra in un'operazione tra due squadre. */
export interface Pagamento {
  importo: number;
  /** Id della squadra che paga. */
  pagatoDa: number;
}

export function verificaDueSquadre(a: Squadra, b: Squadra): string[] {
  return a.id === b.id ? ['Le due squadre devono essere diverse.'] : [];
}

export function verificaDuplicati(contratti: readonly ContrattoOperazione[]): string[] {
  const visti = new Set<number>();
  const errori: string[] = [];
  for (const c of contratti) {
    if (visti.has(c.giocatoreId)) errori.push(`${c.nome} è selezionato più di una volta.`);
    visti.add(c.giocatoreId);
  }
  return errori;
}

/**
 * Controlla un pagamento facoltativo tra le squadre a e b: importo intero
 * positivo, pagato da una delle due, senza portarne gli FM sotto zero.
 * `voce` è il nome nei messaggi, per esempio "conguaglio".
 */
export function verificaPagamento(
  pagamento: Pagamento | null,
  a: Squadra,
  b: Squadra,
  voce: string,
): string[] {
  if (!pagamento) return [];
  const errori: string[] = [];
  const importoValido = isInteroPositivo(pagamento.importo);
  if (!importoValido) errori.push(`Il ${voce} deve essere un numero intero di FM maggiore di zero.`);

  const pagante = pagamento.pagatoDa === a.id ? a : pagamento.pagatoDa === b.id ? b : null;
  if (!pagante) {
    errori.push(`Il ${voce} deve pagarlo una delle due squadre.`);
  } else if (importoValido && pagante.fm - pagamento.importo < 0) {
    errori.push(
      `FM insufficienti per ${pagante.nome}: ha ${pagante.fm} FM e il ${voce} è di ${pagamento.importo}.`,
    );
  }
  return errori;
}

export function movimentiPagamento(
  pagamento: Pagamento | null,
  a: Squadra,
  b: Squadra,
  causale: string,
): MovimentoFm[] {
  if (!pagamento) return [];
  const ricevente = pagamento.pagatoDa === a.id ? b : a;
  return [
    { fantasquadraId: pagamento.pagatoDa, importo: -pagamento.importo, causale },
    { fantasquadraId: ricevente.id, importo: pagamento.importo, causale },
  ];
}

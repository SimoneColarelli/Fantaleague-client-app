import { aggiungiAnni, isAcquistoEstivo } from './date';
import { percentualeArrotondata } from './numeri';
import { fallito, riuscito, type DataIso, type Esito, type MovimentoFm, type Squadra } from './tipi';

export interface ContrattoProlungabile {
  contrattoId: number;
  nome: string;
  fantasquadraId: number;
  prezzo: number;
  dataAcquisto: DataIso;
  scadenza: DataIso;
  prolungato: boolean;
  prolungabile: boolean;
}

export interface CostoProlungamento {
  percentuale: number;
  costo: number;
}

/** 35% del prezzo per gli acquisti tra luglio e dicembre, 30% per gli altri; arrotondato. */
export function costoProlungamento(prezzo: number, dataAcquisto: DataIso): CostoProlungamento {
  const percentuale = isAcquistoEstivo(dataAcquisto) ? 35 : 30;
  return { percentuale, costo: percentualeArrotondata(prezzo, percentuale) };
}

export interface RisultatoProlungamento extends CostoProlungamento {
  nuovaScadenza: DataIso;
  movimentiFm: MovimentoFm[];
}

/**
 * Prolungamento (§5.6): una sola volta per contratto, finché è prolungabile;
 * sposta la scadenza di un anno. Gli FM spesi non entrano nel valore.
 */
export function calcolaProlungamento(
  squadra: Squadra,
  contratto: ContrattoProlungabile,
): Esito<RisultatoProlungamento> {
  const { costo, percentuale } = costoProlungamento(contratto.prezzo, contratto.dataAcquisto);
  const errori: string[] = [];

  if (contratto.fantasquadraId !== squadra.id) errori.push(`${contratto.nome} non è di ${squadra.nome}.`);
  if (contratto.prolungato) {
    errori.push(`Il contratto di ${contratto.nome} è già stato prolungato: si può fare una sola volta.`);
  } else if (!contratto.prolungabile) {
    errori.push(`I prolungamenti per il contratto di ${contratto.nome} sono chiusi.`);
  }
  if (squadra.fm < costo) {
    errori.push(`FM insufficienti per ${squadra.nome}: ha ${squadra.fm} FM e il prolungamento costa ${costo}.`);
  }
  if (errori.length > 0) return fallito(errori);

  return riuscito({
    percentuale,
    costo,
    nuovaScadenza: aggiungiAnni(contratto.scadenza, 1),
    movimentiFm: [
      { fantasquadraId: squadra.id, importo: -costo, causale: `Prolungamento di ${contratto.nome}` },
    ],
  });
}

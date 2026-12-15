import { verificaDataOperazione } from './date';
import { fallito, riuscito, type DataIso, type Esito, type MovimentoFm, type Squadra } from './tipi';

export interface InputMovimentoFm {
  squadra: Squadra;
  importo: number;
  etichetta: string;
  data: DataIso;
  oggi: DataIso;
}

export interface RisultatoMovimentoFm {
  movimentiFm: MovimentoFm[];
  fmDopo: number;
}

/**
 * Movimento FM manuale (§5.12): importo intero diverso da zero, etichetta
 * obbligatoria. È l'unica operazione che può portare gli FM sotto zero
 * (per le multe): in quel caso c'è un avviso, non un blocco.
 */
export function calcolaMovimentoFm(input: InputMovimentoFm): Esito<RisultatoMovimentoFm> {
  const etichetta = input.etichetta.trim();
  const errori = verificaDataOperazione(input.data, input.oggi);
  if (!Number.isInteger(input.importo) || input.importo === 0) {
    errori.push("L'importo deve essere un numero intero diverso da zero.");
  }
  if (etichetta === '') errori.push("L'etichetta è obbligatoria.");
  if (errori.length > 0) return fallito(errori);

  const fmDopo = input.squadra.fm + input.importo;
  const avvisi =
    fmDopo < 0 ? [`Gli FM di ${input.squadra.nome} diventano negativi: ${fmDopo}.`] : [];
  return riuscito(
    {
      movimentiFm: [{ fantasquadraId: input.squadra.id, importo: input.importo, causale: etichetta }],
      fmDopo,
    },
    avvisi,
  );
}

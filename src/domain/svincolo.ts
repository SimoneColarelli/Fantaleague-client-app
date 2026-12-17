import { verificaDuplicati } from './controlli';
import { verificaDataOperazione } from './date';
import { isPrestitoAttivo } from './rosa';
import {
  fallito,
  riuscito,
  type ContrattoOperazione,
  type DataIso,
  type Esito,
  type MovimentoFm,
  type Squadra,
} from './tipi';

export interface InputSvincolo {
  squadra: Squadra;
  contratti: readonly ContrattoOperazione[];
  data: DataIso;
  oggi: DataIso;
}

export interface GiocatoreSvincolato {
  contrattoId: number;
  giocatoreId: number;
  nome: string;
  valoreSvincolo: number;
}

export interface RisultatoSvincolo {
  svincolati: GiocatoreSvincolato[];
  movimentiFm: MovimentoFm[];
}

/**
 * Svincolo (§5.8): la squadra incassa il valore di svincolo e il contratto
 * si chiude. Bloccato per i giocatori in prestito.
 */
export function calcolaSvincolo(input: InputSvincolo): Esito<RisultatoSvincolo> {
  const { squadra, contratti, oggi } = input;
  const errori = verificaDataOperazione(input.data, oggi);
  if (contratti.length === 0) errori.push('Seleziona almeno un giocatore.');
  errori.push(...verificaDuplicati(contratti));

  for (const c of contratti) {
    if (c.fantasquadraId !== squadra.id) errori.push(`${c.nome} non è di ${squadra.nome}.`);
    else if (isPrestitoAttivo(c.prestito, oggi)) {
      errori.push(`${c.nome} è in prestito: non può essere svincolato.`);
    }
  }
  if (errori.length > 0) return fallito(errori);

  return riuscito({
    svincolati: contratti.map((c) => ({
      contrattoId: c.contrattoId,
      giocatoreId: c.giocatoreId,
      nome: c.nome,
      valoreSvincolo: c.valoreSvincolo,
    })),
    movimentiFm: contratti.map((c) => ({
      fantasquadraId: squadra.id,
      importo: c.valoreSvincolo,
      causale: `Svincolo di ${c.nome}`,
    })),
  });
}

import { movimentiPagamento, verificaDueSquadre, verificaDuplicati, verificaPagamento, type Pagamento } from './controlli';
import { formattaData, isDataValida, verificaDataOperazione } from './date';
import { isPrestitoAttivo } from './rosa';
import {
  fallito,
  riuscito,
  type ContrattoOperazione,
  type DataIso,
  type Esito,
  type MovimentoFm,
  type PrestitoAperto,
  type Squadra,
} from './tipi';

export interface GiocatorePrestato {
  contratto: ContrattoOperazione;
  dataFine: DataIso;
}

export interface InputScambioPrestiti {
  squadraA: Squadra;
  squadraB: Squadra;
  /** Giocatori che A presta a B. */
  prestatiDaA: readonly GiocatorePrestato[];
  /** Giocatori che B presta ad A. */
  prestatiDaB: readonly GiocatorePrestato[];
  pagamento: Pagamento | null;
  data: DataIso;
  oggi: DataIso;
}

export interface NuovoPrestito {
  contrattoId: number;
  giocatoreId: number;
  nome: string;
  /** Squadra proprietaria, che presta il giocatore. */
  daFantasquadraId: number;
  /** Squadra che riceve il giocatore. */
  aFantasquadraId: number;
  dataInizio: DataIso;
  dataFine: DataIso;
}

export interface RisultatoScambioPrestiti {
  prestiti: NuovoPrestito[];
  movimentiFm: MovimentoFm[];
}

/**
 * Scambio di prestiti (§5.7): anche a senso unico. Proprietà e valori non
 * cambiano; il giocatore diventa non convocato.
 */
export function calcolaScambioPrestiti(input: InputScambioPrestiti): Esito<RisultatoScambioPrestiti> {
  const { squadraA: a, squadraB: b, oggi, data } = input;
  const lati = [
    { prestatore: a, ricevente: b, giocatori: input.prestatiDaA },
    { prestatore: b, ricevente: a, giocatori: input.prestatiDaB },
  ];
  const tutti = [...input.prestatiDaA, ...input.prestatiDaB];

  const errori = [...verificaDataOperazione(data, oggi), ...verificaDueSquadre(a, b)];
  if (tutti.length === 0) errori.push('Seleziona almeno un giocatore.');
  errori.push(...verificaDuplicati(tutti.map((g) => g.contratto)));

  for (const { prestatore, giocatori } of lati) {
    for (const { contratto: c, dataFine } of giocatori) {
      if (c.fantasquadraId !== prestatore.id) {
        errori.push(`${c.nome} non è di ${prestatore.nome}.`);
      } else if (isPrestitoAttivo(c.prestito, oggi)) {
        errori.push(`${c.nome} è già in prestito.`);
      }
      if (!isDataValida(dataFine)) {
        errori.push(`La data di fine del prestito di ${c.nome} non è valida.`);
      } else {
        if (isDataValida(data) && dataFine <= data) {
          errori.push(`Il prestito di ${c.nome} deve finire dopo la data dell'operazione.`);
        }
        if (dataFine > c.scadenza) {
          errori.push(
            `Il prestito di ${c.nome} non può finire dopo la scadenza del contratto (${formattaData(c.scadenza)}).`,
          );
        }
      }
    }
  }

  errori.push(...verificaPagamento(input.pagamento, a, b, 'pagamento'));
  if (errori.length > 0) return fallito(errori);

  const prestiti = lati.flatMap(({ prestatore, ricevente, giocatori }) =>
    giocatori.map(({ contratto: c, dataFine }) => ({
      contrattoId: c.contrattoId,
      giocatoreId: c.giocatoreId,
      nome: c.nome,
      daFantasquadraId: prestatore.id,
      aFantasquadraId: ricevente.id,
      dataInizio: data,
      dataFine,
    })),
  );

  return riuscito({
    prestiti,
    movimentiFm: movimentiPagamento(input.pagamento, a, b, 'Pagamento per i prestiti'),
  });
}

/** Prestiti aperti con la data di fine passata: vanno chiusi con motivo "scadenza". */
export function prestitiScaduti<T extends { dataFine: DataIso }>(prestiti: readonly T[], oggi: DataIso): T[] {
  return prestiti.filter((p) => p.dataFine < oggi);
}

export interface InputFinePrestito {
  nome: string;
  prestito: PrestitoAperto;
  /** Giorno in cui il giocatore torna alla squadra proprietaria. */
  data: DataIso;
  oggi: DataIso;
}

/**
 * Fine anticipata di un prestito (§5.7): l'admin la registra in qualsiasi
 * momento mentre il prestito è in corso. Il giocatore torna alla squadra
 * proprietaria come non convocato.
 */
export function verificaFinePrestito({ nome, prestito, data, oggi }: InputFinePrestito): string[] {
  const errori = verificaDataOperazione(data, oggi);
  if (prestito.dataFine < oggi) {
    errori.push(`Il prestito di ${nome} è già finito il ${formattaData(prestito.dataFine)}.`);
  } else if (isDataValida(data)) {
    if (data < prestito.dataInizio) {
      errori.push(`Il prestito di ${nome} è iniziato il ${formattaData(prestito.dataInizio)}: non può finire prima.`);
    }
    if (data > prestito.dataFine) {
      errori.push(`Il prestito di ${nome} finisce già il ${formattaData(prestito.dataFine)}.`);
    }
  }
  return errori;
}

import { movimentiPagamento, verificaDueSquadre, verificaDuplicati, verificaPagamento, type Pagamento } from './controlli';
import { scadenzaContratto, verificaDataOperazione } from './date';
import { numeroFascia } from './fasce';
import { dividiArrotondando, isInteroPositivo, somma } from './numeri';
import { isPrestitoAttivo } from './rosa';
import {
  fallito,
  riuscito,
  type ContrattoOperazione,
  type DataIso,
  type Esito,
  type Fascia,
  type MovimentoFm,
  type Squadra,
} from './tipi';

export interface GiocatoreCeduto {
  contratto: ContrattoOperazione;
  /** Quotazione usata per ripartire il totale: di default quella del contratto. */
  quotazione: number;
}

export interface InputScambioDefinitivo {
  squadraA: Squadra;
  squadraB: Squadra;
  /** Giocatori che A cede a B. */
  cedutiDaA: readonly GiocatoreCeduto[];
  /** Giocatori che B cede ad A. */
  cedutiDaB: readonly GiocatoreCeduto[];
  conguaglio: Pagamento | null;
  data: DataIso;
  oggi: DataIso;
  fasce: readonly Fascia[];
}

export interface AcquistoScambio {
  giocatoreId: number;
  nome: string;
  contrattoCedutoId: number;
  daFantasquadraId: number;
  aFantasquadraId: number;
  quotazione: number;
  prezzo: number;
  fascia: number;
  dataAcquisto: DataIso;
  scadenza: DataIso;
  convocato: boolean;
  /** Il giocatore era in prestito alla squadra che lo acquista: il prestito si chiude con motivo "riscatto". */
  riscatto: boolean;
}

export interface TotaleSquadra {
  fantasquadraId: number;
  /** T: valori di svincolo dei giocatori che la squadra cede + conguaglio che paga. */
  totale: number;
}

export interface RisultatoScambioDefinitivo {
  totali: TotaleSquadra[];
  acquisti: AcquistoScambio[];
  movimentiFm: MovimentoFm[];
}

/**
 * Ripartisce il totale T tra i giocatori ricevuti in proporzione alle
 * quotazioni: arrotonda(T × q_i / Σq), con ,5 per eccesso e minimo 1.
 */
export function ripartisciTotale(totale: number, quotazioni: readonly number[]): number[] {
  const sommaQuotazioni = somma(quotazioni);
  return quotazioni.map((q) => Math.max(1, dividiArrotondando(totale * q, sommaQuotazioni)));
}

/** Scambio definitivo tra due squadre (§5.5). Usato anche dal simulatore. */
export function calcolaScambioDefinitivo(
  input: InputScambioDefinitivo,
): Esito<RisultatoScambioDefinitivo> {
  const { squadraA: a, squadraB: b, conguaglio, oggi } = input;
  const lati = [
    { squadra: a, altra: b, ceduti: input.cedutiDaA, ricevuti: input.cedutiDaB },
    { squadra: b, altra: a, ceduti: input.cedutiDaB, ricevuti: input.cedutiDaA },
  ];
  const tutti = [...input.cedutiDaA, ...input.cedutiDaB];

  const errori = [...verificaDataOperazione(input.data, oggi), ...verificaDueSquadre(a, b)];
  if (tutti.length === 0) errori.push('Seleziona almeno un giocatore.');
  errori.push(...verificaDuplicati(tutti.map((g) => g.contratto)));

  const riscatti = new Set<number>();
  for (const { squadra: cedente, altra: acquirente, ceduti } of lati) {
    for (const { contratto: c, quotazione } of ceduti) {
      if (c.fantasquadraId !== cedente.id) {
        errori.push(`${c.nome} non è di ${cedente.nome}.`);
      } else if (isPrestitoAttivo(c.prestito, oggi)) {
        if (c.prestito.fantasquadraId === acquirente.id) {
          riscatti.add(c.contrattoId);
        } else {
          errori.push(
            `${c.nome} è in prestito: può essere ceduto solo alla squadra che lo ha in prestito, con il riscatto.`,
          );
        }
      }
      if (!isInteroPositivo(quotazione)) {
        errori.push(`La quotazione di ${c.nome} deve essere un numero intero maggiore di zero.`);
      }
    }
  }

  errori.push(...verificaPagamento(conguaglio, a, b, 'conguaglio'));

  // Se cede giocatori una sola squadra, l'altra paga più di quanto valgono.
  for (const { squadra: cedente, altra: acquirente, ceduti, ricevuti } of lati) {
    if (ceduti.length === 0 || ricevuti.length > 0) continue;
    const valoreCeduto = somma(ceduti.map((g) => g.contratto.valoreSvincolo));
    const pagato = conguaglio?.pagatoDa === acquirente.id ? conguaglio.importo : 0;
    if (!(pagato > valoreCeduto)) {
      errori.push(
        `Cede giocatori solo ${cedente.nome}: ${acquirente.nome} deve pagare un conguaglio maggiore di ${valoreCeduto} FM, la somma dei valori di svincolo dei giocatori che riceve.`,
      );
    }
  }

  if (errori.length > 0) return fallito(errori);

  const scadenza = scadenzaContratto(input.data);
  const totali: TotaleSquadra[] = [];
  const acquisti: AcquistoScambio[] = [];

  for (const { squadra, ceduti, ricevuti } of lati) {
    if (ricevuti.length === 0) continue;
    const pagato = conguaglio?.pagatoDa === squadra.id ? conguaglio.importo : 0;
    const totale = somma(ceduti.map((g) => g.contratto.valoreSvincolo)) + pagato;
    totali.push({ fantasquadraId: squadra.id, totale });

    const prezzi = ripartisciTotale(totale, ricevuti.map((g) => g.quotazione));
    ricevuti.forEach(({ contratto: c, quotazione }, i) => {
      const prezzo = prezzi[i]!;
      const riscatto = riscatti.has(c.contrattoId);
      acquisti.push({
        giocatoreId: c.giocatoreId,
        nome: c.nome,
        contrattoCedutoId: c.contrattoId,
        daFantasquadraId: c.fantasquadraId,
        aFantasquadraId: squadra.id,
        quotazione,
        prezzo,
        fascia: numeroFascia(prezzo, input.fasce),
        dataAcquisto: input.data,
        scadenza,
        // Nel riscatto il giocatore resta nella stessa lista: lo stato non cambia.
        convocato: riscatto ? c.convocato : false,
        riscatto,
      });
    });
  }

  return riuscito({
    totali,
    acquisti,
    movimentiFm: movimentiPagamento(conguaglio, a, b, 'Conguaglio dello scambio'),
  });
}

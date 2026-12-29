import type { GiocatoreListone } from './listone';
import { fallito, riuscito, type Esito, type Fascia, type Ruolo } from './tipi';
import { ricalcolaValore } from './valore';

/**
 * - `totale`: Serie A, quotazioni, dq e valori;
 * - `quotazioni`: Serie A e quotazioni;
 * - `serie_a`: solo Serie A.
 *
 * Tutte aggiornano anche nome, ruolo, ruoli Mantra e squadra di Serie A
 * dell'anagrafica, e segnalano i cambi di ruolo dei giocatori con contratto.
 */
export type TipoAggiornamento = 'totale' | 'quotazioni' | 'serie_a';

export interface Anagrafica {
  nome: string;
  ruolo: Ruolo;
  ruoli: string[];
  squadraSerieA: string;
  inSerieA: boolean;
}

export interface GiocatoreNoto extends Anagrafica {
  giocatoreId: number;
  idFantacalcio: number;
}

export interface ContrattoAggiornabile {
  contrattoId: number;
  giocatoreId: number;
  idFantacalcio: number;
  nome: string;
  prezzo: number;
  dq: number;
  quotazione: number;
  valoreSvincolo: number;
  /** Prestito attivo: si aggiorna la quotazione ma dq e valore restano fermi. */
  inPrestito: boolean;
}

export interface ValoriContratto {
  quotazione: number;
  dq: number;
  valoreSvincolo: number;
}

export interface VariazioneGiocatore {
  giocatoreId: number;
  idFantacalcio: number;
  prima: Anagrafica;
  dopo: Anagrafica;
}

export interface VariazioneContratto {
  contrattoId: number;
  giocatoreId: number;
  nome: string;
  prima: ValoriContratto;
  dopo: ValoriContratto;
}

export interface RisultatoAggiornamento {
  giocatori: VariazioneGiocatore[];
  contratti: VariazioneContratto[];
  /** Id dei giocatori della lega assenti dal listone: escono dalla Serie A, o ne erano già fuori. */
  nonTrovati: number[];
}

export interface InputAggiornamento {
  tipo: TipoAggiornamento;
  /** Foglio "Tutti" del listone: è in Serie A solo chi compare qui. */
  listone: readonly GiocatoreListone[];
  giocatori: readonly GiocatoreNoto[];
  contratti: readonly ContrattoAggiornabile[];
  fasce: readonly Fascia[];
}

function stessaAnagrafica(a: Anagrafica, b: Anagrafica): boolean {
  return (
    a.nome === b.nome &&
    a.ruolo === b.ruolo &&
    a.ruoli.join(';') === b.ruoli.join(';') &&
    a.squadraSerieA === b.squadraSerieA &&
    a.inSerieA === b.inSerieA
  );
}

/** Quota oltre la quale l'anteprima avvisa che troppi giocatori escono dalla Serie A. */
const SOGLIA_USCITE = 0.1;

const giocatoriDi = (n: number) => (n === 1 ? '1 giocatore' : `${n} giocatori`);

/**
 * Cambi di ruolo dei giocatori con contratto, da controllare nell'anteprima:
 * il ruolo classico (P/D/C/A) conta per i portieri minimi, i ruoli Mantra
 * si vedono nelle rose. Elenchi separati, perché le sigle si somigliano.
 */
export function avvisiRuoli(variazioni: readonly VariazioneGiocatore[]): string[] {
  const perNome = [...variazioni].sort((a, b) => a.dopo.nome.localeCompare(b.dopo.nome, 'it'));
  const classici = perNome.filter((v) => v.prima.ruolo !== v.dopo.ruolo);
  const mantra = perNome.filter((v) => v.prima.ruoli.join(';') !== v.dopo.ruoli.join(';'));
  const avvisi: string[] = [];
  if (classici.length > 0) {
    const elenco = classici.map((v) => `${v.dopo.nome} ${v.prima.ruolo} → ${v.dopo.ruolo}`).join(', ');
    avvisi.push(`Cambia il ruolo di ${giocatoriDi(classici.length)}: ${elenco}.`);
  }
  if (mantra.length > 0) {
    const elenco = mantra
      .map((v) => `${v.dopo.nome} ${v.prima.ruoli.join('/') || '–'} → ${v.dopo.ruoli.join('/') || '–'}`)
      .join(', ');
    avvisi.push(`Cambiano i ruoli Mantra di ${giocatoriDi(mantra.length)}: ${elenco}.`);
  }
  return avvisi;
}

/**
 * Aggiornamento dal file 1 (§5.4). Per ogni contratto aperto:
 * - assente da "Tutti": fuori Serie A, il resto invariato;
 * - presente e in prestito: in Serie A, quotazione aggiornata;
 * - presente e non in prestito: in Serie A, quotazione aggiornata,
 *   dq += nuova − precedente e valore ricalcolato (solo `totale`).
 */
export function calcolaAggiornamento(input: InputAggiornamento): Esito<RisultatoAggiornamento> {
  if (input.listone.length === 0) return fallito(['Il listone non contiene giocatori.']);
  const listonePerId = new Map(input.listone.map((g) => [g.idFantacalcio, g]));

  const giocatori: VariazioneGiocatore[] = [];
  const nonTrovati: number[] = [];
  for (const g of input.giocatori) {
    const r = listonePerId.get(g.idFantacalcio);
    if (!r) nonTrovati.push(g.giocatoreId);
    const prima: Anagrafica = {
      nome: g.nome,
      ruolo: g.ruolo,
      ruoli: g.ruoli,
      squadraSerieA: g.squadraSerieA,
      inSerieA: g.inSerieA,
    };
    const dopo: Anagrafica = r
      ? { nome: r.nome, ruolo: r.ruolo, ruoli: r.ruoli, squadraSerieA: r.squadraSerieA, inSerieA: true }
      : { ...prima, inSerieA: false };
    if (!stessaAnagrafica(prima, dopo)) {
      giocatori.push({ giocatoreId: g.giocatoreId, idFantacalcio: g.idFantacalcio, prima, dopo });
    }
  }

  const contratti: VariazioneContratto[] = [];
  if (input.tipo !== 'serie_a') {
    for (const c of input.contratti) {
      const r = listonePerId.get(c.idFantacalcio);
      if (!r) continue;
      const prima: ValoriContratto = { quotazione: c.quotazione, dq: c.dq, valoreSvincolo: c.valoreSvincolo };
      const dopo: ValoriContratto =
        input.tipo === 'totale' && !c.inPrestito
          ? { quotazione: r.quotazione, ...ricalcolaValore(c, r.quotazione, input.fasce) }
          : { ...prima, quotazione: r.quotazione };
      if (prima.quotazione !== dopo.quotazione || prima.dq !== dopo.dq || prima.valoreSvincolo !== dopo.valoreSvincolo) {
        contratti.push({ contrattoId: c.contrattoId, giocatoreId: c.giocatoreId, nome: c.nome, prima, dopo });
      }
    }
  }

  const avvisi: string[] = [];
  const idConContratto = new Set(input.contratti.map((c) => c.idFantacalcio));
  const conContratto = giocatori.filter((v) => idConContratto.has(v.idFantacalcio));
  const uscite = conContratto.filter((v) => v.prima.inSerieA && !v.dopo.inSerieA).length;
  if (input.contratti.length > 0 && uscite / input.contratti.length > SOGLIA_USCITE) {
    avvisi.push(
      `${uscite} giocatori con contratto risultano fuori dalla Serie A: controlla di aver caricato il listone giusto (foglio «Tutti»).`,
    );
  }
  avvisi.push(...avvisiRuoli(conContratto));

  return riuscito({ giocatori, contratti, nonTrovati }, avvisi);
}

import { statisticheLega, type Valori } from '../domain/lega';
import {
  avvisiRosa,
  isConvocato,
  isPrestitoAttivo,
  riepilogoRosa,
  squadraDellaLista,
  type ContrattoRosa,
  type RiepilogoRosa,
} from '../domain/rosa';
import type { DataIso, Fascia, Parametri, Ruolo } from '../domain/tipi';
import type { CambioConvocatoApi, ContrattoApi, DatiApi, FantasquadraApi } from './api';

/**
 * Vista della lega calcolata dal client a partire da `/api/dati` e dalla data
 * di oggi (docs/progettazione-v2.md §3.5): prestiti attivi, rosa, convocati,
 * avvisi e medie dipendono dalla data, le API no.
 */

export function contrattoRosa(c: ContrattoApi): ContrattoRosa {
  return {
    giocatoreId: c.giocatore.id,
    fantasquadraId: c.fantasquadraId,
    ruolo: c.giocatore.ruolo,
    inSerieA: c.giocatore.inSerieA,
    convocato: c.convocato,
    valoreSvincolo: c.valoreSvincolo,
    prestito: c.prestito,
  };
}

export type StatoGiocatore = 'convocato' | 'non_convocato' | 'fuori_serie_a';

export interface VistaGiocatore {
  contratto: ContrattoApi;
  /** Squadra nella cui lista sta oggi: quella del prestito attivo, altrimenti la proprietaria. */
  listaId: number;
  /** In prestito oggi a un'altra squadra. */
  inPrestito: boolean;
  stato: StatoGiocatore;
}

export interface VistaSquadra {
  squadra: FantasquadraApi;
  riepilogo: RiepilogoRosa;
  valori: Valori;
  /** Scostamenti percentuali dalla media di lega. */
  scostamenti: Valori;
  avvisi: string[];
  /** Cambi dei convocati che contano nel periodo corrente. */
  cambiUsati: number;
  /** Giocatori entrati tra i convocati o usciti nel periodo corrente, dal più recente. */
  cambi: CambioConvocatoApi[];
  /** Giocatori nella lista della squadra: i suoi non prestati e quelli presi in prestito. */
  lista: VistaGiocatore[];
  /** Giocatori di proprietà in prestito ad altre squadre. */
  prestatiAltrove: VistaGiocatore[];
}

export interface VistaLega {
  oggi: DataIso;
  versione: number;
  mercatoAperto: boolean;
  /** Istante ISO in cui si è aperto il periodo corrente (di mercato o no). */
  inizioPeriodo: string | null;
  parametri: Parametri;
  fasce: Fascia[];
  medie: Valori;
  /** Squadre attive, in ordine di id. */
  squadre: VistaSquadra[];
  /** Tutti i contratti aperti. */
  giocatori: VistaGiocatore[];
  /** Nome di una fantasquadra, anche non attiva. */
  nomi: Map<number, string>;
}

const ORDINE_RUOLI: Record<Ruolo, number> = { P: 0, D: 1, C: 2, A: 3 };

/** Ordine di una rosa: per ruolo (P, D, C, A), poi per valore decrescente, poi per nome. */
export function confrontaPerRuolo(a: VistaGiocatore, b: VistaGiocatore): number {
  const ca = a.contratto;
  const cb = b.contratto;
  return (
    ORDINE_RUOLI[ca.giocatore.ruolo] - ORDINE_RUOLI[cb.giocatore.ruolo] ||
    cb.valoreSvincolo - ca.valoreSvincolo ||
    ca.giocatore.nome.localeCompare(cb.giocatore.nome, 'it')
  );
}

export function vistaLega(dati: DatiApi, oggi: DataIso): VistaLega {
  const mercatoAperto = dati.periodo?.tipo === 'mercato';
  const contratti = dati.contratti.map(contrattoRosa);

  const giocatori: VistaGiocatore[] = dati.contratti.map((contratto, i) => {
    const c = contratti[i]!;
    const stato: StatoGiocatore = !c.inSerieA
      ? 'fuori_serie_a'
      : isConvocato(c, oggi)
        ? 'convocato'
        : 'non_convocato';
    return {
      contratto,
      listaId: squadraDellaLista(c, oggi),
      inPrestito: isPrestitoAttivo(contratto.prestito, oggi),
      stato,
    };
  });

  const attive = dati.fantasquadre.filter((q) => q.attiva).sort((a, b) => a.id - b.id);
  const riepiloghi = attive.map((q) => riepilogoRosa(q.id, contratti, oggi));
  const statistiche = statisticheLega(
    attive.map((q, i) => ({ id: q.id, fm: q.fm, valoreRosa: riepiloghi[i]!.valoreRosa })),
  );

  const squadre = attive.map((squadra, i): VistaSquadra => {
    const riepilogo = riepiloghi[i]!;
    const { valori, scostamenti } = statistiche.squadre[i]!;
    return {
      squadra,
      riepilogo,
      valori,
      scostamenti,
      avvisi: avvisiRosa(riepilogo, dati.parametri, mercatoAperto),
      cambiUsati: dati.cambiConvocati.filter((c) => c.fantasquadraId === squadra.id && c.conteggiato).length,
      cambi: dati.cambiConvocati.filter((c) => c.fantasquadraId === squadra.id),
      lista: giocatori.filter((g) => g.listaId === squadra.id).sort(confrontaPerRuolo),
      prestatiAltrove: giocatori
        .filter((g) => g.contratto.fantasquadraId === squadra.id && g.listaId !== squadra.id)
        .sort(confrontaPerRuolo),
    };
  });

  return {
    oggi,
    versione: dati.versione,
    mercatoAperto,
    inizioPeriodo: dati.periodo?.inizio ?? null,
    parametri: dati.parametri,
    fasce: dati.fasce,
    medie: statistiche.medie,
    squadre,
    giocatori,
    nomi: new Map(dati.fantasquadre.map((q) => [q.id, q.nome])),
  };
}

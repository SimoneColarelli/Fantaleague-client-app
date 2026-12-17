import type { DataIso, Parametri, PrestitoAperto, Ruolo } from './tipi';

/** Un prestito aperto è attivo da data_inizio a data_fine, estremi compresi. */
export function isPrestitoAttivo(
  prestito: PrestitoAperto | null | undefined,
  oggi: DataIso,
): prestito is PrestitoAperto {
  return !!prestito && prestito.dataInizio <= oggi && oggi <= prestito.dataFine;
}

/** Contratto aperto con quanto serve per contare rosa e convocati. */
export interface ContrattoRosa {
  giocatoreId: number;
  /** Squadra proprietaria. */
  fantasquadraId: number;
  ruolo: Ruolo;
  inSerieA: boolean;
  convocato: boolean;
  valoreSvincolo: number;
  prestito: PrestitoAperto | null;
}

/**
 * La squadra nella cui lista sta il giocatore (e a cui si riferisce
 * `convocato`): quella che lo ha in prestito, se il prestito è attivo,
 * altrimenti la proprietaria. Non dipende dalla Serie A.
 */
export function squadraDellaLista(c: ContrattoRosa, oggi: DataIso): number {
  return isPrestitoAttivo(c.prestito, oggi) ? c.prestito.fantasquadraId : c.fantasquadraId;
}

/** La squadra in cui il giocatore è in rosa, oppure `null` se è fuori dalla Serie A. */
export function squadraInRosa(c: ContrattoRosa, oggi: DataIso): number | null {
  return c.inSerieA ? squadraDellaLista(c, oggi) : null;
}

/**
 * Stato di convocato valido oggi. Se il prestito è finito per data ma nel
 * database è ancora aperto (si chiude alla prima scrittura, §5.7), lo stato
 * si riferiva alla lista della squadra che lo aveva in prestito: per la
 * proprietaria il giocatore non è convocato.
 */
export function isConvocato(c: ContrattoRosa, oggi: DataIso): boolean {
  const prestitoFinito = !!c.prestito && c.prestito.dataFine < oggi;
  return c.convocato && !prestitoFinito;
}

export interface RiepilogoRosa {
  rosa: number;
  convocati: number;
  portieriRosa: number;
  portieriConvocati: number;
  /** Somma dei valori di svincolo dei contratti di proprietà, ovunque siano. */
  valoreRosa: number;
  /** Giocatori di proprietà in prestito ad altre squadre. */
  inPrestitoAltrove: number;
  /** Giocatori di altre squadre in prestito a questa. */
  inPrestitoDaAltri: number;
  /** Giocatori di proprietà fuori dalla Serie A. */
  fuoriSerieA: number;
}

export function riepilogoRosa(
  fantasquadraId: number,
  contratti: readonly ContrattoRosa[],
  oggi: DataIso,
): RiepilogoRosa {
  const r: RiepilogoRosa = {
    rosa: 0,
    convocati: 0,
    portieriRosa: 0,
    portieriConvocati: 0,
    valoreRosa: 0,
    inPrestitoAltrove: 0,
    inPrestitoDaAltri: 0,
    fuoriSerieA: 0,
  };

  for (const c of contratti) {
    const proprietaria = c.fantasquadraId === fantasquadraId;
    const lista = squadraDellaLista(c, oggi);

    if (proprietaria) {
      r.valoreRosa += c.valoreSvincolo;
      if (lista !== fantasquadraId) r.inPrestitoAltrove++;
      if (!c.inSerieA) r.fuoriSerieA++;
    } else if (lista === fantasquadraId) {
      r.inPrestitoDaAltri++;
    }

    if (squadraInRosa(c, oggi) !== fantasquadraId) continue;
    const portiere = c.ruolo === 'P';
    r.rosa++;
    if (portiere) r.portieriRosa++;
    if (isConvocato(c, oggi)) {
      r.convocati++;
      if (portiere) r.portieriConvocati++;
    }
  }

  return r;
}

/**
 * Avvisi sulla composizione della rosa (§5.2). Valgono solo nei periodi di
 * non mercato e non bloccano nulla.
 */
export function avvisiRosa(r: RiepilogoRosa, p: Parametri, mercatoAperto: boolean): string[] {
  if (mercatoAperto) return [];
  const avvisi: string[] = [];
  if (r.rosa > p.maxRosa) avvisi.push(`Rosa sopra il massimo: ${r.rosa} giocatori su ${p.maxRosa}.`);
  if (r.rosa < p.minRosa) avvisi.push(`Rosa sotto il minimo: ${r.rosa} giocatori su ${p.minRosa}.`);
  if (r.convocati > p.maxConvocati) {
    avvisi.push(`Convocati sopra il massimo: ${r.convocati} su ${p.maxConvocati}.`);
  }
  if (r.convocati < p.minConvocati) {
    avvisi.push(`Convocati sotto il minimo: ${r.convocati} su ${p.minConvocati}.`);
  }
  if (r.portieriRosa < p.minPortieri) {
    avvisi.push(`Portieri in rosa sotto il minimo: ${r.portieriRosa} su ${p.minPortieri}.`);
  }
  if (r.portieriConvocati < p.minPortieri) {
    avvisi.push(`Portieri convocati sotto il minimo: ${r.portieriConvocati} su ${p.minPortieri}.`);
  }
  return avvisi;
}

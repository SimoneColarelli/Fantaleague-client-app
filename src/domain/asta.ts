import { scadenzaContratto, verificaDataOperazione } from './date';
import { numeroFascia } from './fasce';
import { chiaveSquadra, type RigaLeghe } from './fileLeghe';
import type { GiocatoreListone } from './listone';
import {
  fallito,
  riuscito,
  type DataIso,
  type Esito,
  type Fascia,
  type MovimentoFm,
  type Ruolo,
  type Squadra,
} from './tipi';

export interface ContrattoAsta {
  contrattoId: number;
  giocatoreId: number;
  idFantacalcio: number;
  nome: string;
  fantasquadraId: number;
}

export interface InputAsta {
  /** Righe del file esportato da Leghe dopo l'asta (rose complete). */
  righe: readonly RigaLeghe[];
  /** Nome della squadra nel file (come `chiaveSquadra`) → id della fantasquadra. */
  associazioni: Readonly<Record<string, number>>;
  /** Fantasquadre attive, con gli FM correnti. */
  squadre: readonly Squadra[];
  contrattiAperti: readonly ContrattoAsta[];
  /** Anagrafica: giocatori già noti, per riusarne l'id. */
  giocatoriNoti: readonly { giocatoreId: number; idFantacalcio: number }[];
  /** Foglio "Tutti" del listone. */
  listone: readonly GiocatoreListone[];
  data: DataIso;
  oggi: DataIso;
  fasce: readonly Fascia[];
}

export interface AcquistoAsta {
  fantasquadraId: number;
  idFantacalcio: number;
  /** `null` = giocatore nuovo, da aggiungere all'anagrafica. */
  giocatoreId: number | null;
  nome: string;
  ruolo: Ruolo;
  ruoli: string[];
  squadraSerieA: string;
  prezzo: number;
  fascia: number;
  quotazione: number;
  dataAcquisto: DataIso;
  scadenza: DataIso;
}

export interface SpesaAsta {
  fantasquadraId: number;
  acquisti: number;
  spesa: number;
  fmPrima: number;
  fmDopo: number;
}

export interface RisultatoAsta {
  acquisti: AcquistoAsta[];
  spese: SpesaAsta[];
  /** Righe di giocatori che erano già della squadra: si ignorano. */
  giaInRosa: number;
  movimentiFm: MovimentoFm[];
}

/**
 * Propone l'associazione tra i nomi squadra del file e le fantasquadre,
 * confrontando il nome su Leghe (se c'è) e il nome, senza badare a
 * maiuscole e spazi. I nomi senza corrispondenza restano fuori.
 */
export function proponiAssociazioni(
  nomiNelFile: readonly string[],
  squadre: readonly { id: number; nome: string; nomeLeghe: string | null }[],
): Record<string, number> {
  const associazioni: Record<string, number> = {};
  for (const nome of nomiNelFile) {
    const chiave = chiaveSquadra(nome);
    const trovata =
      squadre.find((s) => s.nomeLeghe !== null && chiaveSquadra(s.nomeLeghe) === chiave) ??
      squadre.find((s) => chiaveSquadra(s.nome) === chiave);
    if (trovata) associazioni[chiave] = trovata.id;
  }
  return associazioni;
}

/**
 * Import dell'asta (§5.9). Il file contiene le rose complete: sono nuovi
 * acquisti i giocatori che non sono già della squadra. Basta un errore e
 * l'import non parte; l'esito li elenca tutti.
 */
export function calcolaAsta(input: InputAsta): Esito<RisultatoAsta> {
  const errori = verificaDataOperazione(input.data, input.oggi);
  const squadrePerId = new Map(input.squadre.map((s) => [s.id, s]));
  const contrattoPerId = new Map(input.contrattiAperti.map((c) => [c.idFantacalcio, c]));
  const listonePerId = new Map(input.listone.map((g) => [g.idFantacalcio, g]));
  const giocatorePerId = new Map(input.giocatoriNoti.map((g) => [g.idFantacalcio, g.giocatoreId]));

  // Associazioni tra i nomi del file e le fantasquadre.
  const nomiPerChiave = new Map<string, string>();
  for (const r of input.righe) {
    if (!nomiPerChiave.has(chiaveSquadra(r.squadra))) nomiPerChiave.set(chiaveSquadra(r.squadra), r.squadra);
  }
  const squadraDellaChiave = new Map<string, Squadra>();
  const chiavePerSquadra = new Map<number, string>();
  for (const [chiave, nome] of nomiPerChiave) {
    const id = input.associazioni[chiave];
    const squadra = id === undefined ? undefined : squadrePerId.get(id);
    if (!squadra) {
      errori.push(`La squadra «${nome}» del file non è associata a nessuna fantasquadra attiva.`);
      continue;
    }
    const altra = chiavePerSquadra.get(squadra.id);
    if (altra !== undefined) {
      errori.push(
        `Le squadre «${nomiPerChiave.get(altra)}» e «${nome}» del file sono associate entrambe a ${squadra.nome}.`,
      );
      continue;
    }
    chiavePerSquadra.set(squadra.id, chiave);
    squadraDellaChiave.set(chiave, squadra);
  }
  for (const s of input.squadre) {
    if (!chiavePerSquadra.has(s.id)) errori.push(`Nel file manca il blocco di ${s.nome}.`);
  }

  // Righe del file.
  const rigaPerId = new Map<number, RigaLeghe>();
  const acquisti: AcquistoAsta[] = [];
  let giaInRosa = 0;
  const scadenza = scadenzaContratto(input.data);

  for (const r of input.righe) {
    const precedente = rigaPerId.get(r.idFantacalcio);
    if (precedente) {
      errori.push(`L'id ${r.idFantacalcio} compare più volte nel file (righe ${precedente.riga} e ${r.riga}).`);
      continue;
    }
    rigaPerId.set(r.idFantacalcio, r);

    const squadra = squadraDellaChiave.get(chiaveSquadra(r.squadra));
    if (!squadra) continue; // già segnalato sopra
    const contratto = contrattoPerId.get(r.idFantacalcio);
    const listone = listonePerId.get(r.idFantacalcio);
    const nome = contratto?.nome ?? listone?.nome ?? `l'id ${r.idFantacalcio}`;

    if (r.valore < 1) {
      errori.push(`Riga ${r.riga}: ${nome} ha valore ${r.valore}, ma ogni giocatore deve valere almeno 1.`);
    }
    if (contratto) {
      if (contratto.fantasquadraId === squadra.id) {
        giaInRosa++;
      } else {
        const proprietaria = squadrePerId.get(contratto.fantasquadraId)?.nome ?? 'un\'altra squadra';
        errori.push(`Riga ${r.riga}: ${nome} è di ${proprietaria}, ma nel file è nel blocco di ${squadra.nome}.`);
      }
      continue;
    }
    if (!listone) {
      errori.push(`Riga ${r.riga}: l'id ${r.idFantacalcio} non è nel foglio «Tutti» del listone.`);
      continue;
    }
    if (r.valore < 1) continue;

    acquisti.push({
      fantasquadraId: squadra.id,
      idFantacalcio: r.idFantacalcio,
      giocatoreId: giocatorePerId.get(r.idFantacalcio) ?? null,
      nome: listone.nome,
      ruolo: listone.ruolo,
      ruoli: listone.ruoli,
      squadraSerieA: listone.squadraSerieA,
      prezzo: r.valore,
      fascia: numeroFascia(r.valore, input.fasce),
      quotazione: listone.quotazione,
      dataAcquisto: input.data,
      scadenza,
    });
  }

  // Giocatori di proprietà (in Serie A) che mancano dal blocco della loro squadra.
  for (const c of input.contrattiAperti) {
    const squadra = squadrePerId.get(c.fantasquadraId);
    if (!squadra || !chiavePerSquadra.has(squadra.id)) continue;
    if (rigaPerId.has(c.idFantacalcio) || !listonePerId.has(c.idFantacalcio)) continue;
    errori.push(`${c.nome} è di ${squadra.nome}, ma manca dal suo blocco nel file.`);
  }

  // FM.
  const spese: SpesaAsta[] = input.squadre.map((s) => {
    const propri = acquisti.filter((a) => a.fantasquadraId === s.id);
    const spesa = propri.reduce((t, a) => t + a.prezzo, 0);
    return { fantasquadraId: s.id, acquisti: propri.length, spesa, fmPrima: s.fm, fmDopo: s.fm - spesa };
  });
  for (const s of spese) {
    if (s.fmDopo < 0) {
      const nome = squadrePerId.get(s.fantasquadraId)!.nome;
      errori.push(`FM insufficienti per ${nome}: ha ${s.fmPrima} FM e all'asta spende ${s.spesa}.`);
    }
  }

  if (errori.length > 0) return fallito(errori);
  return riuscito({
    acquisti,
    spese,
    giaInRosa,
    movimentiFm: acquisti.map((a) => ({
      fantasquadraId: a.fantasquadraId,
      importo: -a.prezzo,
      causale: `Asta: ${a.nome}`,
    })),
  });
}

// Aggiornamenti dal file 1 (§5.4). Il client legge il foglio «Tutti» del
// listone e manda le righe; qui si confrontano con l'anagrafica e i contratti
// aperti, si prepara l'anteprima con tutti i giocatori trovati e non trovati
// e, alla conferma, si scrivono le sole variazioni con poche istruzioni: un
// aggiornamento tocca centinaia di righe e la function deve finire in pochi
// secondi.

import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import * as s from '../../db/schema';
import {
  calcolaAggiornamento,
  type Anagrafica,
  type ContrattoAggiornabile,
  type GiocatoreNoto,
  type TipoAggiornamento,
} from '../../src/domain/aggiornamenti';
import { formattaData, verificaDataOperazione } from '../../src/domain/date';
import type { GiocatoreListone } from '../../src/domain/listone';
import { avvisiRosa, riepilogoRosa, type ContrattoRosa } from '../../src/domain/rosa';
import {
  fallito,
  riuscito,
  RUOLI,
  type DataIso,
  type Esito,
  type PrestitoAperto,
  type Ruolo,
} from '../../src/domain/tipi';
import type { AnteprimaAggiornamentoApi } from '../../src/shared/admin';
import type { AnagraficaApi, DettagliAggiornamento, RigaOperazioneApi, TipoOperazione } from '../../src/shared/api';
import { salvaBackupAutomatico } from '../admin/backup';
import type { Db } from '../db';
import {
  anteprimaOperazione,
  caricaFasce,
  inserisciOperazione,
  rigaApi,
  statoContratto,
  type ContestoOperazione,
  type PianoOperazione,
  type RigaPiano,
} from './comuni';

export const OPERAZIONE_AGGIORNAMENTO: Record<TipoAggiornamento, TipoOperazione> = {
  totale: 'aggiornamento_totale',
  quotazioni: 'aggiornamento_quotazioni',
  serie_a: 'aggiornamento_serie_a',
};

export const TIPI_AGGIORNAMENTO: ReadonlySet<TipoOperazione> = new Set(Object.values(OPERAZIONE_AGGIORNAMENTO));

const NOMI: Record<TipoAggiornamento, string> = {
  totale: 'aggiornamento dei valori',
  quotazioni: 'aggiornamento delle quotazioni',
  serie_a: 'aggiornamento della Serie A',
};

export interface RichiestaAggiornamento {
  data: DataIso;
  listone: readonly GiocatoreListone[];
}

/** Valori di un contratto da scrivere (o da ripristinare annullando). */
interface ValoriContratto {
  id: number;
  quotazione: number;
  dq: number;
  valore_svincolo: number;
}

/** Anagrafica di un giocatore da scrivere. */
interface ValoriGiocatore {
  id: number;
  nome: string;
  ruolo: string;
  ruoli: string[];
  squadra_serie_a: string;
  in_serie_a: boolean;
}

export interface PianoAggiornamento extends PianoOperazione {
  contratti: ValoriContratto[];
  giocatori: ValoriGiocatore[];
  /** Tutti i giocatori della lega, per il riepilogo prima della conferma: non si registra. */
  confronto: AnteprimaAggiornamentoApi['confronto'];
}

export function anteprimaAggiornamento(piano: PianoAggiornamento): AnteprimaAggiornamentoApi {
  return { ...anteprimaOperazione(piano), confronto: piano.confronto };
}

const anagrafica = ({ nome, ruolo, ruoli, squadraSerieA }: Anagrafica): AnagraficaApi => ({
  nome,
  ruolo,
  ruoli,
  squadraSerieA,
});

const stessaAnagrafica = (a: AnagraficaApi, b: AnagraficaApi) =>
  a.nome === b.nome &&
  a.ruolo === b.ruolo &&
  a.ruoli.join(';') === b.ruoli.join(';') &&
  a.squadraSerieA === b.squadraSerieA;

/** Controlli, confronto con i dati attuali e righe dell'operazione: serve all'anteprima e alla conferma. */
export async function preparaAggiornamento(
  tipo: TipoAggiornamento,
  ctx: ContestoOperazione,
  richiesta: RichiestaAggiornamento,
): Promise<Esito<PianoAggiornamento>> {
  const errori = verificaDataOperazione(richiesta.data, ctx.oggi);
  const visti = new Set<number>();
  const doppi = new Set<number>();
  for (const g of richiesta.listone) (visti.has(g.idFantacalcio) ? doppi : visti).add(g.idFantacalcio);
  if (doppi.size > 0) errori.push(`Nel listone alcuni id compaiono due volte: ${[...doppi].slice(0, 10).join(', ')}.`);
  if (errori.length > 0) return fallito(errori);

  const [anagrafiche, aperti, fasce] = await Promise.all([
    ctx.tx.select().from(s.giocatori),
    ctx.tx
      .select({
        contratto: s.contratti,
        idFantacalcio: s.giocatori.idFantacalcio,
        nome: s.giocatori.nome,
        prestito: s.prestiti,
      })
      .from(s.contratti)
      .innerJoin(s.giocatori, eq(s.giocatori.id, s.contratti.giocatoreId))
      .leftJoin(s.prestiti, and(eq(s.prestiti.contrattoId, s.contratti.id), isNull(s.prestiti.chiusoIl)))
      .where(isNull(s.contratti.chiusoIl)),
    caricaFasce(ctx.tx),
  ]);

  const giocatori: GiocatoreNoto[] = anagrafiche.map((g) => ({
    giocatoreId: g.id,
    idFantacalcio: g.idFantacalcio,
    nome: g.nome,
    ruolo: g.ruolo,
    ruoli: g.ruoli,
    squadraSerieA: g.squadraSerieA,
    inSerieA: g.inSerieA,
  }));
  const contratti: ContrattoAggiornabile[] = aperti.map(({ contratto: c, idFantacalcio, nome, prestito }) => ({
    contrattoId: c.id,
    giocatoreId: c.giocatoreId,
    idFantacalcio,
    nome,
    prezzo: c.prezzoAcquisto,
    dq: c.dq,
    quotazione: c.quotazione,
    valoreSvincolo: c.valoreSvincolo,
    inPrestito: prestito !== null,
  }));

  const esito = calcolaAggiornamento({ tipo, listone: richiesta.listone, giocatori, contratti, fasce });
  if (!esito.ok) return esito;
  const { giocatori: variazioniGiocatori, contratti: variazioniContratti } = esito.valore;
  if (variazioniGiocatori.length === 0 && variazioniContratti.length === 0) {
    return fallito(['Il listone non cambia niente rispetto ai dati attuali.']);
  }

  const perId = new Map(anagrafiche.map((g) => [g.id, g]));
  const apertoDi = new Map(aperti.map((a) => [a.contratto.giocatoreId, a.contratto]));
  const giocatoreVariato = new Map(variazioniGiocatori.map((v) => [v.giocatoreId, v]));
  const contrattoVariato = new Map(variazioniContratti.map((v) => [v.giocatoreId, v]));

  const avvisi = [
    ...esito.avvisi,
    ...(await avvisiRose(
      ctx,
      aperti.map(({ contratto, prestito: p }) => ({
        contratto,
        prestito: p ? { fantasquadraId: p.fantasquadraId, dataInizio: p.dataInizio, dataFine: p.dataFine } : null,
      })),
      (id) => perId.get(id)!,
      (id) => giocatoreVariato.get(id)?.dopo ?? perId.get(id)!,
    )),
  ];

  const tutte: RigaPiano[] = anagrafiche.map((g) => {
    const id = g.id;
    const vg = giocatoreVariato.get(id);
    const vc = contrattoVariato.get(id);
    const contratto = apertoDi.get(id);
    const dettagli: DettagliAggiornamento = {};
    if (vg && vg.prima.inSerieA !== vg.dopo.inSerieA) {
      dettagli.inSerieAPrima = vg.prima.inSerieA;
      dettagli.inSerieADopo = vg.dopo.inSerieA;
    }
    if (vg && !stessaAnagrafica(anagrafica(vg.prima), anagrafica(vg.dopo))) {
      dettagli.anagraficaPrima = anagrafica(vg.prima);
      dettagli.anagraficaDopo = anagrafica(vg.dopo);
    }
    const prima = vc && contratto ? statoContratto(contratto) : null;
    return {
      giocatoreId: id,
      nome: vg?.dopo.nome ?? g.nome,
      ruolo: vg?.dopo.ruolo ?? g.ruolo,
      ruoli: vg?.dopo.ruoli ?? g.ruoli,
      daFantasquadraId: contratto?.fantasquadraId ?? null,
      aFantasquadraId: null,
      contrattoPrimaId: prima ? contratto!.id : null,
      contrattoDopoId: prima ? contratto!.id : null,
      prestitoId: null,
      prima,
      dopo: prima && vc ? { ...prima, ...vc.dopo } : null,
      dettagli: Object.keys(dettagli).length > 0 ? { ...dettagli } : null,
    };
  });
  // Per squadra (chi non ha contratto in fondo), poi per ruolo e per nome.
  tutte.sort(
    (a, b) =>
      (a.daFantasquadraId ?? Infinity) - (b.daFantasquadraId ?? Infinity) ||
      RUOLI.indexOf(a.ruolo!) - RUOLI.indexOf(b.ruolo!) ||
      a.nome!.localeCompare(b.nome!, 'it'),
  );
  const righe = tutte.filter((r) => giocatoreVariato.has(r.giocatoreId!) || contrattoVariato.has(r.giocatoreId!));

  // Nel riepilogo chi ha un contratto mostra i suoi valori anche se restano fermi.
  const conValori = (r: RigaPiano): RigaOperazioneApi => {
    const contratto = apertoDi.get(r.giocatoreId!);
    if (r.prima || !contratto) return rigaApi(r);
    const stato = statoContratto(contratto);
    return { ...rigaApi(r), prima: stato, dopo: stato };
  };
  const nonTrovati = new Set(esito.valore.nonTrovati);
  const confronto: PianoAggiornamento['confronto'] = {
    trovati: tutte.filter((r) => !nonTrovati.has(r.giocatoreId!)).map(conValori),
    nonTrovati: tutte.filter((r) => nonTrovati.has(r.giocatoreId!)).map(conValori),
  };

  return riuscito(
    {
      valori: { tipo: OPERAZIONE_AGGIORNAMENTO[tipo], data: richiesta.data },
      righe,
      movimentiFm: [],
      squadre: [],
      avvisi,
      confronto,
      contratti: variazioniContratti.map((v) => ({
        id: v.contrattoId,
        quotazione: v.dopo.quotazione,
        dq: v.dopo.dq,
        valore_svincolo: v.dopo.valoreSvincolo,
      })),
      giocatori: variazioniGiocatori.map((v) => ({
        id: v.giocatoreId,
        nome: v.dopo.nome,
        ruolo: v.dopo.ruolo,
        ruoli: v.dopo.ruoli,
        squadra_serie_a: v.dopo.squadraSerieA,
        in_serie_a: v.dopo.inSerieA,
      })),
    },
    avvisi,
  );
}

type StatoRosa = (giocatoreId: number) => { ruolo: Ruolo; inSerieA: boolean };

/**
 * Problemi di composizione delle rose (§5.2) creati dall'aggiornamento: un
 * portiere che cambia ruolo o giocatori che escono dalla Serie A possono
 * portare una squadra sotto i minimi. Come gli avvisi delle rose, valgono
 * solo a mercato chiuso; quelli che c'erano già non si ripetono.
 */
async function avvisiRose(
  ctx: ContestoOperazione,
  aperti: readonly { contratto: typeof s.contratti.$inferSelect; prestito: PrestitoAperto | null }[],
  prima: StatoRosa,
  dopo: StatoRosa,
): Promise<string[]> {
  if (ctx.periodo?.tipo === 'mercato') return [];
  const [[parametri], squadre] = await Promise.all([
    ctx.tx.select().from(s.parametri).where(eq(s.parametri.id, 1)),
    ctx.tx
      .select({ id: s.fantasquadre.id, nome: s.fantasquadre.nome })
      .from(s.fantasquadre)
      .where(eq(s.fantasquadre.attiva, true))
      .orderBy(asc(s.fantasquadre.id)),
  ]);
  if (!parametri) return [];
  const rose = (stato: StatoRosa): ContrattoRosa[] =>
    aperti.map(({ contratto: c, prestito }) => {
      const { ruolo, inSerieA } = stato(c.giocatoreId);
      return {
        giocatoreId: c.giocatoreId,
        fantasquadraId: c.fantasquadraId,
        ruolo,
        inSerieA,
        convocato: c.convocato,
        valoreSvincolo: c.valoreSvincolo,
        prestito,
      };
    });
  const rosePrima = rose(prima);
  const roseDopo = rose(dopo);
  // "Portieri in rosa sotto il minimo: 1 su 2." → "Portieri in rosa sotto il minimo"
  const tipoAvviso = (a: string) => a.slice(0, a.indexOf(':'));
  return squadre.flatMap((q) => {
    const presenti = new Set(avvisiRosa(riepilogoRosa(q.id, rosePrima, ctx.oggi), parametri, false).map(tipoAvviso));
    return avvisiRosa(riepilogoRosa(q.id, roseDopo, ctx.oggi), parametri, false)
      .filter((a) => !presenti.has(tipoAvviso(a)))
      .map((a) => `Con l'aggiornamento ${q.nome} va fuori regola. ${a}`);
  });
}

export async function registraAggiornamento(
  tipo: TipoAggiornamento,
  ctx: ContestoOperazione,
  richiesta: RichiestaAggiornamento,
): Promise<Esito<number>> {
  const esito = await preparaAggiornamento(tipo, ctx, richiesta);
  if (!esito.ok) return esito;
  const piano = esito.valore;

  await salvaBackupAutomatico(ctx.tx, `Prima dell'${NOMI[tipo]} del ${formattaData(richiesta.data)}`);
  const operazioneId = await inserisciOperazione(ctx, piano);
  await scriviContratti(ctx.tx, piano.contratti);
  if (piano.giocatori.length > 0) {
    await ctx.tx.execute(sql`
      update ${s.giocatori} as g
      set nome = v.nome, ruolo = v.ruolo::ruolo, ruoli = v.ruoli,
          squadra_serie_a = v.squadra_serie_a, in_serie_a = v.in_serie_a
      from jsonb_to_recordset(${JSON.stringify(piano.giocatori)}::jsonb)
        as v(id integer, nome text, ruolo text, ruoli text[], squadra_serie_a text, in_serie_a boolean)
      where g.id = v.id`);
  }
  await ctx.tx.insert(s.righeOperazione).values(
    piano.righe.map((r) => ({
      operazioneId,
      giocatoreId: r.giocatoreId,
      daFantasquadraId: r.daFantasquadraId,
      aFantasquadraId: r.aFantasquadraId,
      contrattoPrimaId: r.contrattoPrimaId,
      contrattoDopoId: r.contrattoDopoId,
      prestitoId: r.prestitoId,
      prima: r.prima,
      dopo: r.dopo,
      dettagli: r.dettagli,
    })),
  );
  return riuscito(operazioneId, piano.avvisi);
}

/** Quotazione, dq e valore di più contratti con una sola istruzione. */
async function scriviContratti(tx: Db, valori: readonly ValoriContratto[]): Promise<void> {
  if (valori.length === 0) return;
  await tx.execute(sql`
    update ${s.contratti} as c
    set quotazione = v.quotazione, dq = v.dq, valore_svincolo = v.valore_svincolo
    from jsonb_to_recordset(${JSON.stringify(valori)}::jsonb)
      as v(id integer, quotazione integer, dq integer, valore_svincolo integer)
    where c.id = v.id`);
}

/**
 * Annullamento (§5.14): i contratti tornano ai valori di prima e l'anagrafica
 * a com'era. La Serie A torna come prima solo se nessuno l'ha cambiata a mano
 * dopo l'aggiornamento.
 */
export async function ripristinaAggiornamento(
  tx: Db,
  righe: readonly { giocatoreId: number | null; contrattoPrimaId: number | null; prima: unknown; dettagli: unknown }[],
): Promise<void> {
  await scriviContratti(
    tx,
    righe.flatMap((r) => {
      const prima = r.prima as { quotazione: number; dq: number; valoreSvincolo: number } | null;
      return r.contrattoPrimaId !== null && prima
        ? [
            {
              id: r.contrattoPrimaId,
              quotazione: prima.quotazione,
              dq: prima.dq,
              valore_svincolo: prima.valoreSvincolo,
            },
          ]
        : [];
    }),
  );
  const giocatori = righe.flatMap((r) => {
    const d = r.dettagli as DettagliAggiornamento | null;
    if (r.giocatoreId === null || !d) return [];
    const a = d.anagraficaPrima;
    return [
      {
        id: r.giocatoreId,
        nome: a?.nome ?? null,
        ruolo: a?.ruolo ?? null,
        ruoli: a?.ruoli ?? null,
        squadra_serie_a: a?.squadraSerieA ?? null,
        in_serie_a_prima: d.inSerieAPrima ?? null,
        in_serie_a_dopo: d.inSerieADopo ?? null,
      },
    ];
  });
  if (giocatori.length === 0) return;
  await tx.execute(sql`
    update ${s.giocatori} as g
    set nome = coalesce(v.nome, g.nome),
        ruolo = coalesce(v.ruolo::ruolo, g.ruolo),
        ruoli = coalesce(v.ruoli, g.ruoli),
        squadra_serie_a = coalesce(v.squadra_serie_a, g.squadra_serie_a),
        in_serie_a = case
          when v.in_serie_a_prima is not null and g.in_serie_a = v.in_serie_a_dopo then v.in_serie_a_prima
          else g.in_serie_a
        end
    from jsonb_to_recordset(${JSON.stringify(giocatori)}::jsonb)
      as v(id integer, nome text, ruolo text, ruoli text[], squadra_serie_a text,
           in_serie_a_prima boolean, in_serie_a_dopo boolean)
    where g.id = v.id`);
}

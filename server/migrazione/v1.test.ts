import { asc, count, eq, isNotNull } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import * as s from '../../db/schema';
import { SEGNAPOSTO_TABELLA_FASCE } from '../../src/shared/regolamento';
import type { Db } from '../db';
import { dbDiProva, inputMigrazioneReale } from '../test/dbDiProva';
import {
  azzeraDatabase,
  ErroreMigrazione,
  migraDatiV1,
  verificaMigrazioneV1,
  type InputMigrazioneV1,
  type RiepilogoMigrazione,
} from './v1';

async function problemi(azione: Promise<unknown>): Promise<string[]> {
  try {
    await azione;
  } catch (e) {
    if (e instanceof ErroreMigrazione) return e.problemi;
    throw e;
  }
  throw new Error('Mi aspettavo un ErroreMigrazione');
}

describe('migrazione dei dati v1 (file reali)', () => {
  let db: Db;
  let input: InputMigrazioneV1;
  let riepilogo: RiepilogoMigrazione;

  beforeAll(async () => {
    db = await dbDiProva();
    input = await inputMigrazioneReale();
    riepilogo = await db.transaction((tx) => migraDatiV1(tx, input));
  });

  it('ritrova FM, valore rosa, patrimonio, rosa, convocati e ogni contratto dell\'app v1', async () => {
    expect(await verificaMigrazioneV1(db, input.datiV1, input.oggi)).toEqual([]);
    expect(riepilogo).toMatchObject({ fantasquadre: 8, giocatori: 280, convocati: 240, avvisi: [] });
  });

  it('salva il nome su Leghe solo delle squadre che lì si chiamano diversamente', async () => {
    const squadre = await db
      .select({ nome: s.fantasquadre.nome, nomeLeghe: s.fantasquadre.nomeLeghe })
      .from(s.fantasquadre)
      .where(isNotNull(s.fantasquadre.nomeLeghe))
      .orderBy(asc(s.fantasquadre.nome));
    expect(squadre).toEqual([
      { nome: 'DeLorean FC', nomeLeghe: 'Delorian FC' },
      { nome: 'U.S. Cremonegre', nomeLeghe: 'curatta' },
    ]);
  });

  it('registra solo i due scambi di settembre, con i prezzi dell\'app v1', async () => {
    const prezzi = riepilogo.scambi.map((sc) => ({
      data: sc.data,
      prezzi: Object.fromEntries(sc.acquisti.map((a) => [a.nome, a.prezzo])),
    }));
    expect(prezzi).toEqual([
      { data: '2026-09-17', prezzi: { Kessiè: 35, Mina: 23, Laurientè: 13, 'Vitinha O.': 6 } },
      { data: '2026-09-29', prezzi: { 'Stankovic F.': 1, 'Santos A.': 2 } },
    ]);

    const operazioni = await db.select().from(s.operazioni).orderBy(asc(s.operazioni.id));
    expect(operazioni.map((o) => [o.tipo, o.data, o.stagione, o.fmImporto])).toEqual([
      ['scambio_definitivo', '2026-09-17', '2026-27', null],
      ['scambio_definitivo', '2026-09-29', '2026-27', null],
    ]);
    const [righe] = await db.select({ n: count() }).from(s.righeOperazione);
    expect(Number(righe!.n)).toBe(6);
    const chiusi = await db.select().from(s.contratti).where(isNotNull(s.contratti.chiusoIl));
    expect(chiusi.map((c) => c.motivoChiusura)).toEqual(Array(6).fill('ceduto'));
    // I contratti del seed non hanno un'operazione d'acquisto.
    const [seed] = await db
      .select({ n: count() })
      .from(s.contratti)
      .where(eq(s.contratti.dataAcquisto, '2026-09-07'));
    expect(Number(seed!.n)).toBe(280);
  });

  it('salva il seed come stato iniziale: saldo FM, periodo, fasce, regolamento e versione 1', async () => {
    const movimenti = await db.select().from(s.movimentiFm).orderBy(asc(s.movimentiFm.fantasquadraId));
    expect(movimenti.map((m) => [m.importo, m.causale, m.operazioneId])).toEqual(
      [6, 0, 101, 0, 17, 55, 1, 16].map((fm) => [fm, 'Saldo iniziale', null]),
    );
    const periodi = await db.select().from(s.periodi);
    expect(periodi.map((p) => [p.tipo, p.fine])).toEqual([['non_mercato', null]]);
    expect(await db.select().from(s.fasce)).toHaveLength(6);
    const [regolamento] = await db.select().from(s.regolamento);
    expect(regolamento!.markdown).toContain(SEGNAPOSTO_TABELLA_FASCE);
    expect(regolamento!.markdown).not.toContain('screenshot.png');
    const [parametri] = await db.select().from(s.parametri);
    expect(parametri!.versione).toBe(1);
  });

  it('prende nome, ruoli e squadra dal listone (Tornquist diventa Tornqvist)', async () => {
    const [tornqvist] = await db.select().from(s.giocatori).where(eq(s.giocatori.nome, 'Tornqvist'));
    expect(tornqvist).toBeDefined();
    expect(tornqvist!.ruolo).toBe('P');
    expect(tornqvist!.squadraSerieA).not.toBe('');
  });

  it('rifiuta un database non vuoto e si azzera solo se dopo la migrazione non è cambiato niente', async () => {
    expect(await problemi(db.transaction((tx) => migraDatiV1(tx, input)))).toEqual(['Il database non è vuoto.']);

    await db.update(s.parametri).set({ versione: 2 });
    expect(await problemi(db.transaction((tx) => azzeraDatabase(tx)))).toEqual([
      'Il database è stato modificato dopo la migrazione (versione dei dati 2): non lo azzero.',
    ]);

    await db.update(s.parametri).set({ versione: 1 });
    await db.transaction((tx) => azzeraDatabase(tx));
    const [squadre] = await db.select({ n: count() }).from(s.fantasquadre);
    expect(Number(squadre!.n)).toBe(0);

    // Dopo l'azzeramento la migrazione riparte da capo, con gli stessi id.
    const di_nuovo = await db.transaction((tx) => migraDatiV1(tx, input));
    expect(di_nuovo.scambi.map((sc) => sc.operazioneId)).toEqual([1, 2]);
    expect(await verificaMigrazioneV1(db, input.datiV1, input.oggi)).toEqual([]);
  });
});

describe('migrazione dei dati v1: casi non gestiti', () => {
  it('si ferma su prestiti, dq diversi da 0 e giocatori assenti dal listone, senza scrivere nulla', async () => {
    const db = await dbDiProva();
    const input = await inputMigrazioneReale();
    const giocatori = input.datiV1.giocatori.map((g) => ({ ...g }));
    Object.assign(giocatori[0]!, { prestito_a_fantasquadra_id: 2, in_prestito_a: 'Bayern Muten' });
    Object.assign(giocatori[1]!, { dq: 3 });
    const datiV1 = { ...input.datiV1, giocatori };

    expect(await problemi(db.transaction((tx) => migraDatiV1(tx, { ...input, datiV1 })))).toEqual([
      'Bowie (id v1 1): è in prestito, caso non gestito dalla migrazione.',
      'Romano (id v1 2): dq 3 diverso da 0, la migrazione parte dall\'asta e non lo ricostruisce.',
    ]);

    const sconosciuto = input.datiV1.giocatori.map((g, i) => (i === 0 ? { ...g, nome: 'Nessuno' } : g));
    const errori = await problemi(
      db.transaction((tx) => migraDatiV1(tx, { ...input, datiV1: { ...input.datiV1, giocatori: sconosciuto } })),
    );
    expect(errori).toContain('Nessuno: non trovato nel listone.');
    // L'id dell'asta di Bowie resta senza giocatore.
    expect(errori.some((e) => e.startsWith('File post asta: l\'id'))).toBe(true);

    const [squadre] = await db.select({ n: count() }).from(s.fantasquadre);
    expect(Number(squadre!.n)).toBe(0);
  });
});

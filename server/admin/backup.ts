// Backup e ripristino (§4 "backup", §9). Il backup è un file JSON con tutte le
// tabelle; il ripristino sostituisce tutti i dati, dopo averne salvato una
// copia automatica nella tabella `backup` (si tengono le ultime 10).

import { asc, desc, getTableName, notInArray, sql } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import * as s from '../../db/schema';
import type { BackupSalvatoApi } from '../../src/shared/admin';
import type { Db } from '../db';
import { ErroreScrittura, type ContestoScrittura } from '../scritture';

export const FORMATO_BACKUP = 1;
const BACKUP_DA_TENERE = 10;

/**
 * Tabelle nell'ordine in cui si reinseriscono, rispettando le chiavi esterne.
 * La colonna d'ordine è la chiave primaria; `identita` dice se ha un contatore da riallineare.
 */
const TABELLE = [
  {
    nome: 'parametri',
    tabella: s.parametri,
    ordine: s.parametri.id,
    identita: false,
  },
  { nome: 'fasce', tabella: s.fasce, ordine: s.fasce.numero, identita: false },
  {
    nome: 'fantasquadre',
    tabella: s.fantasquadre,
    ordine: s.fantasquadre.id,
    identita: true,
  },
  {
    nome: 'giocatori',
    tabella: s.giocatori,
    ordine: s.giocatori.id,
    identita: true,
  },
  { nome: 'periodi', tabella: s.periodi, ordine: s.periodi.id, identita: true },
  {
    nome: 'operazioni',
    tabella: s.operazioni,
    ordine: s.operazioni.id,
    identita: true,
  },
  {
    nome: 'contratti',
    tabella: s.contratti,
    ordine: s.contratti.id,
    identita: true,
  },
  {
    nome: 'prestiti',
    tabella: s.prestiti,
    ordine: s.prestiti.id,
    identita: true,
  },
  {
    nome: 'righeOperazione',
    tabella: s.righeOperazione,
    ordine: s.righeOperazione.id,
    identita: true,
  },
  {
    nome: 'movimentiFm',
    tabella: s.movimentiFm,
    ordine: s.movimentiFm.id,
    identita: true,
  },
  {
    nome: 'cambiConvocati',
    tabella: s.cambiConvocati,
    ordine: s.cambiConvocati.id,
    identita: true,
  },
  {
    nome: 'regolamento',
    tabella: s.regolamento,
    ordine: s.regolamento.id,
    identita: true,
  },
] as const;

type NomeTabella = (typeof TABELLE)[number]['nome'];

export interface Backup {
  formato: typeof FORMATO_BACKUP;
  app: 'magic-fantaleague';
  creatoIl: string;
  tabelle: Record<NomeTabella, Record<string, unknown>[]>;
}

const schemaBackup = z.object({
  formato: z.literal(FORMATO_BACKUP),
  app: z.literal('magic-fantaleague'),
  creatoIl: z.string(),
  tabelle: z.object(
    Object.fromEntries(TABELLE.map((t) => [t.nome, z.array(z.record(z.string(), z.unknown()))])) as Record<
      NomeTabella,
      z.ZodArray<z.ZodRecord<z.ZodString, z.ZodUnknown>>
    >,
  ),
});

export async function creaBackup(db: Db, adesso = new Date()): Promise<Backup> {
  const contenuti = await Promise.all(
    TABELLE.map((t) =>
      db
        .select()
        .from(t.tabella as PgTable)
        .orderBy(asc(t.ordine)),
    ),
  );
  return {
    formato: FORMATO_BACKUP,
    app: 'magic-fantaleague',
    creatoIl: adesso.toISOString(),
    tabelle: Object.fromEntries(TABELLE.map((t, i) => [t.nome, contenuti[i]])) as Backup['tabelle'],
  };
}

/** Salva una copia dei dati nel database e tiene solo le ultime 10. */
export async function salvaBackupAutomatico(tx: Db, motivo: string): Promise<void> {
  await tx.insert(s.backup).values({ motivo, dati: await creaBackup(tx) });
  const daTenere = tx.select({ id: s.backup.id }).from(s.backup).orderBy(desc(s.backup.id)).limit(BACKUP_DA_TENERE);
  await tx.delete(s.backup).where(notInArray(s.backup.id, daTenere));
}

export async function elencaBackupSalvati(db: Db): Promise<BackupSalvatoApi[]> {
  return db
    .select({
      id: s.backup.id,
      motivo: s.backup.motivo,
      creatoIl: sql<string>`to_char(${s.backup.creatoIl} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    })
    .from(s.backup)
    .orderBy(desc(s.backup.id));
}

export async function leggiBackupSalvato(db: Db, id: number): Promise<unknown | null> {
  const [riga] = await db
    .select({ dati: s.backup.dati })
    .from(s.backup)
    .where(sql`${s.backup.id} = ${id}`);
  return riga?.dati ?? null;
}

/**
 * Sostituisce tutti i dati con quelli del backup. La versione dei dati non
 * torna indietro: riparte da quella attuale, così ogni app vede il cambio.
 */
export async function ripristinaBackup(ctx: ContestoScrittura, dati: unknown): Promise<void> {
  const letto = schemaBackup.safeParse(dati);
  if (!letto.success) {
    throw new ErroreScrittura(422, 'Il file non è un backup di Magic Fantaleague valido.', [
      ...new Set(letto.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'file'}: ${i.message}`)),
    ]);
  }
  if (letto.data.tabelle.parametri.length !== 1) {
    throw new ErroreScrittura(422, 'Il backup non contiene i parametri della lega.');
  }
  const { tx } = ctx;
  await salvaBackupAutomatico(tx, 'Prima del ripristino');

  for (const t of [...TABELLE].reverse()) await tx.delete(t.tabella as PgTable);

  for (const t of TABELLE) {
    const righe = letto.data.tabelle[t.nome];
    for (let i = 0; i < righe.length; i += 200) {
      try {
        await tx.insert(t.tabella as PgTable).values(righe.slice(i, i + 200));
      } catch (errore) {
        console.error(`Ripristino: righe non valide in ${t.nome}`, errore);
        throw new ErroreScrittura(422, `Il backup contiene dati non validi nella tabella ${t.nome}.`);
      }
    }
    if (t.identita) {
      const nome = getTableName(t.tabella as PgTable);
      await tx.execute(
        sql.raw(
          `select setval(pg_get_serial_sequence('"${nome}"', 'id'), coalesce((select max(id) from "${nome}"), 0) + 1, false)`,
        ),
      );
    }
  }

  // La versione riparte da quella di prima del ripristino (poi cresce di uno).
  await tx.update(s.parametri).set({ versione: ctx.versionePrima });
}

export function nomeFileBackup(adesso = new Date()): string {
  return `magic-fantaleague-backup-${adesso.toISOString().slice(0, 10)}.json`;
}

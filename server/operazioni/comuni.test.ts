import { sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import * as s from '../../db/schema';
import { dbConDatiReali } from '../test/dbDiProva';
import { caricaSquadre } from './comuni';

it('caricaSquadre: gli FM di ogni squadra sono la somma dei suoi movimenti', async () => {
  const db = await dbConDatiReali();

  const somme = await db
    .select({ id: s.movimentiFm.fantasquadraId, fm: sql<number>`sum(${s.movimentiFm.importo})`.mapWith(Number) })
    .from(s.movimentiFm)
    .groupBy(s.movimentiFm.fantasquadraId);
  const attese = new Map(somme.map((r) => [r.id, r.fm]));

  const squadre = await caricaSquadre(db);
  expect(squadre).toHaveLength(8);
  expect(new Set(squadre.map((q) => q.fm)).size).toBeGreaterThan(1);
  for (const q of squadre) expect(q.fm).toBe(attese.get(q.id) ?? 0);

  const [una] = await caricaSquadre(db, [squadre[2]!.id]);
  expect(una).toEqual(squadre[2]);
});

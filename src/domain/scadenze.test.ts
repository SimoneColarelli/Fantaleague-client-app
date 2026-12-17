import { describe, expect, it } from 'vitest';
import { scadeNellaStagione } from './scadenze';

describe('contratti in scadenza nella stagione', () => {
  it('nella 2026-27 scadono i contratti del 2027', () => {
    expect(scadeNellaStagione('2027-06-30', '2026-09-07')).toBe(true);
    expect(scadeNellaStagione('2027-06-30', '2027-06-30')).toBe(true);
    expect(scadeNellaStagione('2028-06-30', '2027-01-15')).toBe(false);
  });

  it('dal 1° luglio si guarda la stagione nuova', () => {
    expect(scadeNellaStagione('2028-06-30', '2027-07-01')).toBe(true);
    expect(scadeNellaStagione('2029-06-30', '2027-07-01')).toBe(false);
  });
});

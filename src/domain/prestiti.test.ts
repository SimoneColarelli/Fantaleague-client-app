import { describe, expect, it } from 'vitest';
import { verificaFinePrestito } from './prestiti';

const prestito = { fantasquadraId: 2, dataInizio: '2026-12-01', dataFine: '2027-01-31' };
const verifica = (data: string, oggi = '2026-12-15') => verificaFinePrestito({ nome: 'Woltemade', prestito, data, oggi });

describe('fine anticipata di un prestito', () => {
  it('vale da inizio prestito a oggi', () => {
    expect(verifica('2026-12-15')).toEqual([]);
    expect(verifica('2026-12-01')).toEqual([]);
  });

  it('non prima dell’inizio, non nel futuro, non a prestito già finito', () => {
    expect(verifica('2026-11-30')).toEqual(['Il prestito di Woltemade è iniziato il 01/12/2026: non può finire prima.']);
    expect(verifica('2026-12-16')).toEqual(["La data dell'operazione non può essere futura."]);
    expect(verifica('2027-02-01', '2027-02-10')).toEqual(['Il prestito di Woltemade è già finito il 31/01/2027.']);
    expect(verifica('31/12/2026')).toEqual(["La data dell'operazione non è valida."]);
  });
});

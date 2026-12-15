import { describe, expect, it } from 'vitest';
import { validaParametri } from './parametri';
import { PARAMETRI_PREDEFINITI } from './tipi';

describe('validaParametri', () => {
  it('accetta i parametri del regolamento', () => {
    expect(validaParametri(PARAMETRI_PREDEFINITI)).toEqual([]);
  });

  it('rifiuta valori non interi o negativi', () => {
    expect(validaParametri({ ...PARAMETRI_PREDEFINITI, maxRosa: 2.5, minPortieri: -1 })).toEqual([
      'Massimo in rosa: serve un numero intero non negativo.',
      'Minimo portieri: serve un numero intero non negativo.',
    ]);
  });

  it('rifiuta minimi sopra i massimi e convocati più della rosa', () => {
    expect(
      validaParametri({ ...PARAMETRI_PREDEFINITI, minRosa: 36, maxConvocati: 36, minConvocati: 37, minPortieri: 38 }),
    ).toEqual([
      'Il minimo in rosa non può superare il massimo.',
      'Il minimo dei convocati non può superare il massimo.',
      'I convocati non possono essere più della rosa.',
      'I portieri minimi non possono superare i convocati minimi.',
    ]);
  });
});

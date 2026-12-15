import { describe, expect, it } from 'vitest';
import { conSegno, data, decimale, istante, numero, percentualeConSegno, plurale } from './formato';

describe('formato', () => {
  it('numeri all\'italiana, con segno vero e zero senza segno', () => {
    expect(numero(1000)).toBe('1000');
    expect(numero(12500)).toBe('12.500');
    expect(decimale(24.5)).toBe('24,5');
    expect(conSegno(3)).toBe('+3');
    expect(conSegno(-2)).toBe('−2');
    expect(conSegno(0)).toBe('0');
  });

  it('percentuali con una cifra decimale', () => {
    expect(percentualeConSegno(312.2448)).toBe('+312,2%');
    expect(percentualeConSegno(-100)).toBe('−100,0%');
    expect(percentualeConSegno(0.04)).toBe('0,0%');
  });

  it('date e istanti nel fuso di Roma', () => {
    expect(data('2026-09-07')).toBe('07/09/2026');
    const adesso = Date.parse('2026-12-14T20:30:00Z');
    expect(istante(Date.parse('2026-12-14T20:08:00Z'), adesso)).toBe('oggi alle 21:08');
    expect(istante(Date.parse('2026-12-13T08:15:00Z'), adesso)).toBe('ieri alle 09:15');
    expect(istante(Date.parse('2026-12-10T20:08:00Z'), adesso)).toBe('il 10/12 alle 21:08');
  });

  it('plurali', () => {
    expect(plurale(1, 'giocatore', 'giocatori')).toBe('1 giocatore');
    expect(plurale(35, 'giocatore', 'giocatori')).toBe('35 giocatori');
  });
});

import { describe, expect, it } from 'vitest';
import {
  aggiungiAnni,
  aggiungiGiorni,
  dataNelFuso,
  formattaData,
  isAcquistoEstivo,
  isDataValida,
  scadenzaContratto,
  stagioneDi,
  verificaDataOperazione,
} from './date';

describe('stagione', () => {
  it('inizia il 1° luglio', () => {
    expect(stagioneDi('2026-09-07')).toBe('2026-27');
    expect(stagioneDi('2027-01-15')).toBe('2026-27');
    expect(stagioneDi('2027-06-30')).toBe('2026-27');
    expect(stagioneDi('2027-07-01')).toBe('2027-28');
    expect(stagioneDi('2099-08-01')).toBe('2099-00');
  });
});

describe('scadenza dei contratti', () => {
  it('acquisto tra agosto e dicembre: 30/06 dell\'anno + 4', () => {
    expect(scadenzaContratto('2026-09-07')).toBe('2030-06-30');
    expect(scadenzaContratto('2026-08-01')).toBe('2030-06-30');
    expect(scadenzaContratto('2026-12-31')).toBe('2030-06-30');
  });

  it('acquisto tra gennaio e febbraio: 30/06 dell\'anno + 3', () => {
    expect(scadenzaContratto('2027-01-20')).toBe('2030-06-30');
    expect(scadenzaContratto('2027-02-28')).toBe('2030-06-30');
  });

  it('mesi non coperti: luglio come agosto, marzo–giugno come gennaio', () => {
    expect(scadenzaContratto('2026-07-15')).toBe('2030-06-30');
    expect(scadenzaContratto('2027-03-10')).toBe('2030-06-30');
    expect(scadenzaContratto('2027-06-30')).toBe('2030-06-30');
  });

  it('distingue gli acquisti estivi per il costo del prolungamento', () => {
    expect(isAcquistoEstivo('2026-09-07')).toBe(true);
    expect(isAcquistoEstivo('2027-01-20')).toBe(false);
  });
});

describe('utilità sulle date', () => {
  it('riconosce solo date reali in formato ISO', () => {
    expect(isDataValida('2026-09-07')).toBe(true);
    expect(isDataValida('2028-02-29')).toBe(true);
    expect(isDataValida('2027-02-29')).toBe(false);
    expect(isDataValida('2026-13-01')).toBe(false);
    expect(isDataValida('07/09/2026')).toBe(false);
    expect(isDataValida(20260907)).toBe(false);
  });

  it('aggiunge anni e giorni', () => {
    expect(aggiungiAnni('2030-06-30', 1)).toBe('2031-06-30');
    expect(aggiungiAnni('2028-02-29', 1)).toBe('2029-02-28');
    expect(aggiungiGiorni('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('ricava la data di oggi nel fuso di Roma', () => {
    // 23:30 UTC del 31/12 è già l'1/1 a Roma (UTC+1).
    expect(dataNelFuso(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
    // 21:30 UTC del 30/06 è 23:30 a Roma (ora legale, UTC+2).
    expect(dataNelFuso(new Date('2027-06-30T21:30:00Z'))).toBe('2027-06-30');
  });

  it('formatta le date in italiano', () => {
    expect(formattaData('2030-06-30')).toBe('30/06/2030');
  });

  it('non accetta operazioni con data futura', () => {
    expect(verificaDataOperazione('2026-12-14', '2026-12-14')).toEqual([]);
    expect(verificaDataOperazione('2026-12-15', '2026-12-14')).toEqual([
      "La data dell'operazione non può essere futura.",
    ]);
    expect(verificaDataOperazione('ieri', '2026-12-14')).toEqual(["La data dell'operazione non è valida."]);
  });
});

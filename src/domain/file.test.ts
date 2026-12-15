import { describe, expect, it } from 'vitest';
import { chiaveSquadra, generaExportLeghe, leggiFileLeghe, normalizzaNomeSquadra } from './fileLeghe';
import { leggiListone } from './listone';
import { leggiFoglio, leggiTesto } from './test/datiReali';

describe('listone (file 1)', () => {
  it('legge il foglio «Tutti» reale', async () => {
    const { giocatori, errori } = leggiListone(await leggiFoglio('listone.xlsx', 'Tutti'));
    expect(errori).toEqual([]);
    expect(giocatori).toHaveLength(536);
    expect(giocatori[0]).toEqual({
      idFantacalcio: 5841,
      nome: 'Svilar',
      ruolo: 'P',
      ruoli: ['Por'],
      squadraSerieA: 'Roma',
      quotazione: 19,
    });
    expect(new Set(giocatori.map((g) => g.ruolo))).toEqual(new Set(['P', 'D', 'C', 'A']));
    expect(giocatori.every((g) => Number.isInteger(g.quotazione) && g.quotazione >= 1)).toBe(true);
    // I nomi con spazi finali vengono ripuliti.
    expect(giocatori.some((g) => g.nome === 'Fini')).toBe(true);
  });

  it('trova le colonne per nome e segnala le righe non valide', () => {
    const righe = [
      ['Titolo'],
      ['Nome', 'Id', 'Qt.A M', 'R', 'RM', 'Squadra'],
      ['Rossi', 10, 0, 'C', 'M;C', 'Inter'],
      [null, null, null, null, null, null],
      ['Bianchi', 11, '', 'X', 'E', 'Milan'],
      ['Verdi', 10, 5, 'D', 'Dc', 'Roma'],
    ];
    const { giocatori, errori } = leggiListone(righe);
    expect(giocatori).toEqual([
      { idFantacalcio: 10, nome: 'Rossi', ruolo: 'C', ruoli: ['M', 'C'], squadraSerieA: 'Inter', quotazione: 1 },
    ]);
    expect(errori).toEqual(['Riga 5: ruolo non valido «X».', "L'id 10 compare due volte (righe 3 e 6)."]);
  });

  it('rifiuta un file senza le intestazioni attese', () => {
    expect(leggiListone([['a', 'b'], [1, 2]]).errori).toEqual([
      'Intestazioni non trovate: servono le colonne Id, R, RM, Nome, Squadra e Qt.A M.',
    ]);
  });
});

describe('file di Leghe (file 2)', () => {
  it('legge l\'export reale post asta, con il separatore anche in fondo', () => {
    const { righe, errori } = leggiFileLeghe(leggiTesto('file rose inizio stagione post asta 26-27.csv'));
    expect(errori).toEqual([]);
    expect(righe).toHaveLength(280);
    expect(righe[0]).toEqual({ riga: 2, squadra: 'Zarro Team', idFantacalcio: 6248, valore: 2 });
    const perSquadra = new Map<string, number>();
    for (const r of righe) perSquadra.set(r.squadra, (perSquadra.get(r.squadra) ?? 0) + 1);
    expect([...perSquadra.keys()].sort()).toEqual(
      ['Bayern Muten', 'Delorian FC', 'JOGA BENITO', 'Real Marcuccio', 'Sleal Madrid', 'Zarro Team', 'curatta', 'young girls'].sort(),
    );
    expect([...perSquadra.values()].every((n) => n === 35)).toBe(true);
  });

  it('normalizza gli spazi nei nomi squadra (rose.csv ha «Zarro Team »)', () => {
    const { righe, errori } = leggiFileLeghe(leggiTesto('rose.csv'));
    expect(errori).toEqual([]);
    expect(righe).toHaveLength(240);
    expect(righe[0]!.squadra).toBe('Zarro Team');
    expect(normalizzaNomeSquadra('  U.S.   Cremonegre ')).toBe('U.S. Cremonegre');
    expect(chiaveSquadra(' DeLorean FC')).toBe(chiaveSquadra('delorean fc'));
  });

  it('segnala le righe malformate', () => {
    const { righe, errori } = leggiFileLeghe('$,$,$\nSquadra,12,3\nSquadra,abc,3\nSquadra,13\n,14,2\nSquadra,15,-1\n');
    expect(righe).toEqual([{ riga: 2, squadra: 'Squadra', idFantacalcio: 12, valore: 3 }]);
    expect(errori).toEqual([
      'Riga 3: id non valido «abc».',
      'Riga 4: servono tre valori separati da virgola (squadra, id, valore).',
      'Riga 5: nome della squadra mancante.',
      'Riga 6: valore non valido «-1».',
    ]);
    expect(leggiFileLeghe('$,$,$\r\n').errori).toEqual(['Il file non contiene giocatori.']);
  });

  it('l\'export per Leghe si rilegge uguale ed esclude chi è fuori Serie A', () => {
    const squadre = [
      { id: 1, nome: 'Zarro Team', nomeLeghe: null },
      { id: 8, nome: 'U.S. Cremonegre', nomeLeghe: 'curatta' },
    ];
    const contratti = [
      { fantasquadraId: 8, idFantacalcio: 100, nome: 'Kessié', prezzo: 35, inSerieA: true },
      { fantasquadraId: 1, idFantacalcio: 200, nome: 'Santos A.', prezzo: 2, inSerieA: true },
      { fantasquadraId: 1, idFantacalcio: 300, nome: 'Ceduto', prezzo: 9, inSerieA: false },
    ];
    const { contenuto, esclusi } = generaExportLeghe(squadre, contratti);
    expect(contenuto).toBe('$,$,$\r\nZarro Team,200,2\r\n$,$,$\r\ncuratta,100,35\r\n');
    expect(esclusi.map((c) => c.nome)).toEqual(['Ceduto']);
    expect(leggiFileLeghe(contenuto).righe.map((r) => [r.squadra, r.idFantacalcio, r.valore])).toEqual([
      ['Zarro Team', 200, 2],
      ['curatta', 100, 35],
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { FASCE_PREDEFINITE } from '../domain/fasce';
import { PARAMETRI_PREDEFINITI, type Ruolo } from '../domain/tipi';
import type { CambioConvocatoApi, ContrattoApi, DatiApi, PrestitoApi } from './api';
import { vistaLega } from './lega';

const OGGI = '2026-12-14';

function contratto(
  id: number,
  nome: string,
  ruolo: Ruolo,
  fantasquadraId: number,
  valore: number,
  opzioni: { convocato?: boolean; inSerieA?: boolean; prestito?: PrestitoApi } = {},
): ContrattoApi {
  return {
    id,
    giocatore: {
      id,
      idFantacalcio: 5000 + id,
      nome,
      ruoli: [],
      ruolo,
      squadraSerieA: 'Inter',
      inSerieA: opzioni.inSerieA ?? true,
    },
    fantasquadraId,
    dataAcquisto: '2026-09-07',
    prezzoAcquisto: valore,
    fascia: 1,
    quotazione: 10,
    dq: 0,
    valoreSvincolo: valore,
    scadenza: '2030-06-30',
    prolungato: false,
    prolungabile: true,
    convocato: opzioni.convocato ?? false,
    prestito: opzioni.prestito ?? null,
  };
}

function dati(tipo: 'mercato' | 'non_mercato' = 'non_mercato'): DatiApi {
  return {
    versione: 7,
    periodo: { id: 1, tipo, inizio: '2026-09-08T10:00:00.000Z' },
    parametri: PARAMETRI_PREDEFINITI,
    fasce: [...FASCE_PREDEFINITE],
    fantasquadre: [
      { id: 2, nome: 'Beta', fm: 50, campionati: 0, coppe: 0, supercoppe: 0, attiva: true },
      { id: 1, nome: 'Alfa', fm: 100, campionati: 1, coppe: 0, supercoppe: 0, attiva: true },
      { id: 3, nome: 'Gamma', fm: 0, campionati: 0, coppe: 0, supercoppe: 0, attiva: false },
    ],
    contratti: [
      contratto(1, 'Portiere Uno', 'P', 1, 20, { convocato: true }),
      contratto(2, 'Difensore', 'D', 1, 30),
      contratto(3, 'Attaccante', 'A', 1, 50, { convocato: true, inSerieA: false }),
      // Prestato da Alfa a Beta, prestito in corso: convocato nella lista di Beta.
      contratto(4, 'Centrocampista', 'C', 1, 40, {
        convocato: true,
        prestito: { id: 1, fantasquadraId: 2, dataInizio: '2026-12-01', dataFine: '2027-06-30' },
      }),
      // Prestito da Beta ad Alfa finito per data ma ancora aperto: torna a Beta, non convocato.
      contratto(5, 'Prestito finito', 'C', 2, 15, {
        convocato: true,
        prestito: { id: 2, fantasquadraId: 1, dataInizio: '2026-09-10', dataFine: '2026-12-01' },
      }),
      contratto(6, 'Portiere Due', 'P', 2, 10, { convocato: true }),
    ],
    cambiConvocati: [
      { ...CAMBIO, id: 2, azione: 'entrata', conteggiato: true },
      { ...CAMBIO, id: 1, azione: 'uscita', conteggiato: false },
    ],
  };
}

const CAMBIO: Omit<CambioConvocatoApi, 'id' | 'azione' | 'conteggiato'> = {
  fantasquadraId: 2,
  giocatoreId: 6,
  nome: 'Portiere Due',
  ruolo: 'P',
  ruoli: ['Por'],
  il: '2026-12-10T20:00:00.000Z',
};

describe('vistaLega', () => {
  it('stato di ogni giocatore e lista in cui sta oggi', () => {
    const v = vistaLega(dati(), OGGI);
    const perNome = new Map(v.giocatori.map((g) => [g.contratto.giocatore.nome, g]));
    expect(perNome.get('Portiere Uno')).toMatchObject({ listaId: 1, inPrestito: false, stato: 'convocato' });
    expect(perNome.get('Difensore')).toMatchObject({ listaId: 1, stato: 'non_convocato' });
    expect(perNome.get('Attaccante')).toMatchObject({ listaId: 1, stato: 'fuori_serie_a' });
    expect(perNome.get('Centrocampista')).toMatchObject({ listaId: 2, inPrestito: true, stato: 'convocato' });
    expect(perNome.get('Prestito finito')).toMatchObject({ listaId: 2, inPrestito: false, stato: 'non_convocato' });
  });

  it('squadre attive in ordine di id, con lista per ruolo e valore e i prestati altrove', () => {
    const v = vistaLega(dati(), OGGI);
    expect(v.squadre.map((q) => q.squadra.nome)).toEqual(['Alfa', 'Beta']);
    const [alfa, beta] = v.squadre;
    expect(alfa!.lista.map((g) => g.contratto.giocatore.nome)).toEqual(['Portiere Uno', 'Difensore', 'Attaccante']);
    expect(alfa!.prestatiAltrove.map((g) => g.contratto.giocatore.nome)).toEqual(['Centrocampista']);
    expect(beta!.lista.map((g) => g.contratto.giocatore.nome)).toEqual([
      'Portiere Due',
      'Centrocampista',
      'Prestito finito',
    ]);
    expect(beta!.prestatiAltrove).toEqual([]);
    expect(v.nomi.get(3)).toBe('Gamma');
  });

  it('rosa, convocati, valori e scostamenti dalla media delle squadre attive', () => {
    const [alfa, beta] = vistaLega(dati(), OGGI).squadre;
    expect(alfa!.riepilogo).toMatchObject({ rosa: 2, convocati: 1, portieriRosa: 1, valoreRosa: 140 });
    expect(beta!.riepilogo).toMatchObject({ rosa: 3, convocati: 2, valoreRosa: 25 });
    expect(alfa!.valori).toEqual({ fm: 100, valoreRosa: 140, patrimonio: 240 });
    const v = vistaLega(dati(), OGGI);
    expect(v.medie).toEqual({ fm: 75, valoreRosa: 82.5, patrimonio: 157.5 });
    expect(alfa!.scostamenti.fm).toBeCloseTo(33.333, 3);
    expect(beta!.scostamenti.fm).toBeCloseTo(-33.333, 3);
  });

  it('avvisi solo fuori dal mercato; cambi del periodo per squadra', () => {
    const chiuso = vistaLega(dati('non_mercato'), OGGI);
    expect(chiuso.mercatoAperto).toBe(false);
    expect(chiuso.squadre[0]!.avvisi).toContain('Rosa sotto il minimo: 2 giocatori su 23.');
    expect(chiuso.squadre.map((q) => q.cambiUsati)).toEqual([0, 1]);
    expect(chiuso.squadre.map((q) => q.cambi.map((c) => c.id))).toEqual([[], [2, 1]]);

    const aperto = vistaLega(dati('mercato'), OGGI);
    expect(aperto.mercatoAperto).toBe(true);
    expect(aperto.squadre.every((q) => q.avvisi.length === 0)).toBe(true);
  });
});

export interface DatiSquadraLega {
  id: number;
  fm: number;
  valoreRosa: number;
}

export interface Valori {
  fm: number;
  valoreRosa: number;
  patrimonio: number;
}

export interface StatisticheSquadra {
  id: number;
  valori: Valori;
  /** Scostamento percentuale dalla media di lega: (valore − media) / media × 100. */
  scostamenti: Valori;
}

export interface StatisticheLega {
  medie: Valori;
  squadre: StatisticheSquadra[];
}

/** Scostamento percentuale dalla media; 0 se la media è 0. */
export function scostamento(valore: number, media: number): number {
  return media === 0 ? 0 : ((valore - media) / media) * 100;
}

/**
 * Medie e scostamenti (§5.15): patrimonio = FM + valore rosa; le medie sono
 * su tutte le squadre attive, compresa quella mostrata.
 */
export function statisticheLega(squadre: readonly DatiSquadraLega[]): StatisticheLega {
  const valori = squadre.map((s) => ({
    id: s.id,
    valori: { fm: s.fm, valoreRosa: s.valoreRosa, patrimonio: s.fm + s.valoreRosa },
  }));
  const n = valori.length;
  const media = (chiave: keyof Valori) =>
    n === 0 ? 0 : valori.reduce((t, s) => t + s.valori[chiave], 0) / n;
  const medie: Valori = { fm: media('fm'), valoreRosa: media('valoreRosa'), patrimonio: media('patrimonio') };

  return {
    medie,
    squadre: valori.map((s) => ({
      ...s,
      scostamenti: {
        fm: scostamento(s.valori.fm, medie.fm),
        valoreRosa: scostamento(s.valori.valoreRosa, medie.valoreRosa),
        patrimonio: scostamento(s.valori.patrimonio, medie.patrimonio),
      },
    })),
  };
}

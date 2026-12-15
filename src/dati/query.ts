import { queryOptions } from '@tanstack/react-query';
import type { DatiApi, RegolamentoApi, StoricoGiocatoreApi } from '../shared/api';
import { leggiJson } from './api';

export const chiavi = {
  dati: ['dati'] as const,
  regolamento: ['regolamento'] as const,
  storico: (giocatoreId: number) => ['storico', giocatoreId] as const,
};

export const queryDati = queryOptions({
  queryKey: chiavi.dati,
  queryFn: () => leggiJson<DatiApi>('/api/dati'),
});

export const queryRegolamento = queryOptions({
  queryKey: chiavi.regolamento,
  queryFn: () => leggiJson<RegolamentoApi>('/api/regolamento'),
});

export function queryStorico(giocatoreId: number) {
  return queryOptions({
    queryKey: chiavi.storico(giocatoreId),
    queryFn: () => leggiJson<StoricoGiocatoreApi>(`/api/giocatori/${giocatoreId}/storico`),
  });
}

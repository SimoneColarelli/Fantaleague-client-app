import { queryOptions } from '@tanstack/react-query';
import type { DatiApi, OperazioneApi, OperazioniApi, RegolamentoApi, StoricoGiocatoreApi } from '../shared/api';
import { leggiJson } from './api';

export const chiavi = {
  dati: ['dati'] as const,
  regolamento: ['regolamento'] as const,
  storico: (giocatoreId: number) => ['storico', giocatoreId] as const,
  /** Senza stagione: la più recente con operazioni. */
  operazioni: (stagione: string | null) => ['operazioni', stagione ?? 'ultima'] as const,
  operazione: (id: number) => ['operazione', id] as const,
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

export function queryOperazioni(stagione: string | null) {
  return queryOptions({
    queryKey: chiavi.operazioni(stagione),
    queryFn: () =>
      leggiJson<OperazioniApi>(stagione ? `/api/operazioni?stagione=${encodeURIComponent(stagione)}` : '/api/operazioni'),
  });
}

export function queryOperazione(id: number) {
  return queryOptions({
    queryKey: chiavi.operazione(id),
    queryFn: () => leggiJson<OperazioneApi>(`/api/operazioni/${id}`),
  });
}

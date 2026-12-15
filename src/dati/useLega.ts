import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { dataNelFuso } from '../domain/date';
import { vistaLega } from '../shared/lega';
import { queryDati } from './query';

/** Dati della lega (copia locale o API) e vista calcolata per la data di oggi. */
export function useLega() {
  const query = useQuery(queryDati);
  const oggi = dataNelFuso(new Date());
  const lega = useMemo(() => (query.data ? vistaLega(query.data, oggi) : undefined), [query.data, oggi]);
  return { query, lega };
}

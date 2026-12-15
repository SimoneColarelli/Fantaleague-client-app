import { useQuery } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { messaggioErrore } from '../dati/api';
import { dataNelFuso } from '../domain/date';
import type { DatiAdminApi } from '../shared/admin';
import { vistaLega, type VistaLega } from '../shared/lega';
import { BloccoErrore, Barra } from '../ui/comuni';
import { queryDatiAdmin } from './api';

/** Dati della lega letti dal database, con la vista calcolata per oggi. */
export function useDatiAdmin() {
  const query = useQuery(queryDatiAdmin);
  const oggi = dataNelFuso(new Date());
  const lega = useMemo(() => (query.data ? vistaLega(query.data, oggi) : undefined), [query.data, oggi]);
  return { query, lega, oggi };
}

/** Mostra i figli solo quando i dati admin ci sono; intanto lo scheletro o l'errore. */
export function ConDatiAdmin({ children }: { children: (lega: VistaLega, dati: DatiAdminApi) => ReactNode }) {
  const { query, lega } = useDatiAdmin();
  if (query.isError && !query.data) {
    return <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => query.refetch()} />;
  }
  if (!lega || !query.data) {
    return (
      <div aria-busy="true" aria-label="Caricamento" className="space-y-3">
        <Barra className="h-24 rounded-2xl" />
        <Barra className="h-40 rounded-2xl" />
      </div>
    );
  }
  return <>{children(lega, query.data)}</>;
}

const dataOra = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Rome',
});
const soloData = new Intl.DateTimeFormat('it-IT', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Europe/Rome',
});

/** Istante del database → "15 dic 2026, 11:00". */
export function istante(iso: string): string {
  return dataOra.format(new Date(iso));
}

/** Istante del database → "15 dicembre 2026". */
export function giorno(iso: string): string {
  return soloData.format(new Date(iso));
}

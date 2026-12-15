import { dehydrate, hydrate, QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { queryClient } from './client';
import { chiavi } from './query';

const attendi = (ms: number) => new Promise((risolvi) => setTimeout(risolvi, ms));

describe('cache dei dati', () => {
  it('i dati ripresi dalla copia locale restano in memoria e non si riscaricano', async () => {
    const origine = new QueryClient();
    origine.setQueryData(chiavi.dati, { versione: 1 });
    const copiaLocale = dehydrate(origine);
    origine.clear();

    // Come all'avvio dell'app: client con le opzioni vere, dati ripresi dalla copia locale.
    const client = new QueryClient({ defaultOptions: queryClient.getDefaultOptions() });
    hydrate(client, copiaLocale);
    await attendi(20);
    expect(client.getQueryData(chiavi.dati)).toEqual({ versione: 1 });

    // La pagina che si monta dopo il ripristino non deve riscaricare.
    const queryFn = vi.fn();
    const osservatore = new QueryObserver(client, { queryKey: chiavi.dati, queryFn });
    const smetti = osservatore.subscribe(() => {});
    await attendi(20);
    expect(queryFn).not.toHaveBeenCalled();
    expect(osservatore.getCurrentResult().data).toEqual({ versione: 1 });

    smetti();
    client.clear();
  });
});

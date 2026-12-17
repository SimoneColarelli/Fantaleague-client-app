import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { opzioniPersistenza, queryClient } from './dati/client';
import { avviaControlloAutomatico, controllaVersione } from './dati/versione';
import './index.css';
import { router } from './router';

// Dopo aver ripreso i dati locali (o se non ci sono), controlla la versione sul server.
const controllaSubito = () => void controllaVersione(queryClient, true);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={opzioniPersistenza}
      onSuccess={controllaSubito}
      onError={controllaSubito}
    >
      <RouterProvider router={router} />
    </PersistQueryClientProvider>
  </StrictMode>,
);

avviaControlloAutomatico(queryClient);

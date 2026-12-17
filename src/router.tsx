import { createBrowserRouter } from 'react-router';
import { Fantasquadre } from './public/Fantasquadre';
import { Giocatori } from './public/Giocatori';
import { Operazioni } from './public/Operazioni';
import { Simulatori } from './public/Simulatori';
import { ErroreRotta } from './ui/ErroreRotta';
import { Layout } from './ui/Layout';

/** Mostrato per un istante se la prima pagina aperta è caricata su richiesta. */
function CaricamentoIniziale() {
  return <div aria-busy="true" aria-label="Caricamento" className="min-h-dvh" />;
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    errorElement: <ErroreRotta />,
    HydrateFallback: CaricamentoIniziale,
    children: [
      { index: true, element: <Fantasquadre /> },
      { path: 'giocatori', element: <Giocatori /> },
      { path: 'operazioni', element: <Operazioni /> },
      { path: 'simulatori', element: <Simulatori /> },
      {
        // Il lettore del regolamento (markdown) si scarica solo quando serve.
        path: 'regolamento',
        lazy: async () => ({ Component: (await import('./public/Regolamento')).Regolamento }),
      },
    ],
  },
  {
    // L'area admin è un bundle separato, scaricato solo quando serve.
    path: '/admin/*',
    errorElement: <ErroreRotta />,
    HydrateFallback: CaricamentoIniziale,
    lazy: async () => ({ Component: (await import('./admin/Admin')).Admin }),
  },
]);

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import { BloccoErrore } from '../ui/comuni';
import { PosizioneScroll } from '../ui/scroll';
import { IconaCasa, IconaEsci, IconaGiocatori, IconaImpostazioni, IconaIndietro, IconaMercato } from '../ui/Icone';
import { Logotipo, MarchioCompleto, Pittogramma } from '../ui/Marchio';
import { chiaviAdmin, inviaJson, querySessione } from './api';
import { CLASSE_CAMPO, MessaggioErrore, Pulsante } from './componenti';
import { Home } from './Home';

const Rose = lazy(() => import('./Rose').then((m) => ({ default: m.Rose })));
const Mercato = lazy(() => import('./Mercato').then((m) => ({ default: m.Mercato })));
const Impostazioni = lazy(() => import('./Impostazioni').then((m) => ({ default: m.Impostazioni })));

const VOCI = [
  { a: '/admin', etichetta: 'Home', Icona: IconaCasa },
  { a: '/admin/rose', etichetta: 'Rose', Icona: IconaGiocatori },
  { a: '/admin/mercato', etichetta: 'Mercato', Icona: IconaMercato },
  {
    a: '/admin/impostazioni',
    etichetta: 'Impostazioni',
    Icona: IconaImpostazioni,
  },
] as const;

/** Area admin: bundle separato, caricato solo su /admin. */
export function Admin() {
  const sessione = useQuery(querySessione);

  if (sessione.isPending) return <div aria-busy="true" aria-label="Caricamento" className="min-h-dvh" />;
  if (sessione.isError) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <BloccoErrore messaggio={messaggioErrore(sessione.error)} onRiprova={() => sessione.refetch()} />
      </main>
    );
  }
  if (!sessione.data.autenticato) return <Accesso />;
  return <LayoutAdmin />;
}

function Accesso() {
  const client = useQueryClient();
  const [password, setPassword] = useState('');
  const accedi = useMutation({
    mutationFn: (pw: string) => inviaJson('POST', '/api/admin/sessione', { password: pw }),
    onSuccess: () => client.invalidateQueries({ queryKey: chiaviAdmin.sessione }),
  });
  const invia = (e: FormEvent) => {
    e.preventDefault();
    if (password) accedi.mutate(password);
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <MarchioCompleto className="w-56" />
      <h1 className="mt-8 text-[22px] leading-7 font-semibold tracking-tight">Area admin</h1>
      <p className="mt-1 text-sm text-secondario">Gestione della Magic Fantalega, riservata al presidente.</p>
      <form onSubmit={invia} className="mt-6 space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-sm text-secondario">Password</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            autoFocus
            className={CLASSE_CAMPO}
          />
        </label>
        <MessaggioErrore errore={accedi.error} />
        <Pulsante type="submit" tono="primario" inCorso={accedi.isPending} disabled={!password} className="w-full">
          Accedi
        </Pulsante>
      </form>
      <Link
        to="/"
        className="mt-8 inline-flex h-11 items-center gap-1.5 self-start text-sm text-secondario hover:text-testo"
      >
        <IconaIndietro className="size-4" />
        Torna al sito
      </Link>
    </main>
  );
}

/**
 * Le operazioni ora stanno nel Mercato: i vecchi indirizzi /admin/operazioni
 * (anche con ?nuova=…) portano alla scheda giusta.
 */
function VersoMercato() {
  const [params] = useSearchParams();
  if (params.get('nuova') === 'aggiornamento') return <Navigate to="/admin/mercato?scheda=aggiornamenti" replace />;
  const query = params.toString();
  return <Navigate to={`/admin/mercato${query ? `?${query}` : ''}`} replace />;
}

function useEsci() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => inviaJson('DELETE', '/api/admin/sessione'),
    onSuccess: async () => {
      client.removeQueries({ queryKey: chiaviAdmin.dati });
      await client.invalidateQueries({ queryKey: chiaviAdmin.sessione });
    },
  });
}

function LayoutAdmin() {
  const esci = useEsci();

  return (
    <div className="min-h-dvh lg:pl-[232px]">
      <PosizioneScroll />
      <header className="sticky top-0 z-20 border-b border-linea bg-fondo pt-[env(safe-area-inset-top)] lg:hidden">
        <div className="flex h-14 items-center gap-2.5 px-4 md:px-6">
          <Link to="/admin" className="flex min-w-0 items-center gap-2.5">
            <Pittogramma className="size-8 flex-none" />
            <span className="truncate text-base font-semibold">Area admin</span>
          </Link>
          <div className="ml-auto flex items-center">
            <Link
              to="/"
              className="flex h-11 items-center rounded-full px-3 text-sm text-secondario transition-colors hover:bg-rialzo hover:text-testo"
            >
              Sito
            </Link>
            <button
              type="button"
              onClick={() => esci.mutate()}
              aria-label="Esci"
              className="grid size-11 place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
            >
              <IconaEsci className="size-[22px]" />
            </button>
          </div>
        </div>
      </header>

      <aside className="fixed inset-y-0 left-0 hidden w-[232px] flex-col border-r border-linea bg-fondo px-3 py-5 lg:flex">
        <Link to="/admin" className="block px-2">
          <Logotipo className="w-48" />
          <span className="mt-3 block text-sm font-semibold">Area admin</span>
        </Link>
        <nav aria-label="Sezioni admin" className="mt-8">
          <ul className="space-y-0.5">
            {VOCI.map(({ a, etichetta, Icona }) => (
              <li key={a}>
                <NavLink
                  to={a}
                  end={a === '/admin'}
                  className={({ isActive }) =>
                    `flex h-9 items-center gap-3 rounded-lg px-2 text-sm transition-colors ${
                      isActive ? 'font-medium text-dato' : 'text-tenue hover:text-secondario'
                    }`
                  }
                >
                  <Icona className="size-[18px]" />
                  {etichetta}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="mt-auto space-y-0.5">
          <Link
            to="/"
            className="flex h-9 items-center gap-3 rounded-lg px-2 text-sm text-tenue transition-colors hover:text-secondario"
          >
            <IconaIndietro className="size-[18px]" />
            Torna al sito
          </Link>
          <button
            type="button"
            onClick={() => esci.mutate()}
            className="flex h-9 w-full items-center gap-3 rounded-lg px-2 text-sm text-tenue transition-colors hover:text-secondario"
          >
            <IconaEsci className="size-[18px]" />
            Esci
          </button>
        </div>
      </aside>

      <main className="px-4 pt-5 pb-28 md:px-6 lg:px-8 lg:pt-8 lg:pb-16">
        <div className="mx-auto max-w-3xl">
          <Suspense fallback={<div aria-busy="true" aria-label="Caricamento" className="min-h-[50dvh]" />}>
            <Routes>
              <Route index element={<Home />} />
              <Route path="rose" element={<Rose />} />
              <Route path="mercato" element={<Mercato />} />
              <Route path="operazioni" element={<VersoMercato />} />
              <Route path="impostazioni/*" element={<Impostazioni />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Routes>
          </Suspense>
        </div>
      </main>

      <nav
        aria-label="Sezioni admin"
        className="fixed inset-x-0 bottom-0 z-20 bg-superficie pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-4 px-3">
          {VOCI.map(({ a, etichetta, Icona }) => (
            <li key={a}>
              <NavLink
                to={a}
                end={a === '/admin'}
                className={({ isActive }) =>
                  `flex h-16 flex-col items-center justify-center gap-1 text-xs transition-colors ${
                    isActive ? 'font-medium text-dato' : 'text-tenue hover:text-secondario'
                  }`
                }
              >
                <Icona className="size-6" />
                {etichetta}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

import { useQuery } from '@tanstack/react-query';
import { Link, NavLink, Outlet } from 'react-router';
import { queryDati } from '../dati/query';
import { dataNelFuso, stagioneDi } from '../domain/date';
import {
  IconaAdmin,
  IconaGiocatori,
  IconaOperazioni,
  IconaRegolamento,
  IconaSimulatori,
  IconaSquadre,
  Marchio,
} from './Icone';
import { PosizioneScroll } from './scroll';

const VOCI = [
  { a: '/', etichetta: 'Fantasquadre', Icona: IconaSquadre },
  { a: '/giocatori', etichetta: 'Giocatori', Icona: IconaGiocatori },
  { a: '/operazioni', etichetta: 'Operazioni', Icona: IconaOperazioni },
  { a: '/simulatori', etichetta: 'Simulatori', Icona: IconaSimulatori },
] as const;

/** Stagione in corso e stato del mercato (dal periodo corrente). */
function Contesto({ aCapo = false }: { aCapo?: boolean }) {
  const { data } = useQuery(queryDati);
  const stagione = stagioneDi(dataNelFuso(new Date()));
  const tipo = data?.periodo?.tipo;
  return (
    <p className={`text-xs text-tenue ${aCapo ? '' : 'truncate'}`}>
      Stagione {stagione}
      {tipo && (
        <>
          {aCapo ? <br /> : ' · '}
          {tipo === 'mercato' ? <span className="text-positivo">Mercato aperto</span> : 'Mercato chiuso'}
        </>
      )}
    </p>
  );
}

export function Layout() {
  return (
    <div className="min-h-dvh lg:pl-[232px]">
      <PosizioneScroll />
      {/* Telefono e tablet: barra in alto e navigazione in basso. */}
      <header className="sticky top-0 z-20 border-b border-linea bg-fondo pt-[env(safe-area-inset-top)] lg:hidden">
        <div className="flex h-14 items-center gap-2.5 px-4 md:px-6">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            <Marchio className="size-7 flex-none" />
            <span className="min-w-0">
              <span className="block truncate text-base leading-5 font-semibold">Magic Fantaleague</span>
              <Contesto />
            </span>
          </Link>
          <div className="ml-auto flex items-center">
            <Link
              to="/regolamento"
              aria-label="Regolamento"
              className="grid size-11 place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
            >
              <IconaRegolamento className="size-[22px]" />
            </Link>
            <Link
              to="/admin"
              aria-label="Area admin"
              className="grid size-11 place-items-center rounded-full text-secondario transition-colors hover:bg-rialzo hover:text-testo active:bg-attivo"
            >
              <IconaAdmin className="size-[22px]" />
            </Link>
          </div>
        </div>
      </header>

      {/* Schermi larghi: barra laterale sul fondo della pagina, divisa da una riga. */}
      <aside className="fixed inset-y-0 left-0 hidden w-[232px] flex-col border-r border-linea bg-fondo px-3 py-5 lg:flex">
        <Link to="/" className="flex items-center gap-2.5 px-2">
          <Marchio className="size-8 flex-none" />
          <span className="min-w-0">
            <span className="block truncate text-base leading-5 font-semibold">Magic Fantaleague</span>
            <Contesto aCapo />
          </span>
        </Link>
        <nav aria-label="Sezioni" className="mt-8">
          <ul className="space-y-0.5">
            {[...VOCI, { a: '/regolamento', etichetta: 'Regolamento', Icona: IconaRegolamento }].map(
              ({ a, etichetta, Icona }) => (
                <li key={a}>
                  <NavLink
                    to={a}
                    end={a === '/'}
                    className={({ isActive }) =>
                      `flex h-9 items-center gap-3 rounded-lg px-2 text-sm transition-colors ${
                        isActive ? 'font-medium text-testo' : 'text-tenue hover:text-secondario'
                      }`
                    }
                  >
                    <Icona className="size-[18px]" />
                    {etichetta}
                  </NavLink>
                </li>
              ),
            )}
          </ul>
        </nav>
        <Link
          to="/admin"
          className="mt-auto flex h-9 items-center gap-3 rounded-lg px-2 text-sm text-tenue transition-colors hover:text-secondario"
        >
          <IconaAdmin className="size-[18px]" />
          Area admin
        </Link>
      </aside>

      <main className="px-4 pt-5 pb-28 md:px-6 lg:px-8 lg:pt-8 lg:pb-16">
        <Outlet />
      </main>

      <nav
        aria-label="Sezioni"
        className="fixed inset-x-0 bottom-0 z-20 border-t border-linea bg-fondo pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-4 px-3">
          {VOCI.map(({ a, etichetta, Icona }) => (
            <li key={a}>
              <NavLink
                to={a}
                end={a === '/'}
                className={({ isActive }) =>
                  `flex h-16 flex-col items-center justify-center gap-1 text-xs transition-colors ${
                    isActive ? 'font-medium text-testo' : 'text-tenue hover:text-secondario'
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

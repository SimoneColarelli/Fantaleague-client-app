import { isRouteErrorResponse, Link, useRouteError } from 'react-router';

export function ErroreRotta() {
  const errore = useRouteError();
  const nonTrovata = isRouteErrorResponse(errore) && errore.status === 404;

  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="text-[22px] font-semibold">{nonTrovata ? 'Pagina non trovata' : 'Qualcosa è andato storto'}</h1>
      <p className="mt-2 text-secondario">
        {nonTrovata ? 'Questo indirizzo non esiste.' : "Riprova tra poco; se il problema resta, avvisa l'admin."}
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex h-10 items-center rounded-full px-5 text-sm font-medium transition bg-primario text-su-primario hover:brightness-110 active:brightness-95"
      >
        Torna alle fantasquadre
      </Link>
    </main>
  );
}

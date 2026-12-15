import { Link } from 'react-router';

/** Area admin: bundle separato, caricato solo su /admin. */
export function Admin() {
  return (
    <main className="mx-auto max-w-md px-4 py-16">
      <h1 className="text-2xl font-semibold tracking-tight">Area admin</h1>
      <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-5">
        <p className="text-slate-300">
          Login, convocati, mercato, operazioni, import e impostazioni della lega.
        </p>
        <p className="mt-3 text-sm text-slate-500">In costruzione: arriva con la fase M2.</p>
      </div>
      <Link to="/" className="mt-6 inline-block text-sm text-blue-400 hover:text-blue-300">
        ← Torna al sito
      </Link>
    </main>
  );
}

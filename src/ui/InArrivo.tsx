import { TitoloPagina } from './comuni';

interface PropsInArrivo {
  titolo: string;
  descrizione: string;
  fase: string;
}

/** Segnaposto per le sezioni non ancora sviluppate. */
export function InArrivo({ titolo, descrizione, fase }: PropsInArrivo) {
  return (
    <div className="space-y-5">
      <TitoloPagina titolo={titolo} />
      <div className="max-w-2xl rounded-2xl border border-dashed border-controllo px-5 py-4">
        <p className="text-testo">{descrizione}</p>
        <p className="mt-2 text-sm text-secondario">In costruzione: arriva con la fase {fase}.</p>
      </div>
    </div>
  );
}

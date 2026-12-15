// Aggiornamento dal file 1 (§5.4): scelta del tipo, lettura del foglio
// «Tutti» nel browser, anteprima con tutte le variazioni e conferma.

import { useState } from 'react';
import type { TipoAggiornamento } from '../domain/aggiornamenti';
import type { ListoneLetto } from '../domain/listone';
import { PERCORSI_AGGIORNAMENTO, type RichiestaAggiornamento } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { numero } from '../ui/formato';
import { IconaGiu } from '../ui/Icone';
import { ErroreScritturaApi } from './api';
import { Campo, CLASSE_CAMPO, MessaggioErrore, Pulsante, SceltaFile } from './componenti';
import { CampoData, Flusso } from './flusso';

const TIPI: { id: TipoAggiornamento; nome: string; descrizione: string }[] = [
  {
    id: 'totale',
    nome: 'Valori: Serie A, ruoli, quotazioni, dq e valori',
    descrizione:
      'Per chi non è in prestito il dq cresce della differenza di quotazione e il valore di svincolo si ricalcola; per chi è in prestito cambia solo la quotazione.',
  },
  {
    id: 'quotazioni',
    nome: 'Quotazioni, Serie A e ruoli',
    descrizione: 'Cambiano la quotazione, la Serie A e i ruoli; dq e valori di svincolo restano fermi.',
  },
  {
    id: 'serie_a',
    nome: 'Serie A e ruoli',
    descrizione:
      'È in Serie A solo chi compare nel foglio «Tutti»; si aggiornano anche i ruoli, mentre quotazioni, dq e valori restano fermi.',
  },
];

const ACCETTA = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function ModuloAggiornamento({ lega }: { lega: VistaLega }) {
  const [tipo, setTipo] = useState<TipoAggiornamento>('totale');
  const [file, setFile] = useState<{ nome: string; letto: ListoneLetto } | null>(null);
  const [inLettura, setInLettura] = useState(false);
  const [data, setData] = useState(lega.oggi);

  const scegli = async (f: File) => {
    setInLettura(true);
    try {
      const { leggiFileListone } = await import('./xlsx');
      setFile({ nome: f.name, letto: await leggiFileListone(f) });
    } catch {
      setFile({ nome: f.name, letto: { giocatori: [], errori: ['Non riesco a leggere il file: riprova.'] } });
    } finally {
      setInLettura(false);
    }
  };

  const letto = file?.letto;
  const richiesta: RichiestaAggiornamento | null =
    letto && letto.errori.length === 0 && letto.giocatori.length > 0 && data
      ? { versione: lega.versione, data, listone: letto.giocatori }
      : null;

  return (
    // Cambiando tipo l'anteprima va rifatta: il modulo riparte da capo.
    <Flusso
      key={tipo}
      percorso={`/api/admin/import/${PERCORSI_AGGIORNAMENTO[tipo]}`}
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra l'aggiornamento"
      testoEsito="Aggiornamento registrato."
      onRegistrata={() => setFile(null)}
    >
      <Campo etichetta="Cosa aggiornare" aiuto={TIPI.find((t) => t.id === tipo)!.descrizione}>
        <span className="relative block">
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoAggiornamento)}
            className={`${CLASSE_CAMPO} appearance-none pr-10`}
          >
            {TIPI.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nome}
              </option>
            ))}
          </select>
          <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
        </span>
      </Campo>

      <div>
        <p className="mb-1.5 text-sm text-secondario">Listone di Fantacalcio.it</p>
        {file && letto ? (
          <div className="space-y-3 rounded-xl bg-rialzo px-4 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{file.nome}</p>
              {letto.errori.length === 0 && (
                <p className="num text-sm text-secondario">
                  {numero(letto.giocatori.length)} giocatori nel foglio «Tutti»
                </p>
              )}
            </div>
            {letto.errori.length > 0 && (
              <MessaggioErrore errore={new ErroreScritturaApi(0, 'Il file non si può usare.', letto.errori)} />
            )}
            <Pulsante tono="piatto" onClick={() => setFile(null)}>
              Cambia file
            </Pulsante>
          </div>
        ) : (
          <>
            <SceltaFile
              accetta={ACCETTA}
              testo={inLettura ? 'Lettura del file…' : 'Scegli il file xlsx'}
              onFile={(f) => void scegli(f)}
              disabilitato={inLettura}
            />
            <p className="mt-1.5 text-xs text-tenue">Si usa il foglio «Tutti»; il foglio «Ceduti» si ignora.</p>
          </>
        )}
      </div>

      <CampoData valore={data} onCambia={setData} lega={lega} />
    </Flusso>
  );
}

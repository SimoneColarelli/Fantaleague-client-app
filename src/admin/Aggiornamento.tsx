// Aggiornamento dal file 1 (§5.4), nella modale del Mercato con l'aspetto
// della card: il listone si legge nel browser (foglio «Tutti»), l'anteprima
// elenca tutte le variazioni e la conferma le registra.

import { useRef, useState, type DragEvent } from 'react';
import type { TipoAggiornamento } from '../domain/aggiornamenti';
import type { ListoneLetto } from '../domain/listone';
import { PERCORSI_AGGIORNAMENTO, type RichiestaAggiornamento } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { numero } from '../ui/formato';
import { IconaCarica, IconaChiudi, IconaListone } from '../ui/Icone';
import { NOMI_TIPI } from '../ui/operazioni';
import { ErroreScritturaApi } from './api';
import type { IdAzione } from './azioni';
import { MessaggioErrore } from './componenti';
import { FlussoModale, NotaModulo } from './modale';

/** I tre aggiornamenti, nell'ordine dei pulsanti della scheda. */
export const TIPI_AGGIORNAMENTO: {
  id: TipoAggiornamento;
  azione: IdAzione;
  etichetta: string;
  titolo: string;
  descrizione: string;
}[] = [
  {
    id: 'totale',
    azione: 'aggiornamento-totale',
    etichetta: 'Totale',
    titolo: NOMI_TIPI.aggiornamento_totale,
    descrizione:
      'Serie A, ruoli, quotazioni, dq e valori. Per chi non è in prestito il dq cresce della differenza di quotazione e il valore di svincolo si ricalcola; per chi è in prestito cambia solo la quotazione.',
  },
  {
    id: 'quotazioni',
    azione: 'aggiornamento-quotazioni',
    etichetta: 'Quotazioni',
    titolo: NOMI_TIPI.aggiornamento_quotazioni,
    descrizione: 'Cambiano la quotazione, la Serie A e i ruoli; dq e valori di svincolo restano fermi.',
  },
  {
    id: 'serie_a',
    azione: 'aggiornamento-listone',
    etichetta: 'In listone',
    titolo: NOMI_TIPI.aggiornamento_serie_a,
    descrizione:
      'È in Serie A solo chi compare nel foglio «Tutti»; si aggiornano anche i ruoli, mentre quotazioni, dq e valori restano fermi.',
  },
];

const ACCETTA = '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

interface FileListone {
  nome: string;
  letto: ListoneLetto;
}

export function ModuloAggiornamento({ tipo, lega }: { tipo: TipoAggiornamento; lega: VistaLega }) {
  const info = TIPI_AGGIORNAMENTO.find((t) => t.id === tipo)!;
  const [file, setFile] = useState<FileListone | null>(null);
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
    <FlussoModale
      azione={info.azione}
      titolo={info.titolo}
      descrizione={info.descrizione}
      data={data}
      onData={setData}
      percorso={`/api/admin/import/${PERCORSI_AGGIORNAMENTO[tipo]}`}
      richiesta={richiesta}
      lega={lega}
      testoConferma="Registra l'aggiornamento"
      testoEsito="Aggiornamento registrato."
    >
      <CampoListone file={file} inLettura={inLettura} onFile={(f) => void scegli(f)} onTogli={() => setFile(null)} />
      <NotaModulo>
        L&apos;anteprima elenca ogni giocatore che cambia. Prima di registrarlo si salva un backup.
      </NotaModulo>
    </FlussoModale>
  );
}

/**
 * Il listone: un riquadro grande da toccare (o su cui trascinare il file dai
 * desktop); scelto il file, la sua riga con il numero di giocatori letti e la
 * × per cambiarlo.
 */
function CampoListone({
  file,
  inLettura,
  onFile,
  onTogli,
}: {
  file: FileListone | null;
  inLettura: boolean;
  onFile: (f: File) => void;
  onTogli: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [sopra, setSopra] = useState(false);
  const errori = file?.letto.errori ?? [];

  const trascina = (e: DragEvent) => {
    e.preventDefault();
    setSopra(e.type === 'dragover');
    if (e.type === 'drop') {
      const f = e.dataTransfer.files[0];
      if (f) onFile(f);
    }
  };

  return (
    <div className="space-y-3">
      <input
        ref={input}
        type="file"
        accept={ACCETTA}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
      {file ? (
        <div className="flex items-center gap-3 rounded-2xl bg-rialzo py-3 pr-2 pl-4">
          <span className="grid size-10 flex-none place-items-center rounded-full bg-op-aggiornamento/15 text-op-aggiornamento">
            <IconaListone className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] leading-5 font-semibold">{file.nome}</p>
            <p className={`num mt-0.5 text-xs ${errori.length > 0 ? 'text-negativo' : 'text-tenue'}`}>
              {errori.length > 0
                ? 'Il file non si può usare'
                : `${numero(file.letto.giocatori.length)} giocatori nel foglio «Tutti»`}
            </p>
          </div>
          <button
            type="button"
            onClick={onTogli}
            aria-label="Togli il file per sceglierne un altro"
            className="grid size-10 flex-none place-items-center rounded-full text-tenue transition-colors hover:bg-attivo hover:text-testo active:bg-controllo"
          >
            <IconaChiudi className="size-5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={inLettura}
          onClick={() => input.current?.click()}
          onDragOver={trascina}
          onDragLeave={() => setSopra(false)}
          onDrop={trascina}
          className={`flex w-full items-center gap-4 rounded-2xl px-4 py-4 text-left transition-colors hover:bg-attivo active:bg-controllo disabled:cursor-wait ${
            sopra ? 'bg-attivo' : 'bg-rialzo'
          }`}
        >
          <span className="grid size-12 flex-none place-items-center rounded-full bg-primario/15 text-primario">
            {inLettura ? (
              <span
                aria-hidden="true"
                className="size-5 animate-spin rounded-full border-2 border-current border-r-transparent"
              />
            ) : (
              <IconaCarica className="size-6" />
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] leading-5 font-semibold">
              {inLettura ? 'Lettura del file…' : 'Scegli il listone'}
            </span>
            <span className="mt-1 block text-xs text-tenue">
              Il file xlsx di Fantacalcio.it: si usa il foglio «Tutti», il foglio «Ceduti» si ignora.
            </span>
          </span>
        </button>
      )}
      {errori.length > 0 && <MessaggioErrore errore={new ErroreScritturaApi(0, 'Il file non si può usare.', errori)} />}
    </div>
  );
}

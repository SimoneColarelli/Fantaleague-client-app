// Aggiornamento dal file 1 (§5.4), nella modale del Mercato con l'aspetto
// della card: il listone si legge nel browser (foglio «Tutti»), l'anteprima
// elenca tutte le variazioni e la conferma le registra.

import { useState } from 'react';
import type { TipoAggiornamento } from '../domain/aggiornamenti';
import type { ListoneLetto } from '../domain/listone';
import { PERCORSI_AGGIORNAMENTO, type RichiestaAggiornamento } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { numero } from '../ui/formato';
import { IconaListone } from '../ui/Icone';
import { NOMI_TIPI } from '../ui/operazioni';
import { ErroreScritturaApi } from './api';
import type { IdAzione } from './azioni';
import { MessaggioErrore, RiquadroFile } from './componenti';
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
  const errori = file?.letto.errori ?? [];
  return (
    <div className="space-y-3">
      <RiquadroFile
        accetta={ACCETTA}
        titolo="Scegli il listone"
        descrizione="Il file xlsx di Fantacalcio.it: si usa il foglio «Tutti», il foglio «Ceduti» si ignora."
        file={
          file && {
            nome: file.nome,
            dettaglio:
              errori.length > 0
                ? 'Il file non si può usare'
                : `${numero(file.letto.giocatori.length)} giocatori nel foglio «Tutti»`,
            errore: errori.length > 0,
          }
        }
        iconaFile={
          <span className="grid size-10 flex-none place-items-center rounded-full bg-op-aggiornamento/15 text-op-aggiornamento">
            <IconaListone className="size-5" />
          </span>
        }
        inLettura={inLettura}
        onFile={onFile}
        onTogli={onTogli}
      />
      {errori.length > 0 && <MessaggioErrore errore={new ErroreScritturaApi(0, 'Il file non si può usare.', errori)} />}
    </div>
  );
}

// Aggiornamento dal file 1 (§5.4), nella modale del Mercato con l'aspetto
// della card: il listone si legge nel browser (foglio «Tutti»), il riepilogo
// elenca tutti i giocatori della lega, prima quelli non trovati nel listone,
// e la conferma registra le variazioni.

import { useState } from 'react';
import type { TipoAggiornamento } from '../domain/aggiornamenti';
import type { ListoneLetto } from '../domain/listone';
import { PERCORSI_AGGIORNAMENTO, type AnteprimaAggiornamentoApi, type RichiestaAggiornamento } from '../shared/admin';
import type { DettagliAggiornamento, RigaOperazioneApi } from '../shared/api';
import type { VistaLega } from '../shared/lega';
import { numero } from '../ui/formato';
import { IconaListone } from '../ui/Icone';
import { NOMI_TIPI, RigheAggiornamento } from '../ui/operazioni';
import { ErroreScritturaApi } from './api';
import type { IdAzione } from './azioni';
import { Avvisi, MessaggioErrore, RiquadroFile } from './componenti';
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
    <FlussoModale<RichiestaAggiornamento, AnteprimaAggiornamentoApi>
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
      testoAnteprima="Riepilogo di tutti i giocatori della lega. Nello storico vanno solo quelli che cambiano."
      anteprima={(a) => <Riepilogo anteprima={a} lega={lega} />}
    >
      <CampoListone file={file} inLettura={inLettura} onFile={(f) => void scegli(f)} onTogli={() => setFile(null)} />
      <NotaModulo>
        Prima di confermare vedi tutti i giocatori della lega, trovati e non trovati nel listone. Quando registri si
        salva un backup.
      </NotaModulo>
    </FlussoModale>
  );
}

const giocatori = (n: number) => (n === 1 ? '1 giocatore' : `${numero(n)} giocatori`);

const esceDallaSerieA = (r: RigaOperazioneApi) => (r.dettagli as DettagliAggiornamento | null)?.inSerieADopo === false;

/**
 * Il riepilogo prima della conferma: gli avvisi, poi in evidenza chi non è nel
 * listone, perché non finisca in fondo a centinaia di righe, e infine tutti i
 * giocatori trovati, anche quelli che restano uguali.
 */
function Riepilogo({ anteprima, lega }: { anteprima: AnteprimaAggiornamentoApi; lega: VistaLega }) {
  const { operazione, confronto } = anteprima;
  const escono = confronto.nonTrovati.filter(esceDallaSerieA);
  const giaFuori = confronto.nonTrovati.filter((r) => !esceDallaSerieA(r));
  // Dei non trovati cambia solo chi esce dalla Serie A: le altre righe da registrare sono dei trovati.
  const cambiano = operazione.numeroRighe - escono.length;
  return (
    <div className="space-y-5" aria-live="polite">
      <Avvisi avvisi={anteprima.avvisi} />
      {confronto.nonTrovati.length === 0 ? (
        <p className="rounded-2xl bg-rialzo px-4 py-3 text-sm text-secondario">
          Non trovati: nessuno. Tutti i giocatori della lega sono nel listone.
        </p>
      ) : (
        <section aria-labelledby="non-trovati" className="space-y-4 rounded-2xl bg-negativo-fondo px-4 py-4">
          <div>
            <h3 id="non-trovati" className="text-base leading-5 font-bold text-negativo">
              Non trovati nel listone
            </h3>
            <p className="mt-1 text-sm text-secondario">
              {escono.length > 0
                ? `${giocatori(escono.length)} ${escono.length === 1 ? 'esce' : 'escono'} dalla Serie A.`
                : 'Nessuno esce ora dalla Serie A.'}
            </p>
          </div>
          {escono.length > 0 && <RigheAggiornamento op={operazione} righe={escono} nomi={lega.nomi} />}
          {giaFuori.length > 0 && (
            <div className="space-y-4">
              <p className="text-sm text-secondario">
                {giaFuori.length === 1
                  ? '1 giocatore era già fuori dalla Serie A e resta così.'
                  : `${giocatori(giaFuori.length)} erano già fuori dalla Serie A e restano così.`}
              </p>
              <RigheAggiornamento op={operazione} righe={giaFuori} nomi={lega.nomi} />
            </div>
          )}
        </section>
      )}
      <section aria-labelledby="trovati" className="space-y-4">
        <div>
          <h3 id="trovati" className="text-base leading-5 font-bold">
            Trovati nel listone
          </h3>
          <p className="mt-1 text-sm text-secondario">
            {giocatori(confronto.trovati.length)},{' '}
            {cambiano === 0 ? 'nessuno cambia' : cambiano === 1 ? '1 cambia' : `${numero(cambiano)} cambiano`}.
          </p>
        </div>
        <RigheAggiornamento op={operazione} righe={confronto.trovati} nomi={lega.nomi} />
      </section>
    </div>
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

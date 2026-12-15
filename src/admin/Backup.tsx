import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router';
import { queryRegolamento } from '../dati/query';
import {
  MAX_CARATTERI_REGOLAMENTO,
  PAROLA_RIPRISTINO,
  type BackupSalvatoApi,
  type EsitoScritturaApi,
} from '../shared/admin';
import { leggiJson } from '../dati/api';
import { numero } from '../ui/formato';
import { chiaviAdmin, inviaJson, useScrittura } from './api';
import { giorno, istante } from './comuni';
import { ConfermaParola, MessaggioErrore, MessaggioEsito, Pulsante, Sezione } from './componenti';

/** Pulsante che apre la scelta di un file (l'input vero resta nascosto). */
function SceltaFile({
  accetta,
  testo,
  onFile,
  disabilitato = false,
}: {
  accetta: string;
  testo: string;
  onFile: (file: File) => void;
  disabilitato?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept={accetta}
        className="sr-only"
        tabIndex={-1}
        onChange={(e: ChangeEvent<HTMLInputElement>) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <Pulsante tono="neutro" disabled={disabilitato} onClick={() => input.current?.click()}>
        {testo}
      </Pulsante>
    </>
  );
}

const kb = (byte: number) => `${numero(Math.max(1, Math.round(byte / 1024)))} KB`;

// ——— Regolamento ———

export function CaricaRegolamento({ versione }: { versione: number }) {
  const attuale = useQuery(queryRegolamento);
  const [file, setFile] = useState<{
    nome: string;
    byte: number;
    markdown: string;
  } | null>(null);
  const [erroreFile, setErroreFile] = useState<string | null>(null);
  const carica = useScrittura((markdown: string) =>
    inviaJson<EsitoScritturaApi>('POST', '/api/admin/regolamento', {
      versione,
      markdown,
    }),
  );

  const scegli = async (f: File) => {
    carica.reset();
    setFile(null);
    setErroreFile(null);
    if (!/\.(md|markdown|txt)$/i.test(f.name)) return setErroreFile('Serve un file .md.');
    const markdown = await f.text();
    if (markdown.trim() === '') return setErroreFile('Il file è vuoto.');
    if (markdown.length > MAX_CARATTERI_REGOLAMENTO) return setErroreFile('Il file è troppo grande.');
    setFile({ nome: f.name, byte: f.size, markdown });
  };

  const titolo = file?.markdown
    .split('\n')
    .find((r) => r.trim() !== '')
    ?.replace(/^#+\s*/, '');

  return (
    <Sezione
      id="regolamento"
      titolo="Regolamento"
      descrizione={
        <>
          {attuale.data?.caricatoIl ? `Versione in uso caricata il ${giorno(attuale.data.caricatoIl)}. ` : ''}
          Carica il file .md aggiornato: le versioni precedenti restano salvate nel database.{' '}
          <Link to="/regolamento" className="text-testo underline underline-offset-2">
            Apri il regolamento
          </Link>
        </>
      }
    >
      <div className="space-y-3">
        {!file && <SceltaFile accetta=".md,.markdown,.txt,text/markdown" testo="Scegli il file" onFile={scegli} />}
        {erroreFile && <p className="text-sm text-negativo">{erroreFile}</p>}
        {file && (
          <div className="space-y-3 rounded-xl bg-rialzo p-4">
            <p className="text-sm">
              <span className="font-medium">{file.nome}</span>
              <span className="text-secondario"> · {kb(file.byte)}</span>
              {titolo && <span className="block text-secondario">Inizia con: {titolo}</span>}
            </p>
            <div className="flex flex-wrap gap-2">
              <Pulsante
                tono="primario"
                inCorso={carica.isPending}
                onClick={() =>
                  carica.mutate(file.markdown, {
                    onSuccess: () => setFile(null),
                  })
                }
              >
                Pubblica il regolamento
              </Pulsante>
              <Pulsante tono="piatto" disabled={carica.isPending} onClick={() => setFile(null)}>
                Annulla
              </Pulsante>
            </div>
          </div>
        )}
        <MessaggioErrore errore={carica.error} />
        <MessaggioEsito esito={carica.data} testo="Regolamento pubblicato." />
      </div>
    </Sezione>
  );
}

// ——— Backup e ripristino ———

interface BackupLetto {
  nome: string;
  creatoIl: string;
  conteggi: { fantasquadre: number; contratti: number; operazioni: number };
  contenuto: unknown;
}

function leggiBackup(nome: string, testo: string): BackupLetto | string {
  let json: unknown;
  try {
    json = JSON.parse(testo);
  } catch {
    return 'Il file non è un JSON valido.';
  }
  const b = json as {
    app?: unknown;
    creatoIl?: unknown;
    tabelle?: Record<string, unknown[]>;
  };
  if (b.app !== 'magic-fantaleague' || typeof b.creatoIl !== 'string' || !b.tabelle) {
    return 'Il file non è un backup di Magic Fantaleague.';
  }
  const conta = (t: string) => (Array.isArray(b.tabelle?.[t]) ? b.tabelle[t].length : 0);
  return {
    nome,
    creatoIl: b.creatoIl,
    conteggi: {
      fantasquadre: conta('fantasquadre'),
      contratti: conta('contratti'),
      operazioni: conta('operazioni'),
    },
    contenuto: json,
  };
}

export function BackupERipristino({ versione }: { versione: number }) {
  const salvati = useQuery({
    queryKey: chiaviAdmin.backupSalvati,
    queryFn: () => leggiJson<BackupSalvatoApi[]>('/api/admin/backup/salvati'),
    staleTime: 0,
    networkMode: 'online',
  });
  const [backup, setBackup] = useState<BackupLetto | null>(null);
  const [erroreFile, setErroreFile] = useState<string | null>(null);
  const ripristina = useScrittura((conferma: string) =>
    inviaJson<EsitoScritturaApi>('POST', '/api/admin/ripristino', {
      versione,
      conferma,
      backup: backup!.contenuto,
    }),
  );

  const scegli = async (f: File) => {
    ripristina.reset();
    setBackup(null);
    setErroreFile(null);
    const letto = leggiBackup(f.name, await f.text());
    if (typeof letto === 'string') setErroreFile(letto);
    else setBackup(letto);
  };

  return (
    <Sezione
      id="backup"
      titolo="Backup"
      descrizione="Un file JSON con tutti i dati della lega. Scaricane uno prima delle modifiche importanti e tienilo da parte."
    >
      <div className="space-y-5">
        <a
          href="/api/admin/backup"
          download
          className="inline-flex h-11 items-center justify-center rounded-full bg-testo px-5 text-sm font-medium text-fondo transition-colors hover:bg-white/85 active:bg-white/75"
        >
          Scarica il backup
        </a>

        <div>
          <h3 className="text-sm font-semibold">Copie automatiche</h3>
          <p className="mt-0.5 text-sm text-secondario">Salvate prima di ogni ripristino; restano le ultime 10.</p>
          {salvati.data && salvati.data.length > 0 ? (
            <ul className="mt-2 divide-y divide-linea rounded-xl bg-rialzo">
              {salvati.data.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-1 pr-1 pl-4">
                  <span className="min-w-0 flex-1 py-2 text-sm">
                    <span className="block truncate">{b.motivo}</span>
                    <span className="block text-xs text-tenue">{istante(b.creatoIl)}</span>
                  </span>
                  <a
                    href={`/api/admin/backup/salvati/${b.id}`}
                    download
                    className="flex h-11 items-center rounded-full px-4 text-sm text-secondario transition-colors hover:bg-attivo hover:text-testo"
                  >
                    Scarica
                  </a>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-tenue">{salvati.isPending ? 'Caricamento…' : 'Nessuna copia per ora.'}</p>
          )}
        </div>

        <div className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold">Ripristino</h3>
            <p className="mt-0.5 text-sm text-secondario">
              Sostituisce tutti i dati con quelli del file. Prima viene salvata una copia automatica di quelli attuali.
            </p>
          </div>
          {!backup && <SceltaFile accetta=".json,application/json" testo="Scegli il backup" onFile={scegli} />}
          {erroreFile && <p className="text-sm text-negativo">{erroreFile}</p>}
          {backup && (
            <ConfermaParola
              parola={PAROLA_RIPRISTINO}
              descrizione={
                <>
                  <p>
                    <span className="font-medium">{backup.nome}</span>, creato il {istante(backup.creatoIl)}:{' '}
                    {backup.conteggi.fantasquadre} fantasquadre, {numero(backup.conteggi.contratti)} contratti,{' '}
                    {numero(backup.conteggi.operazioni)} operazioni.
                  </p>
                  <p className="mt-1 text-secondario">Tutti i dati attuali saranno sostituiti da questi.</p>
                </>
              }
              testoPulsante="Ripristina"
              inCorso={ripristina.isPending}
              onAnnulla={() => setBackup(null)}
              onConferma={(parola) => ripristina.mutate(parola, { onSuccess: () => setBackup(null) })}
            />
          )}
          <MessaggioErrore errore={ripristina.error} />
          <MessaggioEsito esito={ripristina.data} testo="Backup ripristinato." />
        </div>
      </div>
    </Sezione>
  );
}

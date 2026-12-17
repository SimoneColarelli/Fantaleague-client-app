import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { leggiJson } from '../dati/api';
import { queryRegolamento } from '../dati/query';
import {
  MAX_CARATTERI_REGOLAMENTO,
  PAROLA_RIPRISTINO,
  type BackupSalvatoApi,
  type EsitoScritturaApi,
} from '../shared/admin';
import { numero } from '../ui/formato';
import { chiaviAdmin, inviaJson, useScrittura } from './api';
import { Bolla } from './azioni';
import { giorno, istante } from './comuni';
import { ConfermaInPannello, MessaggioErrore, MessaggioEsito, RiquadroFile } from './componenti';
import { Gruppo, PaginaVoce, PillolaSalva, Riquadro, RigaLink } from './voci';

const kb = (byte: number) => `${numero(Math.max(1, Math.round(byte / 1024)))} KB`;

// ——— Regolamento ———

export function PaginaRegolamento({ versione }: { versione: number }) {
  const attuale = useQuery(queryRegolamento);
  const [file, setFile] = useState<{ nome: string; byte: number; markdown: string } | null>(null);
  const [erroreFile, setErroreFile] = useState<string | null>(null);
  const carica = useScrittura((markdown: string) =>
    inviaJson<EsitoScritturaApi>('POST', '/api/admin/regolamento', { versione, markdown }),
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
  const caricatoIl = attuale.data?.caricatoIl;

  return (
    <PaginaVoce
      titolo="Regolamento"
      descrizione="Carica il file .md aggiornato: va subito nella pagina pubblica e le versioni precedenti restano salvate nel database."
    >
      <Gruppo>
        <RigaLink
          a="/regolamento"
          azione="regolamento"
          titolo="Apri il regolamento"
          sottotitolo={
            attuale.isPending
              ? 'Caricamento…'
              : caricatoIl
                ? `Versione in uso caricata il ${giorno(caricatoIl)}`
                : 'Nessuna versione caricata'
          }
        />
      </Gruppo>
      <Riquadro titolo="Nuova versione">
        <RiquadroFile
          accetta=".md,.markdown,.txt,text/markdown"
          titolo="Scegli il file del regolamento"
          descrizione="Un file .md, con i titoli che diventano l'indice."
          file={
            file && {
              nome: file.nome,
              dettaglio: titolo ? `${kb(file.byte)} · inizia con «${titolo}»` : kb(file.byte),
            }
          }
          iconaFile={<Bolla azione="regolamento" />}
          onFile={scegli}
          onTogli={() => {
            carica.reset();
            setFile(null);
          }}
        />
        {erroreFile && <p className="px-1 text-sm text-negativo">{erroreFile}</p>}
      </Riquadro>

      <MessaggioErrore errore={carica.error} />
      <MessaggioEsito esito={carica.data} testo="Regolamento pubblicato." />
      <PillolaSalva
        testo="Pubblica"
        disabled={!file}
        inCorso={carica.isPending}
        onClick={() => file && carica.mutate(file.markdown, { onSuccess: () => setFile(null) })}
      />
    </PaginaVoce>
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

export function PaginaBackup({ versione }: { versione: number }) {
  const salvati = useQuery({
    queryKey: chiaviAdmin.backupSalvati,
    queryFn: () => leggiJson<BackupSalvatoApi[]>('/api/admin/backup/salvati'),
    staleTime: 0,
    networkMode: 'online',
  });
  const [backup, setBackup] = useState<BackupLetto | null>(null);
  const [erroreFile, setErroreFile] = useState<string | null>(null);
  const [conferma, setConferma] = useState(false);
  const ripristina = useScrittura((parola: string) =>
    inviaJson<EsitoScritturaApi>('POST', '/api/admin/ripristino', {
      versione,
      conferma: parola,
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
    <PaginaVoce
      titolo="Backup e ripristino"
      descrizione="Un file JSON con tutti i dati della lega. Scaricane uno prima delle modifiche importanti e tienilo da parte."
    >
      <Gruppo>
        <RigaLink
          scarica
          a="/api/admin/backup"
          azione="backup"
          titolo="Scarica il backup"
          sottotitolo="Tutti i dati di adesso"
        />
      </Gruppo>

      <Gruppo
        titolo="Copie automatiche"
        nota="Salvate prima di ogni aggiornamento dal listone e di ogni ripristino; restano le ultime 10."
      >
        {salvati.data && salvati.data.length > 0 ? (
          salvati.data.map((b) => (
            <RigaLink
              key={b.id}
              scarica
              a={`/api/admin/backup/salvati/${b.id}`}
              titolo={b.motivo}
              sottotitolo={istante(b.creatoIl)}
            />
          ))
        ) : (
          <li className="px-4 py-4 text-sm text-tenue">
            {salvati.isPending ? 'Caricamento…' : 'Nessuna copia per ora.'}
          </li>
        )}
      </Gruppo>

      <Riquadro titolo="Ripristino">
        <p className="px-1 pt-1 text-sm text-secondario">
          Sostituisce tutti i dati con quelli del file. Prima si salva una copia automatica di quelli attuali.
        </p>
        <RiquadroFile
          accetta=".json,application/json"
          titolo="Scegli il backup"
          descrizione="Il file JSON scaricato da qui."
          file={
            backup && {
              nome: backup.nome,
              dettaglio: `Creato il ${istante(backup.creatoIl)} · ${backup.conteggi.fantasquadre} fantasquadre, ${numero(backup.conteggi.contratti)} contratti, ${numero(backup.conteggi.operazioni)} operazioni`,
            }
          }
          iconaFile={<Bolla azione="backup" />}
          onFile={scegli}
          onTogli={() => {
            ripristina.reset();
            setBackup(null);
          }}
        />
        {erroreFile && <p className="px-1 text-sm text-negativo">{erroreFile}</p>}
      </Riquadro>

      <MessaggioEsito esito={ripristina.data} testo="Backup ripristinato." />
      {backup && (
        <PillolaSalva
          testo="Ripristina"
          pericolo
          onClick={() => {
            ripristina.reset();
            setConferma(true);
          }}
        />
      )}
      <ConfermaInPannello
        aperto={conferma}
        titolo="Ripristinare il backup?"
        parola={PAROLA_RIPRISTINO}
        descrizione={
          backup && (
            <>
              <p>
                <span className="font-medium">{backup.nome}</span>, creato il {istante(backup.creatoIl)}:{' '}
                {backup.conteggi.fantasquadre} fantasquadre, {numero(backup.conteggi.contratti)} contratti,{' '}
                {numero(backup.conteggi.operazioni)} operazioni.
              </p>
              <p className="mt-1 text-secondario">Tutti i dati attuali saranno sostituiti da questi.</p>
            </>
          )
        }
        testoPulsante="Ripristina"
        inCorso={ripristina.isPending}
        errore={ripristina.error}
        onConferma={(parola) =>
          ripristina.mutate(parola, {
            onSuccess: () => {
              setConferma(false);
              setBackup(null);
            },
          })
        }
        onChiudi={() => setConferma(false)}
      />
    </PaginaVoce>
  );
}

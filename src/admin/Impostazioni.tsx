import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { useLocation } from 'react-router';
import { validaFasce } from '../domain/fasce';
import { NOMI_PARAMETRI, validaParametri } from '../domain/parametri';
import type { Fascia, Parametri } from '../domain/tipi';
import { PAROLA_CONFERMA, type DatiAdminApi, type EsitoScritturaApi } from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { TitoloPagina } from '../ui/comuni';
import { IconaGiu } from '../ui/Icone';
import { inviaJson, useScrittura } from './api';
import { BackupERipristino, CaricaRegolamento } from './Backup';
import { ConDatiAdmin } from './comuni';
import {
  Campo,
  CLASSE_CAMPO,
  CLASSE_CAMPO_RIALZATO_TELEFONO,
  ConfermaParola,
  MessaggioErrore,
  MessaggioEsito,
  Pulsante,
  Sezione,
} from './componenti';

const SEZIONI = [
  ['parametri', 'Parametri'],
  ['fasce', 'Fasce'],
  ['prolungamenti', 'Prolungamenti'],
  ['fantasquadre', 'Fantasquadre'],
  ['regolamento', 'Regolamento'],
  ['backup', 'Backup'],
] as const;

export function Impostazioni() {
  return (
    <div className="space-y-4">
      <TitoloPagina
        titolo="Impostazioni"
        sottotitolo="Regole della lega, prolungamenti, fantasquadre, regolamento e backup."
      />
      <nav
        aria-label="Sezioni delle impostazioni"
        className="senza-barra -mx-4 flex gap-1 overflow-x-auto px-4 md:mx-0 md:px-0"
      >
        {SEZIONI.map(([id, nome]) => (
          <a
            key={id}
            href={`#${id}`}
            className="flex h-9 flex-none items-center rounded-full bg-superficie px-3.5 text-sm text-secondario transition-colors hover:bg-rialzo hover:text-testo"
          >
            {nome}
          </a>
        ))}
      </nav>
      <ConDatiAdmin>
        {(lega, dati) => (
          <>
            <ScorriAllaSezione />
            <ModuloParametri lega={lega} />
            <ModuloFasce lega={lega} />
            <ModuloProlungamenti lega={lega} />
            <ModuloFantasquadre dati={dati} />
            <CaricaRegolamento versione={lega.versione} />
            <BackupERipristino versione={lega.versione} />
          </>
        )}
      </ConDatiAdmin>
    </div>
  );
}

/** Con un link come /admin/impostazioni#backup, porta alla sezione quando c'è. */
function ScorriAllaSezione() {
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [hash]);
  return null;
}

// ——— Prolungamenti (§5.6) ———

function ModuloProlungamenti({ lega }: { lega: VistaLega }) {
  const aperti = lega.giocatori.filter((g) => g.contratto.prolungabile && !g.contratto.prolungato).length;
  const [conferma, setConferma] = useState(false);
  const chiudi = useScrittura((parola: string) =>
    inviaJson<EsitoScritturaApi & { contratti: number }>('POST', '/api/admin/prolungamenti/chiudi', {
      versione: lega.versione,
      conferma: parola,
    }),
  );

  return (
    <Sezione
      id="prolungamenti"
      titolo="Prolungamenti"
      descrizione={
        aperti > 0
          ? `${aperti === 1 ? 'Un contratto si può' : `${aperti} contratti si possono`} ancora prolungare. Quando il periodo dei prolungamenti finisce, chiudilo qui.`
          : 'Chiusi: nessun contratto aperto si può prolungare. I contratti acquistati da ora in poi nascono prolungabili.'
      }
      azioni={
        aperti > 0 &&
        !conferma && (
          <Pulsante
            tono="pericolo"
            onClick={() => {
              chiudi.reset();
              setConferma(true);
            }}
          >
            Chiudi prolungamenti
          </Pulsante>
        )
      }
    >
      {(conferma || chiudi.error || chiudi.data) && (
        <div className="space-y-3">
          {conferma && (
            <ConfermaParola
              parola={PAROLA_CONFERMA}
              descrizione="Nessuno dei contratti aperti si potrà più prolungare. È definitivo: non si può annullare."
              testoPulsante="Chiudi i prolungamenti"
              inCorso={chiudi.isPending}
              onConferma={(parola) => chiudi.mutate(parola, { onSuccess: () => setConferma(false) })}
              onAnnulla={() => setConferma(false)}
            />
          )}
          <MessaggioErrore errore={chiudi.error} />
          <MessaggioEsito
            esito={chiudi.data}
            testo={`Prolungamenti chiusi: ${chiudi.data?.contratti === 1 ? '1 contratto' : `${chiudi.data?.contratti} contratti`}.`}
          />
        </div>
      )}
    </Sezione>
  );
}

// ——— Parametri ———

const CHIAVI_PARAMETRI = Object.keys(NOMI_PARAMETRI) as (keyof Parametri)[];

function ModuloParametri({ lega }: { lega: VistaLega }) {
  const iniziali = lega.parametri;
  const [valori, setValori] = useState<Record<keyof Parametri, string>>(() => testiParametri(iniziali));
  const [conferma, setConferma] = useState(false);
  const salva = useScrittura((p: { parametri: Parametri; conferma: string }) =>
    inviaJson<EsitoScritturaApi>('PUT', '/api/admin/parametri', {
      versione: lega.versione,
      ...p,
    }),
  );

  const parametri = Object.fromEntries(CHIAVI_PARAMETRI.map((k) => [k, Number(valori[k])])) as unknown as Parametri;
  const completi = CHIAVI_PARAMETRI.every((k) => valori[k].trim() !== '');
  const errori = completi ? validaParametri(parametri) : ['Compila tutti i parametri.'];
  const cambiati = CHIAVI_PARAMETRI.filter((k) => parametri[k] !== iniziali[k]);

  return (
    <Sezione
      id="parametri"
      titolo="Parametri"
      descrizione="Limiti di rosa e convocati e cambi permessi fuori mercato. Valgono subito per tutte le squadre."
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {CHIAVI_PARAMETRI.map((k) => (
          <Campo key={k} etichetta={NOMI_PARAMETRI[k]}>
            <input
              inputMode="numeric"
              value={valori[k]}
              disabled={conferma}
              onChange={(e) => {
                salva.reset();
                setValori((v) => ({
                  ...v,
                  [k]: e.target.value.replace(/\D/g, ''),
                }));
              }}
              className={`${CLASSE_CAMPO} num`}
            />
          </Campo>
        ))}
      </div>
      <div className="mt-4 space-y-3">
        {cambiati.length > 0 && errori.length > 0 && <ElencoErrori errori={errori} />}
        {conferma ? (
          <ConfermaParola
            parola={PAROLA_CONFERMA}
            descrizione={
              <>
                <p className="font-medium">Stai cambiando:</p>
                <ul className="mt-1 list-disc pl-5 text-secondario">
                  {cambiati.map((k) => (
                    <li key={k}>
                      {NOMI_PARAMETRI[k]}: {iniziali[k]} → {parametri[k]}
                    </li>
                  ))}
                </ul>
              </>
            }
            testoPulsante="Salva i parametri"
            inCorso={salva.isPending}
            onAnnulla={() => setConferma(false)}
            onConferma={(parola) =>
              salva.mutate({ parametri, conferma: parola }, { onSuccess: () => setConferma(false) })
            }
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Pulsante
              tono="primario"
              disabled={cambiati.length === 0 || errori.length > 0}
              onClick={() => {
                salva.reset();
                setConferma(true);
              }}
            >
              Salva i parametri
            </Pulsante>
            {cambiati.length > 0 && (
              <Pulsante tono="piatto" onClick={() => setValori(testiParametri(iniziali))}>
                Annulla
              </Pulsante>
            )}
          </div>
        )}
        <MessaggioErrore errore={salva.error} />
        <MessaggioEsito esito={salva.data} testo="Parametri salvati." />
      </div>
    </Sezione>
  );
}

function testiParametri(p: Parametri): Record<keyof Parametri, string> {
  return Object.fromEntries(CHIAVI_PARAMETRI.map((k) => [k, String(p[k])])) as Record<keyof Parametri, string>;
}

function ElencoErrori({ errori }: { errori: string[] }) {
  return (
    <ul className="list-disc space-y-1 rounded-xl bg-negativo-fondo py-3 pr-4 pl-9 text-sm">
      {errori.map((e) => (
        <li key={e}>{e}</li>
      ))}
    </ul>
  );
}

// ——— Fasce ———

/** Una riga dell'editor: il minimo si ricava dal massimo della fascia prima. */
interface RigaFascia {
  max: string;
  dqPiu: string;
  /** Valore assoluto: il segno meno è fisso nel campo. */
  dqMeno: string;
}

const decimaleTesto = (n: number) => String(n).replace('.', ',');
const leggiDecimale = (t: string) => (t.trim() === '' ? Number.NaN : Number(t.replace(',', '.')));

function righeDa(fasce: Fascia[]): RigaFascia[] {
  return fasce.map((f) => ({
    max: f.valoreMax === null ? '' : String(f.valoreMax),
    dqPiu: decimaleTesto(f.dqPiu),
    dqMeno: decimaleTesto(Math.abs(f.dqMeno)),
  }));
}

function fasceDa(righe: RigaFascia[]): Fascia[] {
  let minimo = 1;
  return righe.map((r, i) => {
    const ultima = i === righe.length - 1;
    const valoreMax = ultima ? null : r.max.trim() === '' ? Number.NaN : Number(r.max);
    const f: Fascia = {
      numero: i + 1,
      valoreMin: minimo,
      valoreMax,
      dqPiu: leggiDecimale(r.dqPiu),
      dqMeno: -Math.abs(leggiDecimale(r.dqMeno)),
    };
    minimo = valoreMax === null ? Number.NaN : valoreMax + 1;
    return f;
  });
}

function ModuloFasce({ lega }: { lega: VistaLega }) {
  const [righe, setRighe] = useState<RigaFascia[]>(() => righeDa(lega.fasce));
  const [conferma, setConferma] = useState(false);
  const salva = useScrittura((p: { fasce: Fascia[]; conferma: string }) =>
    inviaJson<EsitoScritturaApi>('PUT', '/api/admin/fasce', {
      versione: lega.versione,
      ...p,
    }),
  );

  const fasce = useMemo(() => fasceDa(righe), [righe]);
  const errori = useMemo(() => {
    const numeri = fasce.flatMap((f) =>
      [f.valoreMax, f.dqPiu, f.dqMeno].some((v) => v !== null && Number.isNaN(v))
        ? [`Fascia ${f.numero}: compila tutti i valori con dei numeri.`]
        : [],
    );
    return numeri.length > 0 ? numeri : validaFasce(fasce);
  }, [fasce]);
  const cambiate = JSON.stringify(fasce) !== JSON.stringify(lega.fasce);

  const aggiorna = (i: number, campo: keyof RigaFascia, valore: string) => {
    salva.reset();
    setRighe((r) => r.map((riga, j) => (j === i ? { ...riga, [campo]: valore } : riga)));
  };

  return (
    <Sezione
      id="fasce"
      titolo="Fasce"
      descrizione="FM che il valore di svincolo guadagna o perde per ogni punto di delta q. Le nuove fasce valgono per i prossimi acquisti e calcoli: i contratti in corso tengono la fascia che hanno."
    >
      <div className="space-y-2">
        <div aria-hidden="true" className="hidden grid-cols-[4.5rem_1fr_1fr_1fr] gap-2 px-1 text-xs text-tenue sm:grid">
          <span>Fascia</span>
          <span>Valore</span>
          <span>dq positivo</span>
          <span>dq negativo</span>
        </div>
        {fasce.map((f, i) => {
          const ultima = i === fasce.length - 1;
          return (
            <fieldset
              key={i}
              disabled={conferma}
              className="grid grid-cols-2 gap-2 rounded-xl bg-rialzo p-3 sm:grid-cols-[4.5rem_1fr_1fr_1fr] sm:items-center sm:bg-transparent sm:p-0"
            >
              <legend className="sr-only">Fascia {f.numero}</legend>
              <span aria-hidden="true" className="col-span-2 text-sm font-medium sm:col-span-1 sm:px-1">
                Fascia {f.numero}
              </span>
              <label className="col-span-2 block min-w-0 sm:col-span-1">
                <span className="mb-1.5 block text-sm text-secondario sm:sr-only">Valore</span>
                <span className="flex min-w-0 items-center gap-2">
                  <span className="num flex-none text-sm text-secondario">
                    {Number.isNaN(f.valoreMin) ? '…' : f.valoreMin} {ultima ? 'e oltre' : '–'}
                  </span>
                  {!ultima && (
                    <>
                      <span className="sr-only">Valore massimo della fascia {f.numero}</span>
                      <input
                        inputMode="numeric"
                        value={righe[i]!.max}
                        onChange={(e) => aggiorna(i, 'max', e.target.value.replace(/\D/g, ''))}
                        className={`${CLASSE_CAMPO_RIALZATO_TELEFONO} num`}
                      />
                    </>
                  )}
                </span>
              </label>
              <Campo etichetta="dq positivo" className="sm:[&>span:first-child]:sr-only">
                <span className="relative block">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-secondario"
                  >
                    +
                  </span>
                  <input
                    inputMode="decimal"
                    value={righe[i]!.dqPiu}
                    onChange={(e) => aggiorna(i, 'dqPiu', e.target.value.replace(/[^\d,.]/g, ''))}
                    className={`${CLASSE_CAMPO_RIALZATO_TELEFONO} num pl-7`}
                  />
                </span>
              </Campo>
              <Campo etichetta="dq negativo" className="sm:[&>span:first-child]:sr-only">
                <span className="relative block">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-secondario"
                  >
                    −
                  </span>
                  <input
                    inputMode="decimal"
                    value={righe[i]!.dqMeno}
                    onChange={(e) => aggiorna(i, 'dqMeno', e.target.value.replace(/[^\d,.]/g, ''))}
                    className={`${CLASSE_CAMPO_RIALZATO_TELEFONO} num pl-7`}
                  />
                </span>
              </Campo>
            </fieldset>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Pulsante
          tono="piatto"
          disabled={conferma || righe.length >= 20}
          onClick={() => setRighe((r) => [...r, { max: '', dqPiu: '', dqMeno: '' }])}
        >
          Aggiungi una fascia
        </Pulsante>
        <Pulsante
          tono="piatto"
          disabled={conferma || righe.length <= 1}
          onClick={() => setRighe((r) => r.slice(0, -1))}
        >
          Togli l'ultima
        </Pulsante>
      </div>

      <div className="mt-4 space-y-3">
        {cambiate && errori.length > 0 && <ElencoErrori errori={errori} />}
        {conferma ? (
          <ConfermaParola
            parola={PAROLA_CONFERMA}
            descrizione="Le fasce nuove sostituiscono quelle attuali per tutti i calcoli da adesso in poi."
            testoPulsante="Salva le fasce"
            inCorso={salva.isPending}
            onAnnulla={() => setConferma(false)}
            onConferma={(parola) => salva.mutate({ fasce, conferma: parola }, { onSuccess: () => setConferma(false) })}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Pulsante
              tono="primario"
              disabled={!cambiate || errori.length > 0}
              onClick={() => {
                salva.reset();
                setConferma(true);
              }}
            >
              Salva le fasce
            </Pulsante>
            {cambiate && (
              <Pulsante tono="piatto" onClick={() => setRighe(righeDa(lega.fasce))}>
                Annulla
              </Pulsante>
            )}
          </div>
        )}
        <MessaggioErrore errore={salva.error} />
        <MessaggioEsito esito={salva.data} testo="Fasce salvate." />
      </div>
    </Sezione>
  );
}

// ——— Fantasquadre ———

function ModuloFantasquadre({ dati }: { dati: DatiAdminApi }) {
  const squadre = [...dati.fantasquadre].sort((a, b) => a.id - b.id);
  const [id, setId] = useState(squadre[0]?.id ?? 0);
  const squadra = squadre.find((s) => s.id === id);

  return (
    <Sezione
      id="fantasquadre"
      titolo="Fantasquadre"
      descrizione="Nomi e palmarès. Il nome nei file di Leghe serve a riconoscere la squadra negli import."
    >
      <Campo etichetta="Fantasquadra">
        <span className="relative block">
          <select
            value={id}
            onChange={(e) => setId(Number(e.target.value))}
            className={`${CLASSE_CAMPO} appearance-none pr-10`}
          >
            {squadre.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nome}
              </option>
            ))}
          </select>
          <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
        </span>
      </Campo>
      {squadra && (
        <FormSquadra
          key={squadra.id}
          versione={dati.versione}
          squadra={squadra}
          nomeLeghe={dati.nomiLeghe[squadra.id] ?? null}
        />
      )}
    </Sezione>
  );
}

function FormSquadra({
  versione,
  squadra,
  nomeLeghe,
}: {
  versione: number;
  squadra: DatiAdminApi['fantasquadre'][number];
  nomeLeghe: string | null;
}) {
  const iniziali = {
    nome: squadra.nome,
    nomeLeghe: nomeLeghe ?? '',
    campionati: String(squadra.campionati),
    coppe: String(squadra.coppe),
    supercoppe: String(squadra.supercoppe),
  };
  const [v, setV] = useState(iniziali);
  const salva = useScrittura(() =>
    inviaJson<EsitoScritturaApi>('PUT', `/api/admin/fantasquadre/${squadra.id}`, {
      versione,
      nome: v.nome,
      nomeLeghe: v.nomeLeghe.trim() || null,
      campionati: Number(v.campionati),
      coppe: Number(v.coppe),
      supercoppe: Number(v.supercoppe),
    }),
  );
  const cambiata = JSON.stringify(v) !== JSON.stringify(iniziali);
  const valida = v.nome.trim() !== '' && [v.campionati, v.coppe, v.supercoppe].every((n) => n !== '');
  const imposta =
    (campo: keyof typeof v, numerico = false) =>
    (e: ChangeEvent<HTMLInputElement>) =>
      setV((x) => ({
        ...x,
        [campo]: numerico ? e.target.value.replace(/\D/g, '').slice(0, 3) : e.target.value,
      }));

  return (
    <form
      className="mt-4 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (cambiata && valida) salva.mutate(undefined);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etichetta="Nome">
          <input value={v.nome} onChange={imposta('nome')} maxLength={60} className={CLASSE_CAMPO} />
        </Campo>
        <Campo etichetta="Nome nei file di Leghe" aiuto="Vuoto se è uguale al nome.">
          <input value={v.nomeLeghe} onChange={imposta('nomeLeghe')} maxLength={60} className={CLASSE_CAMPO} />
        </Campo>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <Campo etichetta="Campionati">
          <input
            inputMode="numeric"
            value={v.campionati}
            onChange={imposta('campionati', true)}
            className={`${CLASSE_CAMPO} num`}
          />
        </Campo>
        <Campo etichetta="Coppe">
          <input
            inputMode="numeric"
            value={v.coppe}
            onChange={imposta('coppe', true)}
            className={`${CLASSE_CAMPO} num`}
          />
        </Campo>
        <Campo etichetta="Supercoppe">
          <input
            inputMode="numeric"
            value={v.supercoppe}
            onChange={imposta('supercoppe', true)}
            className={`${CLASSE_CAMPO} num`}
          />
        </Campo>
      </div>
      <div className="flex flex-wrap gap-2">
        <Pulsante type="submit" tono="primario" disabled={!cambiata || !valida} inCorso={salva.isPending}>
          Salva
        </Pulsante>
        {cambiata && (
          <Pulsante tono="piatto" onClick={() => setV(iniziali)}>
            Annulla
          </Pulsante>
        )}
      </div>
      <MessaggioErrore errore={salva.error} />
      <MessaggioEsito esito={salva.data} testo={`${squadra.nome}: modifiche salvate.`} />
    </form>
  );
}

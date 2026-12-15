import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigationType, useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import type {
  AnteprimaMovimentoFmApi,
  EsitoOperazioneApi,
  EsitoScritturaApi,
  RichiestaAnnullamento,
  RichiestaMovimentoFm,
} from '../shared/admin';
import type { VistaLega } from '../shared/lega';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { numero } from '../ui/formato';
import { IconaGiu } from '../ui/Icone';
import { CardOperazione } from '../ui/operazioni';
import { inviaJson, queryOperazioniAdmin, useScrittura } from './api';
import { ModuloAggiornamento } from './Aggiornamento';
import { ConDatiAdmin } from './comuni';
import { Avvisi, Campo, CLASSE_CAMPO, MessaggioErrore, MessaggioEsito, Pulsante, Sezione } from './componenti';
import {
  ModuloFinePrestito,
  ModuloProlungamento,
  ModuloPrestiti,
  ModuloScambio,
  ModuloSvincolo,
} from './moduliOperazioni';
import { centraInFila } from '../ui/scroll';

/** Tipi di operazione da registrare, nel parametro `nuova` dell'indirizzo. */
const TIPI = [
  {
    id: 'scambio',
    etichetta: 'Scambio',
    titolo: 'Scambio definitivo',
    descrizione: 'I giocatori cambiano proprietario a un prezzo nuovo, ricavato dai valori ceduti e dal conguaglio.',
  },
  {
    id: 'prestiti',
    etichetta: 'Prestiti',
    titolo: 'Scambio di prestiti',
    descrizione: 'Anche a senso unico. Proprietà e valori non cambiano.',
  },
  {
    id: 'svincolo',
    etichetta: 'Svincolo',
    titolo: 'Svincolo',
    descrizione: 'La squadra incassa il valore di svincolo e il contratto si chiude.',
  },
  { id: 'prolungamento', etichetta: 'Prolungamento', titolo: 'Prolungamento del contratto', descrizione: null },
  { id: 'fine-prestito', etichetta: 'Fine prestito', titolo: 'Fine anticipata di un prestito', descrizione: null },
  {
    id: 'movimento-fm',
    etichetta: 'Movimento FM',
    titolo: 'Movimento FM',
    descrizione: "Premi, multe e correzioni. È l'unica operazione che può portare gli FM sotto zero.",
  },
  {
    id: 'aggiornamento',
    etichetta: 'Aggiornamento',
    titolo: 'Aggiornamento dal listone',
    descrizione:
      'Carica il listone di Fantacalcio.it (file 1). Ogni tipo aggiorna anche ruoli, nome e squadra di Serie A; l’anteprima elenca ogni giocatore che cambia e segnala i cambi di ruolo. Prima di registrarlo si salva un backup.',
  },
] as const;
type TipoNuova = (typeof TIPI)[number]['id'];

export function Operazioni() {
  const [params, setParams] = useSearchParams();
  const nuova = TIPI.find((t) => t.id === params.get('nuova'));
  const numeroParametro = (nome: string) => Number(params.get(nome)) || undefined;

  const scegli = (id: TipoNuova) => setParams(id === nuova?.id ? {} : { nuova: id }, { replace: true });

  // Arrivando da un link (per esempio dalla pagina Rose) il modulo parte dall'alto.
  const tipoNavigazione = useNavigationType();
  const arrivoConModulo = useRef(tipoNavigazione === 'PUSH' && nuova !== undefined);
  useEffect(() => {
    if (arrivoConModulo.current) window.scrollTo(0, 0);
  }, []);

  // Il tipo scelto resta visibile nella fila delle schede, anche sul telefono.
  const sceltoRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    centraInFila(sceltoRef.current);
  }, [nuova?.id]);

  return (
    <div className="space-y-4">
      <TitoloPagina titolo="Operazioni" sottotitolo="Ogni operazione mostra un'anteprima prima di essere registrata." />

      <div
        role="group"
        aria-label="Nuova operazione"
        className="senza-barra -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0"
      >
        {TIPI.map((t) => {
          const scelto = t.id === nuova?.id;
          return (
            <button
              key={t.id}
              ref={scelto ? sceltoRef : undefined}
              type="button"
              aria-pressed={scelto}
              onClick={() => scegli(t.id)}
              className={`h-9 flex-none rounded-full px-4 text-sm whitespace-nowrap transition-colors ${
                scelto
                  ? 'bg-attivo font-medium text-testo ring-[1.5px] ring-testo ring-inset'
                  : 'bg-superficie text-secondario hover:bg-rialzo'
              }`}
            >
              {t.etichetta}
            </button>
          );
        })}
      </div>

      <ConDatiAdmin>
        {(lega) => (
          <>
            {nuova && (
              <Sezione id="nuova" titolo={nuova.titolo} descrizione={nuova.descrizione ?? undefined}>
                {/* La chiave azzera il modulo quando cambiano i dati di partenza. */}
                <ModuloNuova
                  key={`${nuova.id}-${params.toString()}`}
                  tipo={nuova.id}
                  lega={lega}
                  contratto={numeroParametro('contratto')}
                  prestito={numeroParametro('prestito')}
                  squadra={numeroParametro('squadra')}
                />
              </Sezione>
            )}
            <UltimeOperazioni lega={lega} />
          </>
        )}
      </ConDatiAdmin>
    </div>
  );
}

function ModuloNuova({
  tipo,
  lega,
  contratto,
  prestito,
  squadra,
}: {
  tipo: TipoNuova;
  lega: VistaLega;
  contratto?: number;
  prestito?: number;
  squadra?: number;
}) {
  switch (tipo) {
    case 'scambio':
      return <ModuloScambio lega={lega} />;
    case 'prestiti':
      return <ModuloPrestiti lega={lega} />;
    case 'svincolo':
      return <ModuloSvincolo lega={lega} squadraIniziale={squadra} contrattoIniziale={contratto} />;
    case 'prolungamento':
      return <ModuloProlungamento lega={lega} contrattoIniziale={contratto} />;
    case 'fine-prestito':
      return <ModuloFinePrestito lega={lega} prestitoIniziale={prestito} />;
    case 'movimento-fm':
      return <MovimentoFm lega={lega} />;
    case 'aggiornamento':
      return <ModuloAggiornamento lega={lega} />;
  }
}

/** Ultime operazioni registrate; solo la più recente si può annullare (§5.14). */
function UltimeOperazioni({ lega }: { lega: VistaLega }) {
  const query = useQuery(queryOperazioniAdmin);
  const [conferma, setConferma] = useState<number | null>(null);
  const annulla = useScrittura((r: RichiestaAnnullamento) =>
    inviaJson<EsitoOperazioneApi>('POST', '/api/admin/operazioni/ultima/annulla', r),
  );

  let corpo;
  if (query.data) {
    const { operazioni, annullabile } = query.data;
    corpo =
      operazioni.length === 0 ? (
        <p className="text-sm text-secondario">Nessuna operazione registrata.</p>
      ) : (
        <ul className="space-y-3">
          {operazioni.map((op) => {
            const ultima = annullabile?.operazioneId === op.id;
            return (
              <li key={op.id}>
                <CardOperazione
                  op={op}
                  nomi={lega.nomi}
                  rialzata
                  piede={
                    ultima &&
                    (annullabile.errori.length > 0 ? (
                      <div className="text-sm text-secondario">
                        <p>Non si può annullare:</p>
                        <ul className="mt-1 list-disc space-y-1 pl-5">
                          {annullabile.errori.map((e) => (
                            <li key={e}>{e}</li>
                          ))}
                        </ul>
                      </div>
                    ) : conferma === op.id ? (
                      <div className="space-y-3 rounded-xl bg-negativo-fondo p-3 text-sm">
                        <p>
                          Annullare questa operazione? Contratti, prestiti e FM tornano come prima. I cambi di convocati
                          e Serie A fatti dopo restano.
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <Pulsante
                            tono="pericolo"
                            className="bg-negativo! text-fondo! hover:opacity-90"
                            inCorso={annulla.isPending}
                            onClick={() =>
                              annulla.mutate(
                                { versione: lega.versione, operazioneId: op.id },
                                { onSuccess: () => setConferma(null) },
                              )
                            }
                          >
                            Sì, annulla
                          </Pulsante>
                          <Pulsante tono="piatto" disabled={annulla.isPending} onClick={() => setConferma(null)}>
                            No
                          </Pulsante>
                        </div>
                      </div>
                    ) : (
                      <Pulsante
                        tono="pericolo"
                        onClick={() => {
                          annulla.reset();
                          setConferma(op.id);
                        }}
                      >
                        Annulla questa operazione
                      </Pulsante>
                    ))
                  }
                />
              </li>
            );
          })}
        </ul>
      );
  } else if (query.isError) {
    corpo = <BloccoErrore messaggio={messaggioErrore(query.error)} onRiprova={() => void query.refetch()} />;
  } else {
    corpo = (
      <div aria-busy="true" aria-label="Caricamento delle operazioni" className="space-y-3">
        <Barra className="h-28 rounded-2xl" />
        <Barra className="h-28 rounded-2xl" />
      </div>
    );
  }

  return (
    <Sezione
      id="ultime"
      titolo="Ultime operazioni"
      descrizione="Dalla più recente. Si annulla solo l'ultima, un passo alla volta."
    >
      <div className="space-y-3">
        <MessaggioErrore errore={annulla.error} />
        <MessaggioEsito esito={annulla.data} testo="Operazione annullata." />
        {corpo}
      </div>
    </Sezione>
  );
}

type Verso = 'accredito' | 'addebito';

function MovimentoFm({ lega }: { lega: VistaLega }) {
  const [squadraId, setSquadraId] = useState(String(lega.squadre[0]?.squadra.id ?? ''));
  const [verso, setVerso] = useState<Verso>('addebito');
  const [importo, setImporto] = useState('');
  const [etichetta, setEtichetta] = useState('');
  const [data, setData] = useState(lega.oggi);

  const valore = Number(importo);
  const valido = Number.isInteger(valore) && valore > 0 && etichetta.trim() !== '' && squadraId !== '' && data !== '';
  const richiesta = (): RichiestaMovimentoFm => ({
    versione: lega.versione,
    fantasquadraId: Number(squadraId),
    importo: verso === 'addebito' ? -valore : valore,
    etichetta,
    data,
  });

  const anteprima = useMutation({
    mutationFn: (r: RichiestaMovimentoFm) =>
      inviaJson<AnteprimaMovimentoFmApi>('POST', '/api/admin/operazioni/movimento-fm?anteprima=1', r),
  });
  const registra = useScrittura((r: RichiestaMovimentoFm) =>
    inviaJson<EsitoScritturaApi & { operazioneId: number }>('POST', '/api/admin/operazioni/movimento-fm', r),
  );

  // Ogni modifica al modulo annulla l'anteprima: va ricontrollata.
  const modifica =
    <T,>(imposta: (v: T) => void) =>
    (v: T) => {
      imposta(v);
      anteprima.reset();
      registra.reset();
    };

  const controlla = (e: FormEvent) => {
    e.preventDefault();
    if (valido) anteprima.mutate(richiesta());
  };

  const conferma = () =>
    registra.mutate(richiesta(), {
      onSuccess: () => {
        anteprima.reset();
        setImporto('');
        setEtichetta('');
      },
    });

  return (
    <>
      <form onSubmit={controlla} className="space-y-4">
        <Campo etichetta="Fantasquadra">
          <span className="relative block">
            <select
              value={squadraId}
              onChange={(e) => modifica(setSquadraId)(e.target.value)}
              className={`${CLASSE_CAMPO} appearance-none pr-10`}
            >
              {lega.squadre.map((s) => (
                <option key={s.squadra.id} value={s.squadra.id}>
                  {s.squadra.nome} · {numero(s.squadra.fm)} FM
                </option>
              ))}
            </select>
            <IconaGiu className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-secondario" />
          </span>
        </Campo>

        <fieldset>
          <legend className="mb-1.5 text-sm text-secondario">Tipo</legend>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-rialzo p-1">
            {(['addebito', 'accredito'] as const).map((v) => (
              <label
                key={v}
                className={`flex h-9 cursor-pointer items-center justify-center rounded-lg text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-testo ${
                  verso === v ? 'bg-attivo font-medium text-testo' : 'text-secondario hover:text-testo'
                }`}
              >
                <input
                  type="radio"
                  name="verso"
                  value={v}
                  checked={verso === v}
                  onChange={() => modifica(setVerso)(v)}
                  className="sr-only"
                />
                {v === 'addebito' ? 'Addebito (−)' : 'Accredito (+)'}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <Campo etichetta="FM">
            <input
              inputMode="numeric"
              value={importo}
              onChange={(e) => modifica(setImporto)(e.target.value.replace(/\D/g, ''))}
              placeholder="0"
              className={`${CLASSE_CAMPO} num`}
            />
          </Campo>
          <Campo etichetta="Data">
            <input
              type="date"
              value={data}
              max={lega.oggi}
              onChange={(e) => modifica(setData)(e.target.value)}
              className={CLASSE_CAMPO}
            />
          </Campo>
        </div>

        <Campo etichetta="Causale" aiuto="Compare nello storico delle operazioni.">
          <input
            value={etichetta}
            onChange={(e) => modifica(setEtichetta)(e.target.value)}
            maxLength={200}
            placeholder="Es. multa per formazione non inserita"
            className={CLASSE_CAMPO}
          />
        </Campo>

        {!anteprima.data && (
          <Pulsante type="submit" tono="neutro" disabled={!valido} inCorso={anteprima.isPending}>
            Controlla
          </Pulsante>
        )}
      </form>

      <div className="mt-4 space-y-3">
        <MessaggioErrore errore={anteprima.error ?? registra.error} />
        {anteprima.data && !registra.data && (
          <div className="space-y-3 rounded-xl bg-rialzo p-4">
            <p className="text-sm">
              <span className="font-medium">{anteprima.data.squadra}</span>: {numero(anteprima.data.fmPrima)} →{' '}
              <span className={`num font-semibold ${anteprima.data.fmDopo < 0 ? 'text-negativo' : ''}`}>
                {numero(anteprima.data.fmDopo)} FM
              </span>
            </p>
            <Avvisi avvisi={anteprima.data.avvisi} />
            <div className="flex flex-wrap gap-2">
              <Pulsante tono="primario" inCorso={registra.isPending} onClick={conferma}>
                Registra il movimento
              </Pulsante>
              <Pulsante tono="piatto" disabled={registra.isPending} onClick={() => anteprima.reset()}>
                Modifica
              </Pulsante>
            </div>
          </div>
        )}
        <MessaggioEsito esito={registra.data} testo="Movimento registrato." />
      </div>
    </>
  );
}

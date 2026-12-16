import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useNavigationType, useSearchParams } from 'react-router';
import { messaggioErrore } from '../dati/api';
import type {
  AnteprimaMovimentoFmApi,
  EsitoOperazioneApi,
  EsitoScritturaApi,
  RichiestaAnnullamento,
  RichiestaMovimentoFm,
} from '../shared/admin';
import type { TipoOperazione } from '../shared/api';
import type { VistaLega } from '../shared/lega';
import { Barra, BloccoErrore } from '../ui/comuni';
import { numero } from '../ui/formato';
import { IconaMeno, IconaPiu } from '../ui/Icone';
import { CardOperazione, isAggiornamento } from '../ui/operazioni';
import { Selettore } from '../ui/Selettore';
import { inviaJson, queryOperazioniAdmin, useScrittura } from './api';
import { AZIONE_DEL_TIPO, AZIONI, Bolla } from './azioni';
import { ConDatiAdmin } from './comuni';
import { Avvisi, Campo, CLASSE_CAMPO, MessaggioErrore, MessaggioEsito, Pulsante, Sezione } from './componenti';
import {
  ModuloFinePrestito,
  ModuloProlungamento,
  ModuloPrestiti,
  ModuloScambio,
  ModuloSvincolo,
} from './moduliOperazioni';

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
] as const;
type TipoNuova = (typeof TIPI)[number]['id'];

/** Le operazioni della scheda: tutte tranne aggiornamenti e asta, che hanno la loro. */
const DELLA_SCHEDA = (tipo: TipoOperazione) => !isAggiornamento(tipo) && tipo !== 'asta';

/** Scheda Operazioni del Mercato: il tipo da registrare, il suo modulo e le ultime operazioni. */
export function SchedaOperazioni() {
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

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Nuova operazione" className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {TIPI.map((t) => {
          const scelto = t.id === nuova?.id;
          return (
            <button
              key={t.id}
              type="button"
              aria-pressed={scelto}
              onClick={() => scegli(t.id)}
              className={`flex flex-col items-center gap-2 rounded-2xl px-1 pt-3 pb-2.5 text-center transition-colors ${
                scelto
                  ? `bg-rialzo ring-2 ${AZIONI[t.id].anello} ring-inset`
                  : 'bg-superficie hover:bg-rialzo active:bg-attivo'
              }`}
            >
              <Bolla azione={t.id} />
              <span className="text-[13px] leading-4 font-semibold">{t.etichetta}</span>
            </button>
          );
        })}
      </div>

      <ConDatiAdmin>
        {(lega) => (
          <>
            {nuova && (
              <Sezione
                id="nuova"
                icona={<Bolla azione={nuova.id} />}
                titolo={nuova.titolo}
                descrizione={nuova.descrizione ?? undefined}
              >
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
            <UltimeOperazioni
              lega={lega}
              titolo="Ultime operazioni"
              filtro={DELLA_SCHEDA}
              vuoto="Nessuna operazione registrata."
            />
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
  }
}

/**
 * Ultime operazioni registrate dei tipi della scheda, con l'icona colorata del
 * tipo. Si annulla solo la più recente in assoluto (§5.14): se è di un'altra
 * scheda, qui non compare «Annulla».
 */
export function UltimeOperazioni({
  lega,
  titolo,
  filtro,
  vuoto,
}: {
  lega: VistaLega;
  titolo: string;
  filtro: (tipo: TipoOperazione) => boolean;
  vuoto: string;
}) {
  const query = useQuery(queryOperazioniAdmin);
  const [conferma, setConferma] = useState<number | null>(null);
  const annulla = useScrittura((r: RichiestaAnnullamento) =>
    inviaJson<EsitoOperazioneApi>('POST', '/api/admin/operazioni/ultima/annulla', r),
  );

  let corpo;
  if (query.data) {
    const { annullabile } = query.data;
    const operazioni = query.data.operazioni.filter((op) => filtro(op.tipo));
    corpo =
      operazioni.length === 0 ? (
        <p className="text-sm text-secondario">{vuoto}</p>
      ) : (
        <ul className="space-y-3">
          {operazioni.map((op) => {
            const ultima = annullabile?.operazioneId === op.id;
            return (
              <li key={op.id}>
                <CardOperazione
                  op={op}
                  nomi={lega.nomi}
                  icona={<Bolla azione={AZIONE_DEL_TIPO[op.tipo]} piccola />}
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
    <Sezione id="ultime" titolo={titolo} descrizione="Dalla più recente. Si annulla solo l'ultima registrata.">
      <div className="space-y-3">
        <MessaggioErrore errore={annulla.error} />
        <MessaggioEsito esito={annulla.data} testo="Operazione annullata." />
        {corpo}
      </div>
    </Sezione>
  );
}

/** Importo con il segno: solo cifre e un meno davanti. */
const pulisciImporto = (v: string) => v.replace(/[^\d-]/g, '').replace(/(?!^)-/g, '');

/**
 * Movimento FM con la riga di Leghe: la squadra con i suoi FM a destra, sotto
 * l'importo con − e +. Il segno dice se è un addebito o un accredito.
 */
function MovimentoFm({ lega }: { lega: VistaLega }) {
  const [squadraId, setSquadraId] = useState(String(lega.squadre[0]?.squadra.id ?? ''));
  const [importo, setImporto] = useState('');
  const [etichetta, setEtichetta] = useState('');
  const [data, setData] = useState(lega.oggi);
  const idImporto = useId();

  const valore = Number(importo);
  const squadra = lega.squadre.find((s) => String(s.squadra.id) === squadraId)?.squadra;
  const valido = /^-?\d+$/.test(importo) && valore !== 0 && etichetta.trim() !== '' && squadraId !== '' && data !== '';
  const richiesta = (): RichiestaMovimentoFm => ({
    versione: lega.versione,
    fantasquadraId: Number(squadraId),
    importo: valore,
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
        <div className="rounded-2xl bg-rialzo p-4">
          <div className="flex items-start justify-between gap-3">
            <Selettore
              comeTitolo
              etichetta="Fantasquadra"
              valore={squadraId}
              opzioni={lega.squadre.map(({ squadra: q }) => ({
                valore: String(q.id),
                testo: q.nome,
                dettaglio: `${numero(q.fm)} fm`,
              }))}
              onCambia={modifica(setSquadraId)}
            />
            {squadra && (
              <p className="num flex-none text-lg leading-5 font-semibold">
                <span className={squadra.fm < 0 ? 'text-negativo' : ''}>{numero(squadra.fm)}</span>{' '}
                <span className="text-sm font-normal text-tenue">fm</span>
              </p>
            )}
          </div>
          <div className="mt-4 flex items-center justify-end gap-2">
            <label htmlFor={idImporto} className="mr-auto text-sm text-secondario">
              {valore < 0 ? 'Addebito' : valore > 0 ? 'Accredito' : 'Importo'}
            </label>
            <input
              id={idImporto}
              inputMode="numeric"
              value={importo}
              onChange={(e) => modifica(setImporto)(pulisciImporto(e.target.value))}
              placeholder="0"
              className={`num h-11 w-24 rounded-xl bg-attivo px-3 text-center text-lg font-semibold outline-none focus-visible:outline-2 focus-visible:outline-testo ${
                valore < 0 ? 'text-negativo' : valore > 0 ? 'text-positivo' : ''
              }`}
            />
            <div className="flex items-center gap-1 rounded-full bg-attivo p-1">
              <button
                type="button"
                aria-label="Togli 1 FM"
                onClick={() => modifica(setImporto)(String((Number(importo) || 0) - 1))}
                className="grid size-9 place-items-center rounded-full text-secondario transition-colors hover:bg-controllo hover:text-testo"
              >
                <IconaMeno className="size-5" />
              </button>
              <button
                type="button"
                aria-label="Aggiungi 1 FM"
                onClick={() => modifica(setImporto)(String((Number(importo) || 0) + 1))}
                className="grid size-9 place-items-center rounded-full bg-primario text-su-primario transition-[filter] hover:brightness-110"
              >
                <IconaPiu className="size-5" />
              </button>
            </div>
          </div>
        </div>

        <Campo etichetta="Data">
          <input
            type="date"
            value={data}
            max={lega.oggi}
            onChange={(e) => modifica(setData)(e.target.value)}
            className={CLASSE_CAMPO}
          />
        </Campo>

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

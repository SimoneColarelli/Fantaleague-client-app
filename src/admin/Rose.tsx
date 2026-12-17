import { useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { isConvocato } from '../domain/rosa';
import type { DataIso } from '../domain/tipi';
import type { DatiAdminApi, EsitoScritturaApi, ModificheRose } from '../shared/admin';
import type { DatiApi } from '../shared/api';
import { contrattoRosa, vistaLega, type VistaGiocatore, type VistaLega, type VistaSquadra } from '../shared/lega';
import { BarraNumeri } from '../ui/BarraNumeri';
import { cambiFiniti, PannelloCambi } from '../ui/CambiConvocati';
import { data as formattaData } from '../ui/formato';
import { IconaAttenzione, IconaGiu } from '../ui/Icone';
import { perRuoloMantra, RuoliMantra } from '../ui/RuoliMantra';
import { Selettore } from '../ui/Selettore';
import { inviaJson, useScrittura } from './api';
import { ConDatiAdmin, TitoloSezione } from './comuni';
import { Interruttore, MessaggioErrore, MessaggioEsito, Pulsante } from './componenti';

type Modifica = { convocato?: boolean; inSerieA?: boolean };
type Modifiche = Map<number, Modifica>;

/**
 * I dati come saranno dopo il salvataggio: il server chiude prima i prestiti
 * scaduti (il giocatore torna alla proprietaria, non convocato), poi applica
 * le modifiche. Così contatori e avvisi sono già quelli giusti.
 */
function datiDopo(dati: DatiApi, modifiche: Modifiche, oggi: DataIso): DatiApi {
  return {
    ...dati,
    contratti: dati.contratti.map((c) => {
      const scaduto = !!c.prestito && c.prestito.dataFine < oggi;
      const m = modifiche.get(c.id);
      if (!scaduto && !m) return c;
      const base = scaduto ? { ...c, prestito: null, convocato: false } : c;
      return {
        ...base,
        convocato: m?.convocato ?? base.convocato,
        giocatore: {
          ...base.giocatore,
          inSerieA: m?.inSerieA ?? base.giocatore.inSerieA,
        },
      };
    }),
  };
}

export function Rose() {
  return (
    <div className="space-y-4">
      <TitoloSezione titolo="Rose" />
      <ConDatiAdmin>{(lega, dati) => <EditorRose lega={lega} dati={dati} />}</ConDatiAdmin>
    </div>
  );
}

function EditorRose({ lega, dati }: { lega: VistaLega; dati: DatiAdminApi }) {
  const [params, setParams] = useSearchParams();
  const [modifiche, setModifiche] = useState<Modifiche>(new Map());
  const oggi = lega.oggi;

  // Stato di partenza (prestiti scaduti già chiusi) e stato con le modifiche.
  const base = useMemo(() => vistaLega(datiDopo(dati, new Map(), oggi), oggi), [dati, oggi]);
  const dopo = useMemo(
    () => (modifiche.size === 0 ? base : vistaLega(datiDopo(dati, modifiche, oggi), oggi)),
    [base, dati, modifiche, oggi],
  );
  const iniziali = useMemo(() => new Map(base.giocatori.map((g) => [g.contratto.id, g])), [base]);

  const salva = useScrittura((corpo: ModificheRose) =>
    inviaJson<EsitoScritturaApi & { convocati: number; serieA: number }>('POST', '/api/admin/rose', corpo),
  );

  const idScelto = Number(params.get('squadra'));
  const scelta = dopo.squadre.find((s) => s.squadra.id === idScelto) ?? dopo.squadre[0];
  if (!scelta) return <p className="text-sm text-secondario">Nessuna fantasquadra attiva.</p>;

  const cambia = (contrattoId: number, campo: keyof Modifica, valore: boolean) => {
    salva.reset();
    setModifiche((prima) => {
      const nuove = new Map(prima);
      const iniziale = iniziali.get(contrattoId)!.contratto;
      const valoreIniziale = campo === 'convocato' ? iniziale.convocato : iniziale.giocatore.inSerieA;
      const m = { ...nuove.get(contrattoId) };
      if (valore === valoreIniziale) delete m[campo];
      else m[campo] = valore;
      if (Object.keys(m).length === 0) nuove.delete(contrattoId);
      else nuove.set(contrattoId, m);
      return nuove;
    });
  };

  const invia = () => {
    const elenco = [...modifiche].map(([contrattoId, m]) => ({
      contrattoId,
      ...m,
    }));
    salva.mutate({ versione: dati.versione, modifiche: elenco }, { onSuccess: () => setModifiche(new Map()) });
  };

  const numeroModifiche = [...modifiche.values()].reduce((n, m) => n + Object.keys(m).length, 0);
  const squadreModificate = new Set(
    [...modifiche.keys()].map((id) => dopo.giocatori.find((g) => g.contratto.id === id)?.listaId),
  );

  return (
    <>
      {/* La scelta della squadra come nella home pubblica; nell'elenco, chi ha modifiche da salvare. */}
      <Selettore
        etichetta="Fantasquadra"
        valore={String(scelta.squadra.id)}
        opzioni={dopo.squadre.map(({ squadra }) => ({
          valore: String(squadra.id),
          testo: squadra.nome,
          dettaglio: squadreModificate.has(squadra.id) ? 'modifiche da salvare' : undefined,
        }))}
        onCambia={(v) => setParams({ squadra: v }, { replace: true })}
        className="lg:max-w-sm"
      />
      <Riepilogo
        vista={scelta}
        prima={base.squadre.find((s) => s.squadra.id === scelta.squadra.id)!}
        lega={dopo}
        modifiche={modifiche}
      />
      <ListaRosa vista={scelta} lega={dopo} iniziali={iniziali} modifiche={modifiche} onCambia={cambia} />
      <p className="px-1 text-xs text-tenue">
        Tocca un giocatore per prolungarne il contratto, svincolarlo o terminarne il prestito.
      </p>

      {(numeroModifiche > 0 || salva.error || salva.data) && (
        <>
          <div aria-hidden="true" className="h-28" />
          <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 px-3 pb-2 lg:bottom-0 lg:left-[232px] lg:px-8 lg:pb-4">
            <div className="mx-auto max-w-3xl space-y-3 rounded-2xl bg-rialzo p-3 shadow-[0_-8px_28px_rgb(0_0_0/0.45)]">
              {salva.error && (
                <div className="max-h-48 overflow-y-auto">
                  <MessaggioErrore errore={salva.error} />
                </div>
              )}
              {numeroModifiche > 0 ? (
                <div className="flex items-center gap-2">
                  <p className="min-w-0 flex-1 pl-2 text-sm">
                    <span className="font-medium">
                      {numeroModifiche} {numeroModifiche === 1 ? 'modifica' : 'modifiche'}
                    </span>
                    {squadreModificate.size > 1 && (
                      <span className="text-secondario"> in {squadreModificate.size} squadre</span>
                    )}
                  </p>
                  <Pulsante
                    tono="piatto"
                    disabled={salva.isPending}
                    onClick={() => {
                      setModifiche(new Map());
                      salva.reset();
                    }}
                  >
                    Annulla
                  </Pulsante>
                  <Pulsante tono="primario" inCorso={salva.isPending} onClick={invia}>
                    Salva
                  </Pulsante>
                </div>
              ) : (
                salva.data && (
                  <div className="space-y-2">
                    <MessaggioEsito esito={salva.data} testo={testoSalvataggio(salva.data)} />
                    <div className="flex justify-end">
                      <Pulsante tono="piatto" onClick={() => salva.reset()}>
                        Chiudi
                      </Pulsante>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

function testoSalvataggio(r: { convocati: number; serieA: number }): string {
  const parti = [];
  if (r.convocati > 0)
    parti.push(`${r.convocati} ${r.convocati === 1 ? 'cambio dei convocati' : 'cambi dei convocati'}`);
  if (r.serieA > 0) parti.push(`${r.serieA} ${r.serieA === 1 ? 'cambio di Serie A' : 'cambi di Serie A'}`);
  // «Salvato 1 cambio», «Salvati 2 cambi», «Salvati 1 cambio … e 1 cambio …».
  return `${r.convocati + r.serieA === 1 ? 'Salvato' : 'Salvati'} ${parti.join(' e ')}.`;
}

function Riepilogo({
  vista,
  prima,
  lega,
  modifiche,
}: {
  vista: VistaSquadra;
  prima: VistaSquadra;
  lega: VistaLega;
  modifiche: Modifiche;
}) {
  const r = vista.riepilogo;
  const p = lega.parametri;
  // Entrate fuori mercato non ancora salvate: contano come cambi.
  const entrate = vista.lista.filter((g) => {
    const m = modifiche.get(g.contratto.id);
    const iniziale = prima.lista.find((x) => x.contratto.id === g.contratto.id);
    return m?.convocato === true && iniziale && !iniziale.contratto.convocato;
  }).length;
  const max = p.maxCambiNonMercato;
  const cambi = vista.cambiUsati + (lega.mercatoAperto ? 0 : entrate);
  // Troppi: le entrate da salvare superano il massimo, e il salvataggio viene rifiutato.
  const troppi = !lega.mercatoAperto && entrate > 0 && cambi > max;
  // Cambi finiti, contando le modifiche da salvare: la casella diventa arancione.
  const finiti = !troppi && cambiFiniti(cambi, max, lega.mercatoAperto);
  const pannelloCambi = useRef<HTMLDialogElement>(null);
  const apri = {
    onClick: () => pannelloCambi.current?.showModal(),
    descrizione: "apri l'elenco dei cambi del periodo",
  };

  const fuori = (n: number, min: number, max: number) => (n < min || n > max ? 'text-negativo' : '');

  return (
    <section aria-label={`Riepilogo di ${vista.squadra.nome}`} className="space-y-3">
      <BarraNumeri
        etichetta={`Numeri della rosa di ${vista.squadra.nome}`}
        voci={[
          {
            etichetta: 'In rosa',
            valore: <span className={fuori(r.rosa, p.minRosa, p.maxRosa)}>{r.rosa}</span>,
            nota: <span className="text-tenue">{`${p.minRosa}–${p.maxRosa}`}</span>,
          },
          {
            etichetta: 'Convocati',
            valore: <span className={fuori(r.convocati, p.minConvocati, p.maxConvocati)}>{r.convocati}</span>,
            nota: <span className="text-tenue">{`${p.minConvocati}–${p.maxConvocati}`}</span>,
          },
          lega.mercatoAperto
            ? { etichetta: 'Cambi', valore: 'Liberi', nota: <span className="text-tenue">mercato aperto</span>, apri }
            : {
                etichetta: 'Cambi',
                apri,
                valore: (
                  <span className={troppi ? 'text-negativo' : finiti ? 'text-arancio' : ''}>
                    {cambi}
                    <span className="text-base font-semibold text-tenue">/{max}</span>
                  </span>
                ),
                nota: troppi ? (
                  <span className="font-semibold text-negativo">troppi: non si salva</span>
                ) : finiti ? (
                  <span className="font-semibold text-arancio">cambi finiti</span>
                ) : (
                  <span className="text-tenue">{entrate > 0 ? `${entrate} da salvare` : 'fuori mercato'}</span>
                ),
              },
        ]}
      />
      <PannelloCambi
        pannello={pannelloCambi}
        squadra={vista.squadra.nome}
        cambi={vista.cambi}
        usati={vista.cambiUsati}
        max={max}
        mercatoAperto={lega.mercatoAperto}
        inizioPeriodo={lega.inizioPeriodo}
      />
      {!lega.mercatoAperto && vista.avvisi.length > 0 && (
        <ul className="space-y-1.5 rounded-2xl bg-arancio-fondo px-4 py-3">
          {vista.avvisi.map((a) => (
            <li key={a} className="flex gap-2 text-sm">
              <IconaAttenzione className="mt-0.5 size-4 flex-none text-arancio" />
              {a}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ListaRosa({
  vista,
  lega,
  iniziali,
  modifiche,
  onCambia,
}: {
  vista: VistaSquadra;
  lega: VistaLega;
  iniziali: Map<number, VistaGiocatore>;
  modifiche: Modifiche;
  onCambia: (contrattoId: number, campo: keyof Modifica, valore: boolean) => void;
}) {
  const giocatori = [...vista.lista].sort(perRuoloMantra);
  return (
    <div className="space-y-5">
      <section aria-labelledby="titolo-rosa">
        <div className="flex items-end gap-1 px-1 pb-1.5">
          <h2 id="titolo-rosa" className="flex-1 text-lg font-semibold">
            Giocatori <span className="num font-normal text-tenue">{giocatori.length}</span>
          </h2>
          <span className="w-14 text-center text-xs text-tenue">Serie A</span>
          <span className="w-14 text-center text-xs text-tenue">Conv.</span>
        </div>
        <ul className="divide-y divide-linea rounded-3xl bg-superficie">
          {giocatori.map((g) => (
            <RigaGiocatore
              key={g.contratto.id}
              g={g}
              lega={lega}
              squadraId={vista.squadra.id}
              iniziale={iniziali.get(g.contratto.id)!}
              modifica={modifiche.get(g.contratto.id)}
              conModifiche={modifiche.size > 0}
              onCambia={onCambia}
            />
          ))}
        </ul>
      </section>
      {vista.prestatiAltrove.length > 0 && (
        <p className="px-1 text-sm text-secondario">
          In prestito ad altre squadre (si cambiano dalla rosa di chi li ha):{' '}
          {vista.prestatiAltrove.map((g) => `${g.contratto.giocatore.nome} (${lega.nomi.get(g.listaId)})`).join(', ')}.
        </p>
      )}
    </div>
  );
}

function RigaGiocatore({
  g,
  lega,
  squadraId,
  iniziale,
  modifica,
  conModifiche,
  onCambia,
}: {
  g: VistaGiocatore;
  lega: VistaLega;
  squadraId: number;
  iniziale: VistaGiocatore;
  modifica: Modifica | undefined;
  /** Ci sono modifiche non salvate: le operazioni si aprono dopo averle salvate o annullate. */
  conModifiche: boolean;
  onCambia: (contrattoId: number, campo: keyof Modifica, valore: boolean) => void;
}) {
  const [aperto, setAperto] = useState(false);
  const c = g.contratto;
  const convocato = isConvocato(contrattoRosa(c), lega.oggi);
  const inSerieA = c.giocatore.inSerieA;
  // Si entra tra i convocati solo da giocatori in Serie A; uscire è sempre possibile.
  const convocabile = inSerieA || convocato;
  const daAltri = c.fantasquadraId !== squadraId && c.prestito;
  const nome = c.giocatore.nome;

  // Operazioni sul giocatore, nella pagina Operazioni con il modulo già compilato.
  const azioni: [string, string][] = daAltri
    ? [['Termina il prestito', `?nuova=fine-prestito&prestito=${c.prestito!.id}`]]
    : [
        ...(c.prolungabile && !c.prolungato
          ? ([['Prolunga il contratto', `?nuova=prolungamento&contratto=${c.id}`]] as [string, string][])
          : []),
        ['Svincola', `?nuova=svincolo&squadra=${c.fantasquadraId}&contratto=${c.id}`],
      ];

  const testo = (
    <>
      <span className={`block truncate text-[15px] font-semibold ${inSerieA ? '' : 'text-secondario'}`}>{nome}</span>
      <span className="block truncate text-xs text-tenue">
        {c.giocatore.squadraSerieA || 'Senza squadra'}
        {daAltri &&
          ` · in prestito da ${lega.nomi.get(c.fantasquadraId)} fino al ${formattaData(c.prestito!.dataFine)}`}
      </span>
      <RuoliMantra giocatore={c.giocatore} className="mt-1.5" />
    </>
  );

  return (
    <li className="py-1.5 pr-1 pl-4">
      <div className="flex min-h-12 items-center gap-1">
        {conModifiche ? (
          <div className="min-w-0 flex-1 py-1">{testo}</div>
        ) : (
          <button
            type="button"
            aria-expanded={aperto}
            onClick={() => setAperto(!aperto)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-1 text-left"
          >
            <span className="min-w-0 flex-1">{testo}</span>
            <IconaGiu
              className={`size-4 flex-none text-tenue transition-transform motion-reduce:transition-none ${aperto ? 'rotate-180' : ''}`}
            />
          </button>
        )}
        <Interruttore
          tono="primario"
          acceso={inSerieA}
          etichetta={`${nome} in Serie A`}
          modificato={modifica?.inSerieA !== undefined}
          onCambia={(v) => onCambia(c.id, 'inSerieA', v)}
        />
        <Interruttore
          tono="primario"
          acceso={convocato}
          etichetta={`${nome} convocato`}
          disabilitato={!convocabile && iniziale.contratto.convocato === convocato}
          modificato={modifica?.convocato !== undefined}
          onCambia={(v) => onCambia(c.id, 'convocato', v)}
        />
      </div>
      {aperto && !conModifiche && (
        <div className="flex flex-wrap gap-2 pt-1.5 pb-2">
          {azioni.map(([etichetta, query]) => (
            <Link
              key={etichetta}
              to={`/admin/mercato${query}`}
              className="flex h-9 items-center rounded-full bg-rialzo px-4 text-sm font-medium transition-colors hover:bg-attivo"
            >
              {etichetta}
            </Link>
          ))}
        </div>
      )}
    </li>
  );
}

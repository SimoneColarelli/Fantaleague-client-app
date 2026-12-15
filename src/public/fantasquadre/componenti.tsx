import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { Valori as ValoriLega } from '../../domain/lega';
import type { Parametri, Ruolo } from '../../domain/tipi';
import type { VistaGiocatore, VistaSquadra } from '../../shared/lega';
import { decimale, numero, percentualeConSegno } from '../../ui/formato';
import { IconaAttenzione } from '../../ui/Icone';
import { centraInFila } from '../../ui/scroll';

/** Selettore delle squadre: schede che scorrono di lato sul telefono. */
export function SchedeSquadre({ squadre, sceltaId }: { squadre: VistaSquadra[]; sceltaId: number }) {
  const scelta = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    centraInFila(scelta.current);
  }, [sceltaId]);

  return (
    <nav aria-label="Fantasquadre" className="-mx-4 border-b border-linea md:-mx-6 lg:mx-0">
      <ul className="senza-barra flex overflow-x-auto px-1 md:px-3 lg:-mx-3 lg:px-0">
        {squadre.map(({ squadra }) => {
          const attiva = squadra.id === sceltaId;
          return (
            <li key={squadra.id} className="flex-none">
              <Link
                ref={attiva ? scelta : undefined}
                to={`/?squadra=${squadra.id}`}
                replace
                aria-current={attiva ? 'true' : undefined}
                className={`relative flex h-11 items-center px-3 text-sm whitespace-nowrap transition-colors ${
                  attiva ? 'font-medium text-testo' : 'text-tenue hover:text-secondario'
                }`}
              >
                {squadra.nome}
                {attiva && (
                  <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-testo" />
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** La riga sotto il nome: gli avvisi sulla rosa, o che è tutto in regola. */
export function Esito({ vista, mercatoAperto }: { vista: VistaSquadra; mercatoAperto: boolean }) {
  const r = vista.riepilogo;
  if (mercatoAperto) {
    return <p>Mercato aperto: gli avvisi sulla rosa riprendono alla chiusura.</p>;
  }
  if (vista.avvisi.length === 0) {
    return (
      <p>
        Rosa in regola: {r.rosa} in rosa, {r.convocati} convocati, {r.portieriRosa}{' '}
        {r.portieriRosa === 1 ? 'portiere' : 'portieri'}.
      </p>
    );
  }
  return (
    <ul className="space-y-1">
      {vista.avvisi.map((avviso) => (
        <li key={avviso} className="flex items-start gap-2 text-avviso">
          <IconaAttenzione className="mt-0.5 size-4 flex-none" />
          {avviso}
        </li>
      ))}
    </ul>
  );
}

function Valore({
  etichetta,
  valore,
  scostamento,
  media,
  principale = false,
  className = '',
}: {
  etichetta: string;
  valore: number;
  scostamento: number;
  media: number;
  principale?: boolean;
  className?: string;
}) {
  const arrotondato = Math.round(scostamento * 10) / 10;
  const colore = arrotondato > 0 ? 'text-positivo' : arrotondato < 0 ? 'text-negativo' : 'text-secondario';
  return (
    <div className={`px-5 py-4 ${className}`}>
      <p className="text-sm text-secondario">{etichetta}</p>
      <p
        className={`num mt-1 font-semibold tracking-tight ${principale ? 'text-[32px] leading-10' : 'text-2xl leading-8 md:mt-3'}`}
      >
        {numero(valore)}
      </p>
      <p className="mt-1 text-[13px] text-tenue">
        <span className={`num font-medium ${colore}`}>{percentualeConSegno(scostamento)}</span> sulla media di{' '}
        <span className="num">{decimale(media)}</span>
      </p>
    </div>
  );
}

/** FM, valore rosa e patrimonio, con lo scostamento dalla media di lega (§5.15). */
export function Valori({ vista, medie }: { vista: VistaSquadra; medie: ValoriLega }) {
  const { valori, scostamenti } = vista;
  return (
    <section aria-label="FM e valori" className="grid grid-cols-2 rounded-2xl bg-superficie md:grid-cols-3">
      <Valore
        etichetta="FM disponibili"
        valore={valori.fm}
        scostamento={scostamenti.fm}
        media={medie.fm}
        principale
        className="col-span-2 border-b border-linea md:col-span-1 md:border-r md:border-b-0"
      />
      <Valore
        etichetta="Valore rosa"
        valore={valori.valoreRosa}
        scostamento={scostamenti.valoreRosa}
        media={medie.valoreRosa}
        className="border-r border-linea"
      />
      <Valore
        etichetta="Patrimonio"
        valore={valori.patrimonio}
        scostamento={scostamenti.patrimonio}
        media={medie.patrimonio}
      />
    </section>
  );
}

const ORDINE_RUOLI: readonly Ruolo[] = ['P', 'D', 'C', 'A'];

function Casella({ g }: { g: VistaGiocatore }) {
  const convocato = g.stato === 'convocato';
  return (
    <span
      title={`${g.contratto.giocatore.nome}: ${convocato ? 'convocato' : 'non convocato'}`}
      className={`h-7 min-w-[3px] flex-1 rounded-[3px] ${convocato ? 'bg-dato' : 'bg-spento'}`}
    />
  );
}

/**
 * La rosa in caselle: una casella per giocatore in rosa, raggruppate per
 * ruolo, i convocati in blu; le caselle tratteggiate sono i posti liberi
 * fino al massimo della rosa.
 */
export function RosaInCaselle({
  vista,
  parametri,
  mercatoAperto,
  className = '',
}: {
  vista: VistaSquadra;
  parametri: Parametri;
  mercatoAperto: boolean;
  className?: string;
}) {
  const inRosa = vista.lista.filter((g) => g.stato !== 'fuori_serie_a');
  const gruppi = ORDINE_RUOLI.map((ruolo) => ({
    ruolo,
    voci: inRosa
      .filter((g) => g.contratto.giocatore.ruolo === ruolo)
      .sort((a, b) => Number(b.stato === 'convocato') - Number(a.stato === 'convocato')),
  })).filter((g) => g.voci.length > 0);
  const { rosa, convocati, portieriRosa, portieriConvocati } = vista.riepilogo;
  const nonConvocati = rosa - convocati;
  const liberi = Math.max(0, parametri.maxRosa - rosa);
  const descrizione = `${rosa} giocatori in rosa su ${parametri.maxRosa}: ${convocati} convocati, ${nonConvocati} non convocati, ${liberi} posti liberi.`;

  return (
    <section aria-labelledby="titolo-rosa" className={`rounded-2xl bg-superficie p-5 ${className}`}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="titolo-rosa" className="text-base font-semibold">
          Rosa e convocati
        </h2>
        <p className="num text-sm text-secondario">
          <span className="text-testo">{rosa}</span> su {parametri.maxRosa}
        </p>
      </div>

      <div role="img" aria-label={descrizione} className="mt-4 flex gap-1.5">
        {gruppi.map(({ ruolo, voci }) => (
          <div key={ruolo} className="flex min-w-0 flex-col gap-1.5" style={{ flexGrow: voci.length, flexBasis: 0 }}>
            <div className="flex gap-0.5">
              {voci.map((g) => (
                <Casella key={g.contratto.id} g={g} />
              ))}
            </div>
            <span className="truncate text-xs text-tenue">
              {ruolo} <span className="num text-secondario">{voci.length}</span>
            </span>
          </div>
        ))}
        {liberi > 0 && (
          <div className="flex min-w-0 flex-col gap-1.5" style={{ flexGrow: liberi, flexBasis: 0 }}>
            <div className="flex gap-0.5">
              {Array.from({ length: liberi }, (_, i) => (
                <span key={i} className="h-7 min-w-[3px] flex-1 rounded-[3px] border border-dashed border-controllo" />
              ))}
            </div>
            <span className="truncate text-xs text-tenue">Liberi</span>
          </div>
        )}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-secondario">
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-dato" />
          <span className="num text-testo">{convocati}</span> convocati
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] bg-spento" />
          <span className="num text-testo">{nonConvocati}</span> non convocati
        </li>
        <li className="flex items-center gap-2">
          <span aria-hidden="true" className="size-2.5 rounded-[2px] border border-dashed border-controllo" />
          <span className="num text-testo">{liberi}</span> posti liberi
        </li>
      </ul>

      <dl className="mt-4 grid gap-x-6 gap-y-1.5 border-t border-linea pt-4 text-sm sm:grid-cols-2 lg:grid-cols-1">
        <div className="flex justify-between gap-3">
          <dt className="text-secondario">Cambi dei convocati</dt>
          <dd className="num">
            {mercatoAperto ? 'liberi' : `${vista.cambiUsati} su ${parametri.maxCambiNonMercato}`}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-secondario">Portieri in rosa e convocati</dt>
          <dd className="num">
            {portieriRosa} e {portieriConvocati}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-secondario">Limiti della rosa</dt>
          <dd className="num">
            {parametri.minRosa}–{parametri.maxRosa}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-secondario">Limiti dei convocati</dt>
          <dd className="num">
            {parametri.minConvocati}–{parametri.maxConvocati}
          </dd>
        </div>
      </dl>
    </section>
  );
}

/** Prestiti, giocatori fuori dalla Serie A e palmarès. */
export function PrestitiPalmares({ vista, className = '' }: { vista: VistaSquadra; className?: string }) {
  const r = vista.riepilogo;
  const q = vista.squadra;
  const gruppi: { titolo: string; righe: [string, number][] }[] = [
    {
      titolo: 'Prestiti',
      righe: [
        ['Presi da altre squadre', r.inPrestitoDaAltri],
        ['Prestati ad altre squadre', r.inPrestitoAltrove],
        ['Di proprietà fuori dalla Serie A', r.fuoriSerieA],
      ],
    },
    {
      titolo: 'Palmarès',
      righe: [
        ['Campionati', q.campionati],
        ['Coppe', q.coppe],
        ['Supercoppe', q.supercoppe],
      ],
    },
  ];
  return (
    <section aria-label="Prestiti e palmarès" className={`rounded-2xl bg-superficie p-5 ${className}`}>
      {gruppi.map(({ titolo, righe }, i) => (
        <div key={titolo} className={i > 0 ? 'mt-5' : ''}>
          <h2 className="text-base font-semibold">{titolo}</h2>
          <dl className="mt-2">
            {righe.map(([etichetta, valore]) => (
              <div key={etichetta} className="flex h-8 items-center justify-between gap-3 text-sm">
                <dt className="text-secondario">{etichetta}</dt>
                <dd className="num">{numero(valore)}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </section>
  );
}

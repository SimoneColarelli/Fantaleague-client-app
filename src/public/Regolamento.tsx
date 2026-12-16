import { useQuery } from '@tanstack/react-query';
import type { Element } from 'hast';
import { useDeferredValue, useId, useMemo, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { messaggioErrore } from '../dati/api';
import { queryDati, queryRegolamento } from '../dati/query';
import type { Fascia } from '../domain/tipi';
import { Barra, BloccoErrore, TitoloPagina } from '../ui/comuni';
import { data, numero } from '../ui/formato';
import { CampoRicerca } from '../ui/filtri';
import { IconaGiu } from '../ui/Icone';
import { TestataPannello } from '../ui/Pannello';
import { semplice } from '../ui/testo';
import {
  BLOCCO_CENTRATO,
  BLOCCO_TABELLA_FASCE,
  leggiRegolamento,
  rehypeEvidenzia,
  rehypeIdTitoli,
  testoDi,
  type Sezione,
  type VoceIndice,
} from './regolamento/testo';

const dueDecimali = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 });

/** FM per punto di dq, con il segno: "+21,5", "−3". */
function fmPerPunto(n: number): string {
  if (n === 0) return '0';
  return `${n > 0 ? '+' : '\u2212'}${dueDecimali.format(Math.abs(n))}`;
}

/** La tabella fasce del regolamento, generata dai parametri attuali. */
function TabellaFasce({ fasce }: { fasce: Fascia[] | undefined }) {
  if (!fasce) {
    return <p className="text-sm text-secondario">La tabella delle fasce compare quando i dati sono scaricati.</p>;
  }
  return (
    <figure className="my-5 rounded-2xl bg-rialzo px-4 pt-2 pb-3">
      <table className="num w-full border-collapse text-sm">
        <thead>
          <tr>
            <th scope="col" className="!text-right">
              Fascia
            </th>
            <th scope="col" className="!text-right">
              Valore
            </th>
            <th scope="col" className="!text-right">
              dq positivo
            </th>
            <th scope="col" className="!pr-0 !text-right">
              dq negativo
            </th>
          </tr>
        </thead>
        <tbody>
          {fasce.map((f) => (
            <tr key={f.numero}>
              <td className="num text-right">{f.numero}</td>
              <td className="num text-right">
                {f.valoreMax === null ? `da ${numero(f.valoreMin)}` : `${numero(f.valoreMin)}–${numero(f.valoreMax)}`}
              </td>
              <td className="num text-right">{fmPerPunto(f.dqPiu)}</td>
              <td className="num !pr-0 text-right">{fmPerPunto(f.dqMeno)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <figcaption className="mt-2 text-[13px] text-secondario">
        FM che il valore di svincolo guadagna o perde per ogni punto di delta q, secondo la fascia. Tabella generata dai
        parametri attuali della lega.
      </figcaption>
    </figure>
  );
}

function linguaggio(nodo: Element | undefined): string | null {
  const codice = nodo?.children[0];
  if (!codice || codice.type !== 'element') return null;
  const classi = codice.properties.className;
  const prima = Array.isArray(classi) ? String(classi[0] ?? '') : '';
  return prima.startsWith('language-') ? prima.slice('language-'.length) : null;
}

/** Il markdown di una sezione: i titoli scendono di un livello, perché l'h1 è il titolo della pagina. */
function TestoSezione({ sezione, cerca, fasce }: { sezione: Sezione; cerca: string; fasce: Fascia[] | undefined }) {
  const titolo =
    (Tag: 'h2' | 'h3' | 'h4') =>
    ({ node: _, ...props }: ComponentPropsWithoutRef<'h2'> & { node?: Element }) => <Tag {...props} />;

  const componenti: Components = {
    h1: titolo('h2'),
    h2: titolo('h3'),
    h3: titolo('h4'),
    h4: titolo('h4'),
    pre: ({ node, children }) => {
      const lingua = linguaggio(node);
      if (lingua === BLOCCO_TABELLA_FASCE) return <TabellaFasce fasce={fasce} />;
      if (lingua === BLOCCO_CENTRATO) {
        return (
          <div className="my-5 rounded-2xl bg-rialzo px-5 py-4 text-center">
            <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeEvidenzia, { cerca }]]}>
              {testoDi(node?.children[0])}
            </Markdown>
          </div>
        );
      }
      return <pre className="overflow-x-auto rounded-2xl bg-rialzo p-4 text-sm">{children}</pre>;
    },
  };

  return (
    <Markdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[
        [rehypeIdTitoli, { primoTitolo: sezione.primoTitolo }],
        [rehypeEvidenzia, { cerca }],
      ]}
      components={componenti}
    >
      {sezione.markdown}
    </Markdown>
  );
}

/** Indice di lato, sui desktop: resta fermo mentre il testo scorre. */
function Indice({ voci }: { voci: VoceIndice[] }) {
  return (
    <ul className="space-y-0.5 text-sm">
      {voci.map((v) => (
        <li key={v.id}>
          <a
            href={`#${v.id}`}
            className={`block rounded-xl py-1.5 transition-colors hover:bg-superficie hover:text-testo ${
              v.livello === 1 ? 'px-3 text-secondario' : 'pr-3 pl-6 text-tenue'
            }`}
          >
            {v.testo}
          </a>
        </li>
      ))}
    </ul>
  );
}

/**
 * Indice sul telefono: una pillola accanto alla ricerca che apre l'elenco in
 * un pannello dal basso. Toccando una voce il pannello si chiude e la pagina
 * va alla sezione.
 */
function IndiceInPannello({ voci }: { voci: VoceIndice[] }) {
  const ref = useRef<HTMLDialogElement>(null);
  const idTitolo = useId();
  const chiudi = () => ref.current?.close();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        disabled={voci.length === 0}
        onClick={() => ref.current?.showModal()}
        className="flex h-11 items-center gap-2 rounded-full bg-superficie pr-3.5 pl-4 text-sm font-medium transition-colors hover:bg-rialzo active:bg-attivo disabled:opacity-50 lg:hidden"
      >
        Indice
        <IconaGiu className="size-4 flex-none text-secondario" />
      </button>
      <dialog
        ref={ref}
        className="pannello pannello-scelta"
        aria-labelledby={idTitolo}
        onClick={(e) => {
          // Un clic fuori dal pannello (sullo sfondo) lo chiude.
          if (e.target === e.currentTarget) chiudi();
        }}
      >
        <TestataPannello id={idTitolo} titolo="Indice" onChiudi={chiudi} />
        <ul className="px-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {voci.map((v) => (
            <li key={v.id}>
              {/* Il pannello si chiude prima che il link porti alla sezione. */}
              <a
                href={`#${v.id}`}
                onClick={chiudi}
                className={`flex items-center rounded-2xl transition-colors hover:bg-rialzo active:bg-attivo ${
                  v.livello === 1 ? 'min-h-12 px-3 text-base font-medium' : 'min-h-10 pr-3 pl-7 text-sm text-secondario'
                }`}
              >
                {v.testo}
              </a>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}

export function Regolamento() {
  const regolamento = useQuery(queryRegolamento);
  const { data: dati } = useQuery(queryDati);
  const [cerca, setCerca] = useState('');
  const cercaDifferita = useDeferredValue(cerca);

  const letto = useMemo(
    () => (regolamento.data ? leggiRegolamento(regolamento.data.markdown) : null),
    [regolamento.data],
  );

  const cercato = semplice(cercaDifferita.trim());
  const visibili = letto ? letto.sezioni.filter((s) => !cercato || s.testoRicerca.includes(cercato)) : [];
  const indice = visibili.flatMap((s) => s.indice);

  const sottotitolo = [
    letto?.sottotitolo,
    regolamento.data?.caricatoIl ? `aggiornato il ${data(regolamento.data.caricatoIl.slice(0, 10))}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  let corpo;
  if (letto && letto.sezioni.length > 0) {
    corpo = (
      <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="Indice del regolamento" className="hidden lg:block">
          <div className="sticky top-8 max-h-[calc(100dvh-4rem)] overflow-y-auto pb-6">
            <p className="px-3 pb-2 text-sm font-semibold">Indice</p>
            <Indice voci={indice} />
          </div>
        </nav>

        <div className="min-w-0">
          <div className="flex gap-2">
            <CampoRicerca
              etichetta="Cerca nel regolamento"
              valore={cerca}
              onCambia={setCerca}
              segnaposto="Cerca nel regolamento"
              className="min-w-0 flex-1"
            />
            <IndiceInPannello voci={indice} />
          </div>

          <p className="num mt-3 text-[13px] text-tenue" aria-live="polite">
            {cercato
              ? `«${cercaDifferita.trim()}» compare in ${visibili.length} ${visibili.length === 1 ? 'sezione' : 'sezioni'} su ${letto.sezioni.length}.`
              : `${letto.sezioni.length} sezioni`}
          </p>

          {visibili.length > 0 ? (
            <article className="prosa mt-6 max-w-[72ch]">
              {visibili.map((s) => (
                <TestoSezione key={s.primoTitolo} sezione={s} cerca={cercaDifferita} fasce={dati?.fasce} />
              ))}
            </article>
          ) : (
            <p className="mt-4 rounded-3xl bg-superficie px-5 py-8 text-center text-sm text-secondario">
              Nessuna sezione contiene «{cercaDifferita.trim()}».
            </p>
          )}
        </div>
      </div>
    );
  } else if (regolamento.data) {
    corpo = (
      <p className="rounded-3xl bg-superficie px-5 py-8 text-center text-sm text-secondario">
        Il regolamento non è ancora stato caricato.
      </p>
    );
  } else if (regolamento.isError) {
    corpo = (
      <BloccoErrore messaggio={messaggioErrore(regolamento.error)} onRiprova={() => void regolamento.refetch()} />
    );
  } else {
    corpo = (
      <div aria-busy="true" aria-label="Caricamento del regolamento" className="max-w-[72ch] space-y-3">
        <Barra className="h-11 rounded-full" />
        <Barra className="h-5 w-1/4" />
        <Barra className="h-40 rounded-3xl" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <TitoloPagina titolo={letto?.titolo ?? 'Regolamento'} sottotitolo={sottotitolo || undefined} />
      {corpo}
    </div>
  );
}

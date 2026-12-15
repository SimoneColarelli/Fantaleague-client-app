import { useQuery } from '@tanstack/react-query';
import type { Element } from 'hast';
import { useDeferredValue, useMemo, useState, type ComponentPropsWithoutRef } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { messaggioErrore } from '../dati/api';
import { queryDati, queryRegolamento } from '../dati/query';
import type { Fascia } from '../domain/tipi';
import { Barra, BloccoErrore, StatoDati, TitoloPagina } from '../ui/comuni';
import { data, numero } from '../ui/formato';
import { IconaCerca, IconaChiudi, IconaGiu } from '../ui/Icone';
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
    <figure className="my-5 rounded-xl bg-rialzo px-4 pt-2 pb-3">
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
        FM che il valore di svincolo guadagna o perde per ogni punto di delta q, secondo la fascia. Tabella generata
        dai parametri attuali della lega.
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
          <div className="my-5 rounded-xl bg-rialzo px-5 py-4 text-center">
            <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[[rehypeEvidenzia, { cerca }]]}>
              {testoDi(node?.children[0])}
            </Markdown>
          </div>
        );
      }
      return <pre className="overflow-x-auto rounded-xl bg-rialzo p-4 text-sm">{children}</pre>;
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

function Indice({ voci, onScelta }: { voci: VoceIndice[]; onScelta?: () => void }) {
  return (
    <ul className="space-y-0.5 text-sm">
      {voci.map((v) => (
        <li key={v.id}>
          <a
            href={`#${v.id}`}
            onClick={onScelta}
            className={`block rounded-lg py-1.5 transition-colors hover:text-testo ${
              v.livello === 1 ? 'px-2 text-secondario' : 'pr-2 pl-5 text-tenue'
            }`}
          >
            {v.testo}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function Regolamento() {
  const regolamento = useQuery(queryRegolamento);
  const { data: dati } = useQuery(queryDati);
  const [cerca, setCerca] = useState('');
  const cercaDifferita = useDeferredValue(cerca);
  const [indiceAperto, setIndiceAperto] = useState(false);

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
            <p className="px-2 pb-2 text-sm font-semibold">Indice</p>
            <Indice voci={indice} />
          </div>
        </nav>

        <div className="min-w-0">
          <div className="relative">
            <label className="relative block">
              <span className="sr-only">Cerca nel regolamento</span>
              <IconaCerca className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-secondario" />
              <input
                type="search"
                value={cerca}
                onChange={(e) => setCerca(e.target.value)}
                placeholder="Cerca nel regolamento"
                enterKeyHint="search"
                className="h-10 w-full rounded-full bg-superficie pr-10 pl-10 text-sm text-testo transition-colors outline-none hover:bg-rialzo focus-visible:outline-2 focus-visible:outline-testo [&::-webkit-search-cancel-button]:hidden"
              />
            </label>
            {cerca && (
              <button
                type="button"
                onClick={() => setCerca('')}
                aria-label="Cancella la ricerca"
                className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-full text-secondario hover:text-testo"
              >
                <IconaChiudi className="size-4" />
              </button>
            )}
          </div>

          <p className="mt-2 text-xs text-tenue" aria-live="polite">
            {cercato
              ? `«${cercaDifferita.trim()}» compare in ${visibili.length} ${visibili.length === 1 ? 'sezione' : 'sezioni'} su ${letto.sezioni.length}.`
              : `${letto.sezioni.length} sezioni.`}
          </p>

          <div className="mt-3 rounded-2xl bg-superficie lg:hidden">
            <button
              type="button"
              aria-expanded={indiceAperto}
              onClick={() => setIndiceAperto((a) => !a)}
              className="flex h-12 w-full items-center justify-between px-4 text-sm font-medium"
            >
              Indice
              <IconaGiu className={`size-4 text-secondario transition-transform ${indiceAperto ? 'rotate-180' : ''}`} />
            </button>
            {indiceAperto && (
              <div className="px-2 pb-3">
                <Indice voci={indice} onScelta={() => setIndiceAperto(false)} />
              </div>
            )}
          </div>

          {visibili.length > 0 ? (
            <article className="prosa mt-6 max-w-[72ch]">
              {visibili.map((s) => (
                <TestoSezione key={s.primoTitolo} sezione={s} cerca={cercaDifferita} fasce={dati?.fasce} />
              ))}
            </article>
          ) : (
            <p className="mt-6 rounded-2xl border border-dashed border-controllo px-5 py-4 text-sm text-secondario">
              Nessuna sezione contiene «{cercaDifferita.trim()}».
            </p>
          )}
        </div>
      </div>
    );
  } else if (regolamento.data) {
    corpo = (
      <p className="rounded-2xl border border-dashed border-controllo px-5 py-4 text-sm text-secondario">
        Il regolamento non è ancora stato caricato.
      </p>
    );
  } else if (regolamento.isError) {
    corpo = <BloccoErrore messaggio={messaggioErrore(regolamento.error)} onRiprova={() => void regolamento.refetch()} />;
  } else {
    corpo = (
      <div aria-busy="true" aria-label="Caricamento del regolamento" className="max-w-[72ch] space-y-3">
        <Barra className="h-10" />
        <Barra className="h-6 w-1/3" />
        <Barra className="h-24" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <TitoloPagina titolo={letto?.titolo ?? 'Regolamento'} sottotitolo={sottotitolo || undefined} azioni={<StatoDati />} />
      {corpo}
    </div>
  );
}

import type { Element, ElementContent, Root, Text } from 'hast';
import { SEGNAPOSTO_TABELLA_FASCE } from '../../shared/regolamento';
import { semplice, sempliceAllineato } from '../../ui/testo';

/** Linguaggi dei blocchi di codice che il lettore disegna a modo suo. */
export const BLOCCO_CENTRATO = 'centro';
export const BLOCCO_TABELLA_FASCE = 'tabella-fasce';

/**
 * Converte le estensioni del regolamento in blocchi di codice con un
 * linguaggio riconoscibile: `::: center … :::` diventa un blocco centrato,
 * il segnaposto della tabella fasce un blocco a sé.
 */
export function preparaMarkdown(md: string): string {
  return md
    .replace(/\r\n?/g, '\n')
    .replace(/^:::[ \t]*center[ \t]*\n([\s\S]*?)\n:::[ \t]*$/gm, (_, corpo: string) => {
      return `\`\`\`${BLOCCO_CENTRATO}\n${corpo.trim()}\n\`\`\``;
    })
    .replace(new RegExp(`^[ \\t]*${SEGNAPOSTO_TABELLA_FASCE.replace(/[{}]/g, '\\$&')}[ \\t]*$`, 'gm'), () => {
      return `\`\`\`${BLOCCO_TABELLA_FASCE}\n\`\`\``;
    });
}

/** Testo di un titolo senza la sintassi markdown: "**Generali**" → "Generali". */
export function testoTitolo(md: string): string {
  return md
    .replace(/\s+#+\s*$/, '')
    .replace(/[*_`]/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .trim();
}

export interface VoceIndice {
  id: string;
  livello: 1 | 2;
  testo: string;
}

export interface Sezione {
  markdown: string;
  /** Indice, nel documento, del primo titolo della sezione. */
  primoTitolo: number;
  /** Testo semplificato per la ricerca. */
  testoRicerca: string;
  indice: VoceIndice[];
}

export interface Regolamento {
  titolo: string | null;
  sottotitolo: string | null;
  sezioni: Sezione[];
}

export function idTitolo(n: number): string {
  return `sezione-${n + 1}`;
}

const TITOLO = /^(#{1,6})[ \t]+(.*)$/;

/**
 * Divide il regolamento in sezioni, una per ogni titolo di primo livello.
 * Il titolo iniziale (e il sottotitolo che lo segue) diventa il titolo della
 * pagina. I titoli si numerano in ordine, come fa `rehypeIdTitoli`.
 */
export function leggiRegolamento(sorgente: string): Regolamento {
  const righe = preparaMarkdown(sorgente).split('\n');

  let titolo: string | null = null;
  let sottotitolo: string | null = null;
  let inizio = 0;
  while (inizio < righe.length && righe[inizio]!.trim() === '') inizio++;
  const primo = TITOLO.exec(righe[inizio] ?? '');
  if (primo && primo[1] === '#') {
    titolo = testoTitolo(primo[2]!);
    inizio++;
    let dopo = inizio;
    while (dopo < righe.length && righe[dopo]!.trim() === '') dopo++;
    const secondo = TITOLO.exec(righe[dopo] ?? '');
    if (secondo && secondo[1] === '##') {
      sottotitolo = testoTitolo(secondo[2]!);
      inizio = dopo + 1;
    }
  }

  const sezioni: Sezione[] = [];
  let corrente: string[] = [];
  let indice: VoceIndice[] = [];
  let primoTitolo = 0;
  let titoli = 0;
  let inCodice = false;

  const chiudi = () => {
    const markdown = corrente.join('\n').trim();
    if (markdown) {
      sezioni.push({ markdown, primoTitolo, testoRicerca: semplice(markdown.replace(/[*_`#]/g, '')), indice });
    }
    corrente = [];
    indice = [];
    primoTitolo = titoli;
  };

  for (const riga of righe.slice(inizio)) {
    if (/^[ \t]*```/.test(riga)) inCodice = !inCodice;
    const t = inCodice ? null : TITOLO.exec(riga);
    if (t) {
      const livello = t[1]!.length;
      if (livello === 1) chiudi();
      if (livello <= 2) indice.push({ id: idTitolo(titoli), livello: livello as 1 | 2, testo: testoTitolo(t[2]!) });
      titoli++;
    }
    corrente.push(riga);
  }
  chiudi();

  return { titolo, sottotitolo, sezioni };
}

function visita(nodo: Root | Element, funzione: (figlio: ElementContent, padre: Root | Element, i: number) => number | void) {
  for (let i = 0; i < nodo.children.length; i++) {
    const figlio = nodo.children[i] as ElementContent;
    const salto = funzione(figlio, nodo, i);
    if (typeof salto === 'number') {
      i += salto;
      continue;
    }
    if (figlio.type === 'element') visita(figlio, funzione);
  }
}

/** Plugin rehype: dà ai titoli gli id `sezione-N`, numerati a partire da `primoTitolo`. */
export function rehypeIdTitoli({ primoTitolo }: { primoTitolo: number }) {
  return (albero: Root) => {
    let n = primoTitolo;
    visita(albero, (figlio) => {
      if (figlio.type === 'element' && /^h[1-6]$/.test(figlio.tagName)) {
        figlio.properties = { ...figlio.properties, id: idTitolo(n++) };
      }
    });
  };
}

/** Plugin rehype: evidenzia con `<mark>` le occorrenze della ricerca, senza badare a maiuscole e accenti. */
export function rehypeEvidenzia({ cerca }: { cerca: string }) {
  const cercato = semplice(cerca.trim());
  return (albero: Root) => {
    if (!cercato) return;
    visita(albero, (figlio, padre, i) => {
      if (figlio.type !== 'text') return;
      const testo = figlio.value;
      const confronto = sempliceAllineato(testo);
      const pezzi: ElementContent[] = [];
      let da = 0;
      let trovato = confronto.indexOf(cercato);
      while (trovato !== -1) {
        if (trovato > da) pezzi.push({ type: 'text', value: testo.slice(da, trovato) } satisfies Text);
        pezzi.push({
          type: 'element',
          tagName: 'mark',
          properties: {},
          children: [{ type: 'text', value: testo.slice(trovato, trovato + cercato.length) }],
        });
        da = trovato + cercato.length;
        trovato = confronto.indexOf(cercato, da);
      }
      if (pezzi.length === 0) return;
      if (da < testo.length) pezzi.push({ type: 'text', value: testo.slice(da) });
      padre.children.splice(i, 1, ...pezzi);
      return pezzi.length - 1;
    });
  };
}

/** Tutto il testo dentro un nodo. */
export function testoDi(nodo: ElementContent | undefined): string {
  if (!nodo) return '';
  if (nodo.type === 'text') return nodo.value;
  if (nodo.type === 'element') return nodo.children.map(testoDi).join('');
  return '';
}

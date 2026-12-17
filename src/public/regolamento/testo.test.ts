import { readFileSync } from 'node:fs';
import type { Root } from 'hast';
import { describe, expect, it } from 'vitest';
import { sostituisciImmagineTabellaFasce } from '../../shared/regolamento';
import { leggiRegolamento, preparaMarkdown, rehypeEvidenzia, rehypeIdTitoli, testoTitolo } from './testo';

describe('lettore del regolamento', () => {
  it('blocchi centrati e tabella fasce diventano blocchi riconoscibili', () => {
    const md = 'Prima\n\n::: center   \n**FORMULA**\n:::\n\n{{tabella-fasce}} \n\nDopo';
    expect(preparaMarkdown(md)).toBe('Prima\n\n```centro\n**FORMULA**\n```\n\n```tabella-fasce\n```\n\nDopo');
  });

  it('titoli senza sintassi', () => {
    expect(testoTitolo('**Generali**')).toBe('Generali');
    expect(testoTitolo('Modalità di gioco ##')).toBe('Modalità di gioco');
  });

  it('il regolamento vero: titolo, sezioni, indice e numerazione dei titoli', () => {
    const sorgente = sostituisciImmagineTabellaFasce(readFileSync('legacy/regolamento.md', 'utf8')).markdown;
    const r = leggiRegolamento(sorgente);
    expect(r.titolo).toBe('Regolamento ufficiale');
    expect(r.sottotitolo).toBe('Magic Fantalega Stagione 2026-27');
    expect(r.sezioni.map((s) => s.indice[0]?.testo)).toEqual([
      'Generali',
      'Composizione rose e lista di convocati',
      'Mercato',
      'Formazioni',
      'Gestione voti e gestione bonus/malus',
      'Gestione partite sospese e/o rinviate',
      'Modalità di gioco',
      'Competizioni',
      'Magic Cup 2026-27',
      'Supplementari e rigori',
      'Gestione FM',
      'Pagamenti e montepremi',
    ]);
    const mercato = r.sezioni[2]!;
    expect(mercato.indice.map((v) => `${v.livello} ${v.testo}`)).toEqual([
      '1 Mercato',
      '2 Contratti',
      '2 Aste',
      '2 Mercato interno',
      '2 Valori e quotazioni dei giocatori',
    ]);
    // I titoli si numerano di seguito, compresi quelli di terzo livello.
    expect(r.sezioni[0]!.primoTitolo).toBe(0);
    expect(r.sezioni[0]!.indice[0]!.id).toBe('sezione-1');
    expect(r.sezioni[3]!.primoTitolo).toBe(r.sezioni[2]!.primoTitolo + 6);
    expect(mercato.markdown).toContain('```tabella-fasce');
    expect(mercato.markdown).toContain('```centro');
  });

  it('id dei titoli ed evidenziazione della ricerca', () => {
    const albero: Root = {
      type: 'root',
      children: [
        { type: 'element', tagName: 'h1', properties: {}, children: [{ type: 'text', value: 'Mercato' }] },
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [{ type: 'text', value: 'La qualità del mercato è QUALITA' }],
        },
      ],
    };
    rehypeIdTitoli({ primoTitolo: 4 })(albero);
    rehypeEvidenzia({ cerca: 'qualita' })(albero);
    expect(albero.children[0]).toMatchObject({ properties: { id: 'sezione-5' } });
    const p = albero.children[1] as { children: { type: string; value?: string; children?: { value: string }[] }[] };
    expect(p.children.map((c) => (c.type === 'text' ? c.value : `[${c.children![0]!.value}]`))).toEqual([
      'La ',
      '[qualità]',
      ' del mercato è ',
      '[QUALITA]',
    ]);
  });
});

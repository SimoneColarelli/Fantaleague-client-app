// Versioni del marchio usate dall'app, ricavate dagli originali in
// public/icons (magic-league-logotipo, -pittogramma, -completo).
//
// Gli originali hanno il segno blu notte, lo stesso colore dello sfondo
// dell'app: per il tema scuro il segno diventa chiaro, mentre la dicitura
// resta nel blu dei dati. Il disegno non cambia: si ritagliano i margini,
// si cambia colore e si ridimensiona.
//
// Uso: npm run marchio (da rilanciare se cambiano gli originali).
// Nessuna dipendenza: i PNG si leggono e scrivono con zlib.

import { readFileSync, writeFileSync } from 'node:fs';
import { deflateSync, inflateSync } from 'node:zlib';

const CARTELLA = 'public/icons';
const FONDO: Rgb = [0x0f, 0x1d, 0x2e]; // --color-fondo
const CHIARO: Rgb = [0xf8, 0xfa, 0xfc]; // --color-testo
const BLU: Rgb = [0x60, 0xa5, 0xfa]; // --color-dato

type Rgb = [number, number, number];

/** RGBA a 8 bit, non premoltiplicato. */
interface Immagine {
  w: number;
  h: number;
  px: Uint8ClampedArray;
}

// ——— PNG ———

function leggiPng(percorso: string): Immagine {
  const b = readFileSync(percorso);
  let pos = 8;
  let w = 0;
  let h = 0;
  let canali = 0;
  const idat: Buffer[] = [];
  while (pos < b.length) {
    const lunghezza = b.readUInt32BE(pos);
    const nome = b.toString('ascii', pos + 4, pos + 8);
    const dati = b.subarray(pos + 8, pos + 8 + lunghezza);
    if (nome === 'IHDR') {
      w = dati.readUInt32BE(0);
      h = dati.readUInt32BE(4);
      const profondita = dati[8];
      canali = ({ 2: 3, 6: 4 } as Record<number, number>)[dati[9]!] ?? 0;
      if (profondita !== 8 || !canali || dati[12] !== 0)
        throw new Error(`${percorso}: serve un PNG RGB o RGBA a 8 bit`);
    }
    if (nome === 'IDAT') idat.push(dati);
    pos += 12 + lunghezza;
  }

  const grezzi = inflateSync(Buffer.concat(idat));
  const riga = w * canali;
  const px = new Uint8ClampedArray(w * h * 4);
  let precedente = new Uint8Array(riga);
  for (let y = 0; y < h; y++) {
    const filtro = grezzi[y * (riga + 1)];
    const sorgente = grezzi.subarray(y * (riga + 1) + 1, (y + 1) * (riga + 1));
    const corrente = new Uint8Array(riga);
    for (let x = 0; x < riga; x++) {
      const a = x >= canali ? corrente[x - canali]! : 0;
      const su = precedente[x]!;
      const c = x >= canali ? precedente[x - canali]! : 0;
      let v = sorgente[x]!;
      if (filtro === 1) v += a;
      else if (filtro === 2) v += su;
      else if (filtro === 3) v += (a + su) >> 1;
      else if (filtro === 4) {
        const p = a + su - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - su);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? su : c;
      }
      corrente[x] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      px[i] = corrente[x * canali]!;
      px[i + 1] = corrente[x * canali + 1]!;
      px[i + 2] = corrente[x * canali + 2]!;
      px[i + 3] = canali === 4 ? corrente[x * canali + 3]! : 255;
    }
    precedente = corrente;
  }
  return { w, h, px };
}

const TABELLA_CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc(dati: Buffer): number {
  let c = 0xffffffff;
  for (const byte of dati) c = TABELLA_CRC[(c ^ byte) & 255]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function blocco(nome: string, dati: Buffer): Buffer {
  const testa = Buffer.alloc(8);
  testa.writeUInt32BE(dati.length, 0);
  testa.write(nome, 4, 'ascii');
  const coda = Buffer.alloc(4);
  coda.writeUInt32BE(crc(Buffer.concat([testa.subarray(4), dati])), 0);
  return Buffer.concat([testa, dati, coda]);
}

function scriviPng(nome: string, img: Immagine): void {
  const intestazione = Buffer.alloc(13);
  intestazione.writeUInt32BE(img.w, 0);
  intestazione.writeUInt32BE(img.h, 4);
  intestazione[8] = 8;
  intestazione[9] = 6; // RGBA
  // Filtro "sub" su ogni riga: comprime bene le grandi zone di colore uniforme.
  const riga = img.w * 4;
  const grezzi = Buffer.alloc((riga + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    grezzi[y * (riga + 1)] = 1;
    for (let x = 0; x < riga; x++) {
      const v = img.px[y * riga + x]!;
      const a = x >= 4 ? img.px[y * riga + x - 4]! : 0;
      grezzi[y * (riga + 1) + 1 + x] = (v - a) & 255;
    }
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    blocco('IHDR', intestazione),
    blocco('IDAT', deflateSync(grezzi, { level: 9 })),
    blocco('IEND', Buffer.alloc(0)),
  ]);
  writeFileSync(`${CARTELLA}/${nome}`, png);
  console.log(`${nome}: ${img.w}×${img.h}, ${Math.round(png.length / 1024)} KB`);
}

// ——— Trasformazioni ———

/**
 * Il segno blu notte diventa chiaro, la dicitura blu resta blu. Si guarda
 * il colore originale del pixel: il blu ha la componente blu ben sopra la
 * rossa, il segno no (anche sui bordi semitrasparenti).
 */
function perTemaScuro(img: Immagine): Immagine {
  const px = new Uint8ClampedArray(img.px);
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const colore = px[i + 2]! - px[i]! > 40 ? BLU : CHIARO;
    px[i] = colore[0];
    px[i + 1] = colore[1];
    px[i + 2] = colore[2];
  }
  return { ...img, px };
}

/** Ritaglia ai pixel visibili, con un margine in proporzione alla figura. */
function ritaglia(img: Immagine, margine = 0.02): Immagine {
  let x0 = img.w;
  let y0 = img.h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (img.px[(y * img.w + x) * 4 + 3]! < 8) continue;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
  }
  const m = Math.round(Math.max(x1 - x0, y1 - y0) * margine);
  x0 = Math.max(0, x0 - m);
  y0 = Math.max(0, y0 - m);
  x1 = Math.min(img.w - 1, x1 + m);
  y1 = Math.min(img.h - 1, y1 + m);
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    px.set(img.px.subarray(((y0 + y) * img.w + x0) * 4, ((y0 + y) * img.w + x1 + 1) * 4), y * w * 4);
  }
  return { w, h, px };
}

/** Riduzione per media delle aree, sui colori premoltiplicati per l'alfa (niente aloni ai bordi). */
function ridimensiona(img: Immagine, w: number, h: number): Immagine {
  const lungo = (n: number, da: number, a: number, passo: (i: number, j: number, peso: number) => void) => {
    const scala = da / a;
    for (let j = 0; j < a; j++) {
      const inizio = j * scala;
      const fine = inizio + scala;
      for (let i = Math.floor(inizio); i < Math.min(da, Math.ceil(fine)); i++) {
        const peso = Math.min(fine, i + 1) - Math.max(inizio, i);
        if (peso > 0) passo(i, j, peso / scala);
      }
    }
    void n;
  };

  const sorgente = new Float64Array(img.w * img.h * 4);
  for (let i = 0; i < img.w * img.h; i++) {
    const a = img.px[i * 4 + 3]! / 255;
    sorgente[i * 4] = img.px[i * 4]! * a;
    sorgente[i * 4 + 1] = img.px[i * 4 + 1]! * a;
    sorgente[i * 4 + 2] = img.px[i * 4 + 2]! * a;
    sorgente[i * 4 + 3] = a;
  }
  const orizzontale = new Float64Array(w * img.h * 4);
  for (let y = 0; y < img.h; y++) {
    lungo(y, img.w, w, (i, j, peso) => {
      for (let k = 0; k < 4; k++) orizzontale[(y * w + j) * 4 + k]! += sorgente[(y * img.w + i) * 4 + k]! * peso;
    });
  }
  const finale = new Float64Array(w * h * 4);
  for (let x = 0; x < w; x++) {
    lungo(x, img.h, h, (i, j, peso) => {
      for (let k = 0; k < 4; k++) finale[(j * w + x) * 4 + k]! += orizzontale[(i * w + x) * 4 + k]! * peso;
    });
  }
  const px = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const a = finale[i * 4 + 3]!;
    px[i * 4 + 3] = Math.round(a * 255);
    if (a > 0) for (let k = 0; k < 3; k++) px[i * 4 + k] = Math.round(finale[i * 4 + k]! / a);
  }
  return { w, h, px };
}

/** Riduce perché il lato più lungo misuri `lato`. */
function entro(img: Immagine, lato: number): Immagine {
  const scala = lato / Math.max(img.w, img.h);
  return ridimensiona(img, Math.round(img.w * scala), Math.round(img.h * scala));
}

/** Icona quadrata: figura centrata su fondo pieno, grande `quota` del lato. */
function icona(figura: Immagine, lato: number, quota: number, fondo: Rgb = FONDO): Immagine {
  const f = entro(figura, Math.round(lato * quota));
  const px = new Uint8ClampedArray(lato * lato * 4);
  for (let i = 0; i < lato * lato; i++) px.set([...fondo, 255], i * 4);
  const ox = Math.round((lato - f.w) / 2);
  const oy = Math.round((lato - f.h) / 2);
  for (let y = 0; y < f.h; y++) {
    for (let x = 0; x < f.w; x++) {
      const s = (y * f.w + x) * 4;
      const d = ((oy + y) * lato + ox + x) * 4;
      const a = f.px[s + 3]! / 255;
      for (let k = 0; k < 3; k++) px[d + k] = Math.round(f.px[s + k]! * a + px[d + k]! * (1 - a));
    }
  }
  return { w: lato, h: lato, px };
}

// ——— Uscite ———

const originale = (nome: string) => perTemaScuro(ritaglia(leggiPng(`${CARTELLA}/magic-league-${nome}.png`)));
const pittogramma = originale('pittogramma');
const logotipo = originale('logotipo');
const completo = originale('completo');

// Per l'interfaccia, su sfondo trasparente: abbastanza grandi per gli schermi ad alta densità.
scriviPng('pittogramma.png', entro(pittogramma, 192));
scriviPng('logotipo.png', entro(logotipo, 960));
scriviPng('completo.png', entro(completo, 720));

// App installata, telefono e scheda del browser: pittogramma chiaro su fondo blu notte.
scriviPng('icon-192.png', icona(pittogramma, 192, 0.74));
scriviPng('icon-512.png', icona(pittogramma, 512, 0.74));
// Le icone "maskable" possono essere ritagliate a cerchio: la figura sta nella zona sicura.
scriviPng('icon-maskable-512.png', icona(pittogramma, 512, 0.56));
scriviPng('apple-touch-icon.png', icona(pittogramma, 180, 0.7));
scriviPng('favicon-32.png', icona(pittogramma, 32, 0.88));

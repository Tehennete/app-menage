/*
 * La toile des pièces : une grille de pixels, les couleurs, et de quoi dessiner un meuble comme dans un jeu.
 *
 * Trois règles tiennent tous les dessins ensemble, comme dans le pixel art des jeux :
 *  - une seule lumière, en haut à gauche : reflet en haut et à gauche, ombre en bas et à droite ;
 *  - une seule règle de contour : chaque meuble est cerné d'un trait sombre de sa propre teinte (jamais du noir) ;
 *  - des ombres qui tirent vers le violet et des reflets vers le jaune, plutôt que du gris.
 */

export type C = string;
export const INK = '#2a2236';

/* ---------- Couleurs ---------- */

export const hex = (c: C) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const toHex = (v: number[]) => '#' + v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
export const mix = (a: C, b: C, t: number): C => {
  const x = hex(a);
  const y = hex(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
export const light = (c: C, t: number) => mix(c, '#ffffff', t);
export const dark = (c: C, t: number) => mix(c, '#000000', t);
export const grey = (c: C, t: number) => {
  const [r, g, b] = hex(c);
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  return toHex([r, g, b].map((v) => v + (l - v) * t));
};

/* ---------- Toile ---------- */

export interface Light {
  x: number;
  y: number;
  r: number;
  color: C;
  strength: number;
}

export class Canvas {
  px: (C | null)[][];
  lights: Light[] = [];
  /** Variété des plantes : chacune différente de la précédente. */
  plants = 0;
  props = false;
  /** Dessiner les meubles en volume (dessus et côté visibles, vers le point de fuite). */
  depth = false;
  constructor(public w: number, public h: number) {
    this.px = Array.from({ length: h }, () => Array<C | null>(w).fill(null));
  }
  set(x: number, y: number, c: C) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y][x] = c;
  }
  get(x: number, y: number): C | null {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y][x] : null;
  }
  rect(x: number, y: number, w: number, h: number, c: C) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  hline(x: number, y: number, w: number, c: C) {
    this.rect(x, y, w, 1, c);
  }
  vline(x: number, y: number, h: number, c: C) {
    this.rect(x, y, 1, h, c);
  }
  /** Un volume : contour sombre, reflet en haut à gauche, ombre en bas à droite. */
  box(x: number, y: number, w: number, h: number, c: C, opts: { outline?: boolean } = {}) {
    this.rect(x, y, w, h, c);
    this.hline(x + 1, y + 1, w - 2, light(c, 0.25));
    this.vline(x + 1, y + 1, h - 2, light(c, 0.12));
    this.hline(x + 1, y + h - 2, w - 2, dark(c, 0.2));
    this.vline(x + w - 2, y + 1, h - 2, dark(c, 0.12));
    if (opts.outline !== false) this.frame(x, y, w, h, INK);
  }
  frame(x: number, y: number, w: number, h: number, c: C) {
    this.hline(x, y, w, c);
    this.hline(x, y + h - 1, w, c);
    this.vline(x, y, h, c);
    this.vline(x + w - 1, y, h, c);
  }
  /** Ombre portée douce au sol sous un meuble. */
  shadow(x: number, y: number, w: number) {
    for (let i = 0; i < w; i++) {
      const c = this.get(x + i, y);
      if (c) this.set(x + i, y, dark(c, 0.28));
      const d = this.get(x + i, y + 1);
      if (d && i > 0 && i < w - 1) this.set(x + i, y + 1, dark(d, 0.14));
    }
  }
  sprite(rows: string[], x: number, y: number, pal: Record<string, C>) {
    rows.forEach((line, j) => [...line].forEach((ch, i) => ch !== '.' && pal[ch] && this.set(x + i, y + j, pal[ch])));
  }
  map(fn: (c: C, x: number, y: number) => C, x0 = 0, y0 = 0, w = this.w, h = this.h) {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      const c = this.get(x, y);
      if (c) this.set(x, y, fn(c, x, y));
    }
  }
}

/* ---------- De quoi dessiner un meuble ---------- */

/** Le parquet, et les tissus de la maison (rideaux, canapés, couettes, coussins). */
export const WOOD = '#c98f5a';
export const FABRIC: Record<string, C> = { rose: '#ff8fab', bleu: '#6c8cd5', vert: '#5cbf6a', jaune: '#ffd76a', violet: '#a78bdb', corail: '#f2994a' };

/** Les tons d'une matière, du plus clair au plus sombre. */
export interface Ramp {
  /** Le reflet : là où la lumière tombe (le dessus, l'arête de gauche). */
  hi: C;
  base: C;
  /** L'ombre propre : le dessous, le côté droit. */
  shade: C;
  /** Les creux : une rainure, l'intérieur d'un tiroir. */
  deep: C;
}

/** Les tons d'une couleur : le reflet tire vers le jaune, l'ombre vers le violet. */
export const ramp = (base: C): Ramp => ({
  hi: mix(base, '#fff6dc', 0.4),
  base,
  shade: mix(base, '#3b2a6b', 0.26),
  deep: mix(base, '#2a1c55', 0.5),
});

/** Le trait qui cerne une couleur : la même teinte, très assombrie vers le violet. */
export const lineOf = (c: C): C => mix(c, '#1c1334', 0.7);

/** Un calque vide, pour dessiner un meuble à part avant de le poser. */
export const layer = (w: number, h: number): Canvas => new Canvas(w, h);

/**
 * Un volume vu de face et un peu d'en haut : `top` rangées claires pour le dessus, une arête lumineuse à gauche,
 * l'ombre en bas et à droite. `round` rogne les coins (1 ou 2 pixels).
 */
export function panel(cv: Canvas, x: number, y: number, w: number, h: number, r: Ramp, opt: { round?: number; top?: number; flat?: boolean } = {}) {
  const round = opt.round ?? 0;
  const top = opt.top ?? 0;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      // Les coins rognés : un pixel, ou trois en escalier
      const ci = Math.min(i, w - 1 - i);
      const cj = Math.min(j, h - 1 - j);
      if (round && ci + cj < round) continue;
      let c = r.base;
      if (j < top) c = r.hi;
      else if (!opt.flat) {
        if (j === h - 1 && h > 2) c = r.shade;
        else if (i === w - 1 && w > 2) c = mix(r.base, r.shade, 0.6);
        else if (j === top && h > 3) c = mix(r.base, r.hi, 0.55);
        else if (i === 0 && w > 3) c = mix(r.base, r.hi, 0.3);
      }
      cv.set(x + i, y + j, c);
    }
}

/** Un disque ou un ovale plein (rx, ry : demi-largeur et demi-hauteur en pixels). */
export function oval(cv: Canvas, cx: number, cy: number, rx: number, ry: number, c: C) {
  for (let j = -Math.ceil(ry); j <= Math.ceil(ry); j++)
    for (let i = -Math.ceil(rx); i <= Math.ceil(rx); i++) if ((i * i) / (rx * rx) + (j * j) / (ry * ry) <= 1) cv.set(Math.round(cx + i), Math.round(cy + j), c);
}

/**
 * Pose un calque sur la toile. Le dessin est cerné d'un trait : chaque pixel vide qui le touche prend la teinte
 * sombre de son voisin (c'est la règle de contour de toutes les pièces). `shadow` assombrit le sol juste dessous ;
 * `soft` adoucit le trait, pour un détail posé sur un meuble.
 */
export function place(cv: Canvas, src: Canvas, x: number, y: number, opt: { outline?: boolean; shadow?: boolean; soft?: boolean } = {}) {
  const outline = opt.outline !== false;
  for (let j = -1; j <= src.h; j++)
    for (let i = -1; i <= src.w; i++) {
      const c = src.get(i, j);
      if (c) {
        cv.set(x + i, y + j, c);
        continue;
      }
      if (!outline) continue;
      const around = [src.get(i, j + 1), src.get(i + 1, j), src.get(i - 1, j), src.get(i, j - 1)].filter((n): n is C => !!n);
      if (!around.length) continue;
      const darkest = around.reduce((a, b) => (lumOf(a) <= lumOf(b) ? a : b));
      // Un détail posé sur un meuble (coussin, tiroir) est cerné plus doucement que le meuble lui-même
      cv.set(x + i, y + j, opt.soft ? mix(darkest, '#1c1334', 0.42) : lineOf(darkest));
    }
  if (opt.shadow) {
    // L'ombre au sol : sous la dernière rangée dessinée, d'un pied à l'autre
    let bottom = src.h - 1;
    while (bottom > 0 && !src.px[bottom].some(Boolean)) bottom--;
    let x0 = -1;
    let x1 = -1;
    for (let i = 0; i < src.w; i++) if (src.get(i, bottom)) { if (x0 < 0) x0 = i; x1 = i; }
    if (x0 >= 0) cv.shadow(x + x0 - 1, y + bottom + (outline ? 2 : 1), x1 - x0 + 3);
  }
}

export const lumOf = (c: C): number => {
  const [r, g, b] = hex(c);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};

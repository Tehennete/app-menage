/*
 * Les pièces en grand (64 × 48 pixels) : la version détaillée, pour la page d'une pièce.
 * Dessinées en code, couleur par couleur : ombres, lumière de la fenêtre, veinure du parquet...
 */
import type { Level } from '../engine/types';
import type { RoomKind } from './roomKinds';
import type { Season } from './season';

export const HD_W = 64;
export const HD_H = 48;
const WALL_END = 21; // le mur : lignes 0 à 21 ; plinthe 22-23 ; sol ensuite
const FLOOR = 24;
/** Point de fuite : un peu au-dessus du milieu de la pièce. */
const VX = 32;
const VY = 9;

type C = string;
const INK = '#2a2236';

/* ---------- Couleurs ---------- */

const hex = (c: C) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (v: number[]) => '#' + v.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
export const mix = (a: C, b: C, t: number): C => {
  const x = hex(a);
  const y = hex(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};
const light = (c: C, t: number) => mix(c, '#ffffff', t);
const dark = (c: C, t: number) => mix(c, '#000000', t);
const grey = (c: C, t: number) => {
  const [r, g, b] = hex(c);
  const l = 0.3 * r + 0.59 * g + 0.11 * b;
  return toHex([r, g, b].map((v) => v + (l - v) * t));
};

/* ---------- Toile ---------- */

interface Light {
  x: number;
  y: number;
  r: number;
  color: C;
  strength: number;
}

class Canvas {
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

/** Petit générateur pseudo-aléatoire, pour que chaque pièce garde ses détails au même endroit. */
const seeded = (seed: string) => {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
};

/* ---------- Ambiances ---------- */

const WALLS: Record<RoomKind, C> = {
  chambre: '#b9a6d9', salon: '#dcc6a2', cuisine: '#a9d9c1', bain: '#c4e3ee', wc: '#c4e3ee', bureau: '#b8cc9d', cabinet: '#e3d3b5',
  terrasse: '#9fd8ff', entree: '#e9bba3', rangement: '#aab5c9', logement: '#e9bba3', autre: '#aab5c9',
  escalier: '#e6cfa9', cave: '#9a8f82', grenier: '#c9a777', sallemanger: '#e3c9a8', buanderie: '#bfdcec', dressing: '#e6d3e3', cellier: '#d9d2bd',
  enfant: '#a9d3f0', amis: '#b7d3b0', veranda: '#f1efe6', atelier: '#c9c2b2', sport: '#b9c1d6', garage: '#c3c6d1',
  jardin: '#9fd8ff', exterieur: '#9fd8ff', cour: '#9fd8ff', piscine: '#9fd8ff', abri: '#9fd8ff', potager: '#9fd8ff',
  voiture: '#9fd8ff', communes: '#e3dccb', animaux: '#f0d9b8',
};

/** Dehors : pas de murs, le ciel au fond et la terre, l'herbe ou les pavés au sol. */
const OUTDOOR: ReadonlySet<RoomKind> = new Set<RoomKind>(['jardin', 'exterieur', 'cour', 'piscine', 'abri', 'potager', 'voiture']);
/** Dehors au sens large (avec la terrasse) : des feuilles mortes plutôt que des toiles d'araignée. */
const OUTSIDE: ReadonlySet<RoomKind> = new Set<RoomKind>([...OUTDOOR, 'terrasse']);
/** Les pièces dessinées dans la deuxième partie du fichier (scènes complètes, sans les petits objets génériques). */
const MORE: ReadonlySet<RoomKind> = new Set<RoomKind>([
  ...OUTDOOR, 'escalier', 'cave', 'grenier', 'sallemanger', 'buanderie', 'dressing', 'cellier', 'enfant', 'amis', 'veranda', 'atelier', 'sport', 'garage', 'communes', 'animaux',
]);

interface FloorStyle { mode: 'tile' | 'wood' | 'plain' | 'grass' | 'gravel'; a: C; b: C }
const floorStyle = (kind: RoomKind): FloorStyle => {
  switch (kind) {
    case 'cuisine': case 'cellier': case 'animaux': return { mode: 'tile', a: '#ece6d8', b: '#c9b896' };
    case 'bain': case 'wc': case 'buanderie': return { mode: 'tile', a: '#e6eef0', b: '#9fc4cf' };
    case 'veranda': return { mode: 'tile', a: '#dba57c', b: '#cc9068' };
    case 'communes': return { mode: 'tile', a: '#dedad0', b: '#bdb7aa' };
    case 'sport': return { mode: 'tile', a: '#737a94', b: '#686f88' };
    case 'cour': return { mode: 'tile', a: '#d3ccbd', b: '#c2baa8' };
    case 'piscine': return { mode: 'tile', a: '#ecdcc0', b: '#dfcba9' };
    case 'garage': return { mode: 'plain', a: '#a9aaba', b: '#9a9bac' };
    case 'cave': return { mode: 'plain', a: '#91897e', b: '#827a6f' };
    case 'atelier': return { mode: 'plain', a: '#bdb19c', b: '#ada18c' };
    case 'jardin': case 'abri': case 'potager': case 'exterieur': return { mode: 'grass', a: '#74c162', b: '#66b455' };
    case 'voiture': return { mode: 'gravel', a: '#cfc6b4', b: '#b5ab97' };
    case 'terrasse': return { mode: 'wood', a: '#b08968', b: '' };
    case 'grenier': return { mode: 'wood', a: '#b58454', b: '' };
    default: return { mode: 'wood', a: WOOD, b: '' };
  }
};
const WOOD = '#c98f5a';
const FABRIC: Record<string, C> = { rose: '#ff8fab', bleu: '#6c8cd5', vert: '#5cbf6a', jaune: '#ffd76a', violet: '#a78bdb', corail: '#f2994a' };

/* ---------- Murs et sols ---------- */

function wall(cv: Canvas, kind: RoomKind) {
  const base = WALLS[kind];
  if (kind === 'terrasse') return sky(cv);
  if (OUTDOOR.has(kind)) return openSky(cv, kind === 'exterieur' ? 6 : 54);
  if (kind === 'veranda') return glassWall(cv);
  for (let y = 0; y <= WALL_END; y++)
    for (let x = 0; x < HD_W; x++) {
      // Papier peint : fines rayures et petits motifs, un peu d'ombre près du plafond
      let c = base;
      if (kind === 'chambre' && (x + y * 2) % 8 === 0 && y % 4 === 1) c = light(base, 0.22);
      else if ((kind === 'salon' || kind === 'cabinet' || kind === 'logement' || kind === 'entree') && x % 6 === 0) c = dark(base, 0.05);
      else if (kind === 'bureau' && (x % 8 === 0 || y % 8 === 0)) c = dark(base, 0.04);
      if (y < 4) c = dark(c, 0.12 - y * 0.03);
      cv.set(x, y, c);
    }
  // Moulure au plafond
  cv.hline(0, 0, HD_W, dark(base, 0.25));
  cv.hline(0, 1, HD_W, light(base, 0.35));
  // Carrelage à mi-hauteur dans les pièces d'eau
  if (kind === 'cuisine' || kind === 'bain' || kind === 'wc' || kind === 'buanderie' || kind === 'cellier') {
    const tile = kind === 'cuisine' || kind === 'cellier' ? '#f1efe6' : '#e9f6fb';
    for (let y = 11; y <= WALL_END; y++)
      for (let x = 0; x < HD_W; x++) cv.set(x, y, (y - 11) % 4 === 3 || x % 5 === 4 ? dark(tile, 0.12) : (x + y) % 9 === 0 ? light(tile, 0.5) : tile);
    cv.hline(0, 10, HD_W, dark(base, 0.2));
  }
  // Coins de la pièce plus sombres
  cv.map((c, x) => (x < 2 || x > HD_W - 3 ? dark(c, 0.1) : c), 0, 0, HD_W, WALL_END + 1);
  // Plinthe
  cv.hline(0, 22, HD_W, '#f2e8da');
  cv.hline(0, 23, HD_W, '#b9a98f');
}

function sky(cv: Canvas) {
  for (let y = 0; y <= WALL_END; y++) cv.hline(0, y, HD_W, mix('#6fb8f0', '#cdeeff', y / WALL_END));
  // Soleil et nuages
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 13) cv.set(9 + x, 6 + y, x * x + y * y <= 6 ? '#fff3a8' : '#ffd23f');
  cv.lights.push({ x: 9, y: 6, r: 60, color: '#fff1c2', strength: 0.45 });
  const cloud = ['..hhh.....', '.hhhhhh.hh', 'hhhhhhhhhh', '.ssssssss.'];
  cv.sprite(cloud, 26, 3, { h: '#ffffff', s: '#dbeefa' });
  cv.sprite(cloud, 46, 7, { h: '#ffffff', s: '#dbeefa' });
  // Toits au loin (tuiles orangées) et collines
  const r = seeded('toits');
  for (let x = 0; x < HD_W; x++) cv.vline(x, 14 + Math.round(Math.sin(x / 6) * 1.5), 8, '#9cc7a4');
  for (let b = 0; b < 8; b++) {
    const bx = Math.floor(r() * 60);
    const bw = 5 + Math.floor(r() * 6);
    const top = 13 + Math.floor(r() * 3);
    cv.rect(bx, top + 2, bw, WALL_END - top - 1, '#f3e1c4');
    for (let i = 0; i < bw; i++) cv.set(bx + i, top + 1 + (i % 2), '#d86f45');
    cv.hline(bx, top, bw, '#b8553a');
    for (let k = 0; k < bw - 2; k += 3) cv.set(bx + 1 + k, top + 4, '#7fb4d8');
  }
  // Garde-corps
  cv.hline(0, 13, HD_W, INK);
  cv.hline(0, 14, HD_W, '#8b93a1');
  for (let x = 0; x < HD_W; x += 4) cv.vline(x, 15, 7, '#5f6677');
  cv.hline(0, 22, HD_W, '#5f6677');
  cv.hline(0, 23, HD_W, INK);
  // Guirlande lumineuse
  for (let x = 0; x < HD_W; x++) {
    const y = 1 + Math.round(Math.sin((x / HD_W) * Math.PI * 2) ** 2 * 3);
    cv.set(x, y, '#3b3548');
    if (x % 6 === 3) cv.set(x, y + 1, ['#ffd76a', '#ff8fab', '#7fd4ff', '#8fd16a'][(x / 6) % 4 | 0]);
  }
}

function floor(cv: Canvas, kind: RoomKind, seed: string) {
  const rand = seeded(seed + 'sol');
  if (kind === 'cuisine' || kind === 'bain' || kind === 'wc') {
    const a = kind === 'cuisine' ? '#ece6d8' : '#e6eef0';
    const b = kind === 'cuisine' ? '#c9b896' : '#9fc4cf';
    for (let y = FLOOR; y < HD_H; y++)
      for (let x = 0; x < HD_W; x++) {
        const tx = Math.floor(x / 6);
        const ty = Math.floor((y - FLOOR) / 6);
        let c = (tx + ty) % 2 ? b : a;
        if ((x % 6 === 5) || ((y - FLOOR) % 6 === 5)) c = dark(c, 0.1);
        cv.set(x, y, c);
      }
  } else {
    const base = kind === 'terrasse' ? '#b08968' : WOOD;
    for (let y = FLOOR; y < HD_H; y++) {
      const band = Math.floor((y - FLOOR) / 4);
      const tone = [0, 0.06, -0.04, 0.03][band % 4];
      const off = (band * 23) % 32;
      for (let x = 0; x < HD_W; x++) {
        let c = tone >= 0 ? light(base, tone) : dark(base, -tone);
        if ((y - FLOOR) % 4 === 3) c = dark(base, 0.22);
        else if ((x + off) % 32 === 0) c = dark(base, 0.18);
        else if (rand() < 0.05) c = dark(c, 0.07); // veinure
        cv.set(x, y, c);
      }
    }
  }
  // Ombre au pied du mur
  cv.map((c, _x, y) => (y === FLOOR ? dark(c, 0.22) : y === FLOOR + 1 ? dark(c, 0.1) : c));
}


/* ---------- Volumes en perspective ---------- */

type P = [number, number];
/** Un point du devant, ramené vers le point de fuite (k < 1 : plus au fond). */
const toward = ([x, y]: P, k: number): P => [VX + (x - VX) * k, VY + (y - VY) * k];

/** Remplit un quadrilatère convexe (centres de pixels). */
function quad(cv: Canvas, pts: P[], c: C) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const inside = (px: number, py: number) => {
    let sign = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i];
      const [bx, by] = pts[(i + 1) % pts.length];
      const cr = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
      if (Math.abs(cr) < 1e-9) continue;
      if (!sign) sign = Math.sign(cr);
      else if (Math.sign(cr) !== sign) return false;
    }
    return true;
  };
  for (let y = Math.floor(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++)
    for (let x = Math.floor(Math.min(...xs)); x <= Math.ceil(Math.max(...xs)); x++) if (inside(x + 0.5, y + 0.5)) cv.set(x, y, c);
}

function seg(cv: Canvas, [x0, y0]: P, [x1, y1]: P, c: C) {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) cv.set(Math.floor(x0 + ((x1 - x0) * i) / n), Math.floor(y0 + ((y1 - y0) * i) / n), c);
}

/**
 * Le volume d'un meuble dont on dessine ensuite la face avant (x, y, w, h) : le dessus se voit
 * s'il est sous la ligne d'horizon, le côté gauche ou droit selon qu'il est à droite ou à gauche
 * du point de fuite. `k` : plus il est petit, plus le meuble est profond.
 */
function solid(cv: Canvas, x: number, y: number, w: number, h: number, k: number, c: C, top?: C) {
  if (!cv.depth) return;
  const FL: P = [x, y];
  const FR: P = [x + w, y];
  const BL: P = [x, y + h];
  const BR: P = [x + w, y + h];
  const side = dark(c, 0.24);
  // Côté visible
  if (x + w < VX) {
    const pts = [FR, toward(FR, k), toward(BR, k), BR];
    quad(cv, pts, side);
    seg(cv, pts[0], pts[1], INK);
    seg(cv, pts[1], pts[2], INK);
  } else if (x > VX) {
    const pts = [FL, toward(FL, k), toward(BL, k), BL];
    quad(cv, pts, side);
    seg(cv, pts[0], pts[1], INK);
    seg(cv, pts[1], pts[2], INK);
  }
  // Dessus visible (sous la ligne d'horizon)
  if (y > VY + 1) {
    const pts = [FL, FR, toward(FR, k), toward(FL, k)];
    quad(cv, pts, top ?? light(c, 0.18));
    seg(cv, pts[1], pts[2], INK);
    seg(cv, pts[2], pts[3], INK);
    seg(cv, pts[3], pts[0], INK);
  }
}

/* ---------- Fenêtre, lumière, déco ---------- */

function windowAt(cv: Canvas, x: number, y: number, w: number, h: number, curtain: C) {
  cv.rect(x, y, w, h, INK);
  for (let j = 1; j < h - 1; j++) cv.hline(x + 1, y + j, w - 2, mix('#7cc4f5', '#d8f2ff', j / h));
  cv.sprite(['.hh..', 'hhhh.'], x + 3, y + 3, { h: '#ffffff' });
  cv.vline(x + Math.floor(w / 2), y + 1, h - 2, '#f1e3cf');
  cv.hline(x + 1, y + Math.floor(h / 2), w - 2, '#f1e3cf');
  cv.frame(x + 1, y + 1, w - 2, h - 2, '#f1e3cf');
  cv.box(x - 2, y + h, w + 4, 2, '#f1e3cf'); // rebord
  // Rideaux avec plis
  for (const cx of [x - 4, x + w]) {
    for (let j = 0; j < h + 3; j++) for (let i = 0; i < 4; i++) cv.set(cx + i, y - 1 + j, (i + (j > h - 2 ? 1 : 0)) % 2 ? dark(curtain, 0.15) : curtain);
    cv.vline(cx, y - 1, h + 3, dark(curtain, 0.3));
  }
  cv.hline(x - 6, y - 2, w + 12, '#7d4f30'); // tringle
}

/** La lumière du jour : un rayon qui éclaire le sol sous la fenêtre. */
function sunbeam(cv: Canvas, x: number, w: number, strength: number) {
  for (let y = FLOOR; y < HD_H; y++) {
    const shift = Math.round((y - FLOOR) * 0.7);
    for (let i = 0; i < w + 4; i++) {
      const c = cv.get(x + shift + i - 2, y);
      if (c) cv.set(x + shift + i - 2, y, light(c, strength * (i < 2 || i > w + 1 ? 0.5 : 1)));
    }
  }
}

function picture(cv: Canvas, x: number, y: number, w: number, h: number, scene: 'mer' | 'montagne' | 'chat') {
  cv.rect(x, y, w, h, '#7d4f30');
  cv.frame(x, y, w, h, INK);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      let c = j < h / 2 ? '#bfe6ff' : scene === 'mer' ? '#4f9bd9' : '#8fd16a';
      if (scene === 'montagne' && j > 1 && Math.abs(i - w / 2) < j - 1 && j < h - 2) c = j < 3 ? '#ffffff' : '#9d89c2';
      if (scene === 'mer' && j === Math.floor(h / 2)) c = '#ffd76a';
      cv.set(x + i, y + j, c);
    }
  if (scene === 'chat') cv.sprite(['K.K', 'KKK', '.K.'], x + Math.floor(w / 2) - 1, y + h - 4, { K: INK });
}

function plant(cv: Canvas, x: number, y: number, big = false) {
  const leaf = '#5cbf6a';
  const leafD = '#3a8f4b';
  const kind = cv.props ? cv.plants++ % 3 : 0;
  const h = big ? 12 : 7;
  const potH = big ? 6 : 5;
  // Le pot d'abord (sa terre se voit d'en haut), puis la plante qui en sort
  const pot = ['#d9774a', '#e9e4da', '#6c8cd5'][kind];
  solid(cv, x, y + h, 7, potH, 0.93, pot, '#5a3a28');
  cv.box(x, y + h, 7, potH, pot);
  cv.hline(x + 1, y + h + 1, 5, light(pot, 0.25));
  cv.shadow(x, y + h + potH, 7);
  if (kind === 1) {
    // Monstera : grandes feuilles découpées sur des tiges
    const leaves: [number, number, number][] = big ? [[-3, 1, 3], [3, 0, 3], [0, -2, 3], [-1, 5, 2], [3, 6, 2]] : [[-2, 1, 2], [2, 0, 2], [0, 3, 2]];
    for (const [dx, dy, r] of leaves) {
      cv.vline(x + 3, y + dy + r, h - dy - r, leafD);
      for (let j = -r; j <= r; j++) for (let i = -r - 1; i <= r + 1; i++) if (i * i * 0.6 + j * j <= r * r && (i + 2 * j) % 4 !== 0) cv.set(x + 3 + dx + i, y + dy + r + j, i + j > 0 ? leafD : leaf);
    }
  } else if (kind === 2) {
    // Plante grasse en boule, ou grand cactus avec ses bras
    if (big) {
      cv.rect(x + 2, y + 1, 3, h - 1, '#4fa65d');
      cv.vline(x + 4, y + 1, h - 1, '#3a8f4b');
      cv.rect(x, y + 4, 2, 4, '#4fa65d');
      cv.rect(x + 5, y + 2, 2, 4, '#4fa65d');
      cv.set(x + 1, y + 8, '#4fa65d');
      cv.set(x + 5, y + 6, '#4fa65d');
      for (let j = 2; j < h; j += 3) cv.set(x + 3, y + j, '#cfeec0');
      cv.set(x + 3, y, '#ff8fab');
    } else {
      for (let j = 0; j < 4; j++) for (let i = -3; i <= 3; i++) if (Math.abs(i) <= 3 - (j === 0 ? 1 : 0)) cv.set(x + 3 + i, y + h - 4 + j, (i + j) % 2 ? '#7cc48a' : '#9ed8a5');
      cv.set(x + 3, y + h - 5, '#ff8fab');
    }
  } else {
    for (let j = 0; j < h; j++) {
      const spread = Math.round(Math.sin((j / h) * Math.PI) * (big ? 4 : 3));
      for (let i = -spread; i <= spread; i++) cv.set(x + 3 + i, y + j, (i + j) % 3 === 0 ? leafD : leaf);
    }
  }
}

function rug(cv: Canvas, x: number, y: number, w: number, h: number, c: C) {
  // Le tapis est à plat sur le sol : avec la perspective, il rétrécit vers le fond
  const front = y + h - 1;
  const span = (row: number): [number, number] => {
    if (!cv.depth) return [x, x + w - 1];
    const k = (row + 0.5 - VY) / (front + 0.5 - VY);
    return [Math.round(VX + (x - VX) * k), Math.round(VX + (x + w - 1 - VX) * k)];
  };
  for (let j = 0; j < h; j++) {
    const [l, r] = span(y + j);
    for (let px = l; px <= r; px++) {
      const i = Math.round(((px - l) / Math.max(1, r - l)) * (w - 1));
      const edge = j === 0 || j === h - 1 || px === l || px === r;
      const motif = (i + j) % 4 === 0 || (i - j + 64) % 4 === 0;
      cv.set(px, y + j, edge ? dark(c, 0.25) : motif ? light(c, 0.2) : c);
    }
  }
  for (const [row, dy] of [[y, -1], [front, 1]] as const) {
    const [l, r] = span(row);
    for (let px = l + 1; px < r; px += 2) cv.set(px, row + dy, '#f1e3cf');
  }
}

function lampStand(cv: Canvas, x: number, y: number) {
  cv.sprite(['.YYYY.', 'YYYYYY', 'YyyyyY'], x, y, { Y: '#ffd76a', y: '#e8b84a' });
  cv.vline(x + 2, y + 3, 14, '#8b93a1');
  cv.vline(x + 3, y + 3, 14, '#5f6677');
  cv.rect(x + 1, y + 17, 4, 1, INK);
  // Halo autour de l'abat-jour
  cv.map((c, px, py) => (Math.hypot(px - x - 3, py - y - 1) < 7 ? light(c, 0.12) : c), x - 6, y - 6, 15, 14);
  cv.lights.push({ x: x + 3, y: y + 2, r: 16, color: '#ffd27a', strength: 0.5 });
}

/* ---------- Meubles ---------- */

function bed(cv: Canvas, x: number, y: number) {
  cv.box(x, y, 26, 11, '#7d4f30'); // tête de lit
  cv.rect(x + 3, y + 3, 20, 5, '#a8713f');
  cv.box(x - 1, y + 8, 28, 16, '#f4f0ff'); // matelas
  cv.box(x + 2, y + 9, 10, 5, '#ffffff'); // oreillers
  cv.box(x + 14, y + 9, 10, 5, '#ffffff');
  // Couette à carreaux
  for (let j = 0; j < 10; j++)
    for (let i = 0; i < 26; i++) cv.set(x + i, y + 14 + j, (Math.floor(i / 4) + Math.floor(j / 3)) % 2 ? '#ff8fab' : '#ffb3c7');
  cv.hline(x, y + 14, 26, '#d9607e');
  cv.frame(x - 1, y + 13, 28, 12, INK);
  cv.rect(x, y + 25, 2, 2, '#7d4f30');
  cv.rect(x + 24, y + 25, 2, 2, '#7d4f30');
  cv.shadow(x - 1, y + 25, 28);
}

function nightstand(cv: Canvas, x: number, y: number) {
  solid(cv, x, y, 9, 10, 0.84, '#a8713f');
  cv.box(x, y, 9, 10, '#a8713f');
  cv.hline(x + 1, y + 4, 7, INK);
  cv.set(x + 4, y + 2, '#ffd76a');
  cv.set(x + 4, y + 7, '#ffd76a');
  cv.shadow(x, y + 10, 9);
  cv.sprite(['.YYY.', 'YYYYY', '..m..', '.mmm.'], x + 2, y - 4, { Y: '#ffd76a', m: '#8b93a1' });
  cv.lights.push({ x: x + 4, y: y - 3, r: 14, color: '#ffd27a', strength: 0.5 });
}

function sofa(cv: Canvas, x: number, y: number, c: C) {
  solid(cv, x, y + 4, 32, 12, 0.86, dark(c, 0.08));
  solid(cv, x + 3, y, 26, 9, 0.93, c);
  cv.box(x + 3, y, 26, 9, c); // dossier
  cv.box(x, y + 4, 5, 12, dark(c, 0.08)); // accoudoirs
  cv.box(x + 27, y + 4, 5, 12, dark(c, 0.08));
  cv.box(x + 4, y + 8, 24, 7, light(c, 0.05)); // assise
  cv.vline(x + 16, y + 9, 5, dark(c, 0.25));
  cv.box(x + 6, y + 3, 7, 6, FABRIC.jaune); // coussins
  cv.box(x + 20, y + 3, 7, 6, FABRIC.corail);
  cv.rect(x + 2, y + 16, 2, 2, '#7d4f30');
  cv.rect(x + 28, y + 16, 2, 2, '#7d4f30');
  cv.shadow(x, y + 16, 32);
}

function coffeeTable(cv: Canvas, x: number, y: number) {
  solid(cv, x, y, 18, 4, 0.83, '#a8713f');
  cv.box(x, y, 18, 4, '#a8713f');
  cv.vline(x + 1, y + 4, 3, '#7d4f30');
  cv.vline(x + 16, y + 4, 3, '#7d4f30');
  cv.shadow(x, y + 7, 18);
  cv.sprite(['mm.', 'mmK'], x + 4, y - 2, { m: '#f4f0ff', K: INK }); // tasse
  cv.rect(x + 10, y - 1, 5, 1, FABRIC.bleu); // livre
}

function bookshelf(cv: Canvas, x: number, y: number, w: number, h: number, seed: string) {
  const rand = seeded(seed + 'livres');
  solid(cv, x, y, w, h, 0.86, '#7d4f30');
  cv.box(x, y, w, h, '#7d4f30');
  const colors = Object.values(FABRIC);
  for (let sy = y + 2; sy < y + h - 3; sy += 6) {
    cv.hline(x + 1, sy + 5, w - 2, '#5a3820');
    for (let bx = x + 2; bx < x + w - 2; ) {
      const bw = 1 + Math.floor(rand() * 2);
      const bh = 3 + Math.floor(rand() * 2);
      if (rand() < 0.15) {
        bx += 2;
        continue;
      }
      cv.rect(bx, sy + 5 - bh, bw, bh, colors[Math.floor(rand() * colors.length)]);
      bx += bw;
    }
  }
}

function kitchen(cv: Canvas) {
  // Placards du haut
  for (let i = 0; i < 3; i++) {
    cv.box(22 + i * 8, 2, 8, 8, '#f1efe6');
    cv.set(22 + i * 8 + 4, 7, INK);
  }
  // Plan de travail et meubles bas
  solid(cv, 2, 14, 44, 16, 0.78, '#8b93a1');
  cv.box(2, 14, 44, 3, '#8b93a1');
  for (let i = 0; i < 4; i++) {
    cv.box(2 + i * 11, 17, 11, 13, '#a8d8c0');
    cv.hline(2 + i * 11 + 4, 19, 3, INK);
  }
  // Évier et robinet
  cv.rect(6, 14, 10, 2, '#5f6677');
  cv.sprite(['mmm.', 'm...', 'm...'], 10, 10, { m: '#c9ced6' });
  // Plaques et four
  cv.box(24, 13, 12, 2, '#3a3f5c');
  cv.set(27, 13, '#ff6b6b');
  cv.set(32, 13, '#ff6b6b');
  cv.box(24, 17, 12, 13, '#c9ced6');
  cv.box(26, 20, 8, 6, '#3a3f5c');
  cv.hline(27, 21, 6, '#ffb84d');
  cv.sprite(['.KK.', 'KrrK', 'KrrK', '.KK.'], 26, 9, { K: INK, r: '#e05252' }); // casserole
  cv.shadow(2, 30, 44);
  // Frigo avec magnets
  solid(cv, 48, 3, 13, 29, 0.82, '#e6e8ef');
  cv.box(48, 3, 13, 29, '#f4f4f8');
  cv.hline(49, 14, 11, INK);
  cv.vline(50, 6, 6, '#8b93a1');
  cv.vline(50, 17, 8, '#8b93a1');
  cv.set(55, 7, '#ff6b6b');
  cv.set(57, 9, '#ffd76a');
  cv.set(54, 18, '#7fd4ff');
  cv.rect(56, 19, 3, 3, '#ffffff');
  cv.shadow(48, 32, 13);
}

function diningTable(cv: Canvas, x: number, y: number) {
  cv.box(x + 2, y - 10, 5, 12, '#a8713f'); // chaise, derrière la table
  cv.hline(x + 3, y - 7, 3, '#7d4f30');
  solid(cv, x, y, 20, 4, 0.83, '#b7794a');
  cv.box(x, y, 20, 4, '#b7794a');
  cv.vline(x + 2, y + 4, 6, '#7d4f30');
  cv.vline(x + 17, y + 4, 6, '#7d4f30');
  cv.shadow(x, y + 10, 20);
  cv.sprite(['.r.', 'rrr', 'ggg'], x + 8, y - 3, { r: '#ff6b6b', g: '#5cbf6a' }); // corbeille de fruits
}

function bathroom(cv: Canvas, toiletOnly: boolean) {
  if (!toiletOnly) {
    // Baignoire et rideau de douche
    cv.hline(2, 3, 30, '#8b93a1');
    for (let j = 4; j < 30; j++) for (let i = 0; i < 6; i++) cv.set(2 + i, j, i % 2 ? '#7fc8ff' : '#a6dbff');
    solid(cv, 2, 22, 30, 12, 0.74, '#f4f4f8', '#e6eef5');
    cv.box(2, 22, 30, 12, '#f4f4f8');
    cv.rect(8, 23, 22, 2, '#7fc8ff');
    cv.sprite(['mm', 'm.', 'm.'], 26, 18, { m: '#c9ced6' });
    cv.shadow(2, 34, 30);
    // Serviette
    cv.hline(52, 12, 10, '#8b93a1');
    cv.box(53, 12, 8, 11, FABRIC.vert);
    cv.hline(54, 20, 6, '#ffffff');
    rug(cv, 8, 40, 16, 4, '#7fc8ff');
  }
  // Lavabo et miroir
  const sx = toiletOnly ? 4 : 38;
  cv.box(sx, 3, 11, 10, '#bfe6ff');
  cv.frame(sx, 3, 11, 10, '#c9ced6');
  cv.set(sx + 3, 5, '#ffffff');
  cv.set(sx + 4, 6, '#ffffff');
  solid(cv, sx - 1, 16, 13, 4, 0.8, '#f4f4f8');
  cv.box(sx - 1, 16, 13, 4, '#f4f4f8');
  cv.rect(sx + 2, 16, 7, 2, '#7fc8ff');
  cv.box(sx + 4, 20, 5, 14, '#f4f4f8');
  cv.shadow(sx + 3, 34, 7);
  cv.sprite(['P', 'P'], sx + 12, 12, { P: '#ff8fab' }); // brosse à dents
  if (toiletOnly) {
    // Toilettes
    cv.box(28, 12, 12, 10, '#f4f4f8');
    solid(cv, 26, 22, 16, 5, 0.82, '#f4f4f8', '#e6eef5');
    cv.box(26, 22, 16, 5, '#f4f4f8');
    cv.box(29, 27, 10, 8, '#f4f4f8');
    cv.shadow(29, 35, 10);
    solid(cv, 46, 18, 6, 6, 0.86, '#ffffff');
    cv.box(46, 18, 6, 6, '#ffffff'); // papier
    cv.frame(46, 18, 6, 6, '#c9ced6');
    plant(cv, 55, 26);
  }
}

function office(cv: Canvas) {
  solid(cv, 4, 20, 34, 4, 0.8, '#b7794a');
  cv.box(4, 20, 34, 4, '#b7794a'); // bureau
  cv.box(6, 24, 4, 12, '#a8713f');
  cv.box(32, 24, 4, 12, '#a8713f');
  cv.shadow(4, 36, 34);
  // Écran qui brille
  cv.box(12, 6, 18, 12, '#3a3f5c');
  for (let j = 0; j < 6; j++) cv.hline(14, 8 + j * 1.4 | 0, 3 + ((j * 5) % 9), ['#7fd4ff', '#8fd16a', '#ffd76a'][j % 3]);
  cv.rect(19, 18, 4, 2, '#5f6677');
  cv.map((c, x, y) => (Math.hypot(x - 21, y - 12) < 14 ? light(c, 0.08) : c), 4, 0, 36, 24);
  cv.rect(14, 19, 12, 1, '#c9ced6'); // clavier
  cv.sprite(['.YY', 'YY.', 'm..', 'm..', 'mm.'], 32, 15, { Y: '#ffd76a', m: '#8b93a1' }); // lampe
  cv.lights.push({ x: 21, y: 12, r: 18, color: '#bfe9ff', strength: 0.35 }, { x: 34, y: 16, r: 12, color: '#ffd27a', strength: 0.45 });
  // Chaise
  cv.box(17, 28, 10, 8, FABRIC.bleu);
  cv.box(16, 35, 12, 3, dark(FABRIC.bleu, 0.15));
  cv.vline(21, 38, 4, '#5f6677');
  cv.hline(17, 42, 10, '#3a3f5c');
  cv.shadow(16, 43, 12);
}

function cabinet(cv: Canvas, seed: string) {
  bookshelf(cv, 2, 3, 12, 20, seed);
  picture(cv, 17, 5, 8, 6, 'montagne');
  picture(cv, 27, 5, 8, 6, 'mer');
  for (const ax of [6, 40]) {
    solid(cv, ax - 1, 22, 18, 13, 0.86, FABRIC.violet);
    cv.box(ax, 22, 16, 8, FABRIC.violet);
    cv.box(ax - 1, 27, 4, 8, dark(FABRIC.violet, 0.1));
    cv.box(ax + 13, 27, 4, 8, dark(FABRIC.violet, 0.1));
    cv.box(ax + 2, 29, 12, 5, light(FABRIC.violet, 0.1));
    cv.shadow(ax - 1, 35, 18);
  }
  solid(cv, 25, 33, 12, 3, 0.83, '#b7794a');
  cv.box(25, 33, 12, 3, '#b7794a');
  cv.vline(26, 36, 4, '#7d4f30');
  cv.vline(35, 36, 4, '#7d4f30');
  cv.rect(28, 31, 4, 2, '#ffffff'); // boîte de mouchoirs
  cv.shadow(25, 40, 12);
}

function terrace(cv: Canvas) {
  plant(cv, 2, 20, true);
  plant(cv, 55, 22, true);
  // Cactus en pot
  cv.sprite(['.g.', 'ggg', 'g.g', '.g.', '.g.'], 12, 28, { g: '#3a8f4b' });
  cv.box(11, 33, 5, 4, '#d9774a');
  // Transat
  for (let i = 0; i < 18; i++) cv.rect(28 + i, 30 - Math.floor(i / 2.5), 1, 3, i % 3 ? FABRIC.bleu : '#ffffff');
  cv.hline(26, 33, 22, '#7d4f30');
  cv.vline(28, 33, 5, '#7d4f30');
  cv.vline(45, 33, 5, '#7d4f30');
  cv.shadow(26, 38, 22);
  // Petite table ronde et un verre
  solid(cv, 17, 34, 8, 2, 0.84, '#c9ced6');
  cv.box(17, 34, 8, 2, '#c9ced6');
  cv.vline(21, 36, 5, '#8b93a1');
  cv.rect(19, 41, 5, 1, '#8b93a1');
  cv.sprite(['A', 'A'], 20, 32, { A: '#ffb84d' });
}

function entrance(cv: Canvas) {
  // Porte
  cv.box(4, 3, 14, 21, '#a8713f');
  cv.frame(5, 5, 12, 8, '#7d4f30');
  cv.frame(5, 14, 12, 8, '#7d4f30');
  cv.rect(15, 14, 2, 2, '#ffd76a');
  rug(cv, 2, 26, 18, 4, '#c27ba0');
  // Portemanteau et manteaux
  cv.hline(24, 4, 14, '#7d4f30');
  cv.box(25, 5, 5, 12, FABRIC.bleu);
  cv.box(31, 5, 5, 10, FABRIC.corail);
  cv.sprite(['.yy.', 'yyyy'], 33, 1, { y: '#ffd76a' }); // chapeau
  // Meuble à chaussures
  solid(cv, 24, 26, 14, 8, 0.82, '#a8713f');
  cv.box(24, 26, 14, 8, '#a8713f');
  cv.sprite(['rr.bb', 'rrrbbb'], 26, 24, { r: '#e05252', b: '#3a3f5c' });
  cv.shadow(24, 34, 14);
  // Miroir et console avec les clés
  cv.box(43, 4, 9, 11, '#bfe6ff');
  cv.set(45, 6, '#ffffff');
  solid(cv, 41, 17, 14, 3, 0.82, '#b7794a');
  cv.box(41, 17, 14, 3, '#b7794a');
  cv.vline(42, 20, 10, '#7d4f30');
  cv.vline(53, 20, 10, '#7d4f30');
  cv.sprite(['.m.', 'mym'], 46, 15, { m: '#c9ced6', y: '#ffd76a' });
  cv.shadow(41, 30, 14);
}

function storage(cv: Canvas) {
  solid(cv, 2, 3, 24, 20, 0.84, '#c9ced6');
  cv.box(2, 3, 24, 20, '#c9ced6');
  for (const sy of [9, 15]) cv.hline(3, sy, 22, '#8b93a1');
  // Boîtes et bacs posés sur les étagères (x, haut, hauteur, couleur)
  const boxes: [number, number, number, C][] = [[4, 5, 4, '#d9a066'], [12, 4, 5, '#7fc8ff'], [19, 6, 3, '#d9a066'], [4, 11, 4, '#ff8fab'], [13, 10, 5, '#d9a066'], [4, 17, 5, '#8fd16a'], [14, 18, 4, '#d9a066']];
  for (const [bx, by, bh, c] of boxes) cv.box(bx, by, 7, bh, c);
  // Armoire métallique à deux portes
  solid(cv, 33, 12, 15, 20, 0.85, '#b9c1d6');
  cv.box(32, 12, 16, 20, '#c3cadb');
  cv.vline(40, 13, 18, '#8b93a1');
  cv.rect(38, 21, 1, 3, '#5f6677');
  cv.rect(42, 21, 1, 3, '#5f6677');
  for (const vy of [15, 16]) {
    cv.hline(34, vy, 4, '#8b93a1');
    cv.hline(43, vy, 4, '#8b93a1');
  }
  cv.shadow(32, 32, 16);
  // Panier à linge
  solid(cv, 51, 26, 10, 9, 0.84, '#d9a066', '#7a5a3a');
  cv.box(51, 26, 10, 9, '#d9a066');
  cv.sprite(['.bb.r', 'bbrrr'], 52, 24, { b: FABRIC.bleu, r: FABRIC.rose });
  cv.shadow(51, 35, 10);
  // Ampoule au plafond
  cv.vline(29, 0, 5, INK);
  cv.rect(28, 5, 3, 3, '#ffd76a');
  cv.lights.push({ x: 29, y: 7, r: 26, color: '#ffe39a', strength: 0.55 });
}

/* ---------- Désordre selon l'état ---------- */

const WEB = ['XXXXXXXXX', 'X..X..X..', 'X.X.X.X..', 'XX..XX...', 'X..X.X...', 'X.X..X...', 'XX..X....', 'X.X......', 'X........'];

type Bit = [string[], Record<string, C>];
const LEAVES: Bit[] = [
  [['ab', '.a'], { a: '#d9822b', b: '#b85c1e' }],
  [['a.', 'ba'], { a: '#c9a227', b: '#a8741a' }],
  [['.a', 'ab'], { a: '#b85c1e', b: '#8a4a1c' }],
];
const WEEDS: Bit[] = [
  [['g.g', '.G.'], { g: '#9bd676', G: '#3a8f4b' }],
  [['.y.', 'gGg', '.G.'], { y: '#ffd23f', g: '#9bd676', G: '#3a8f4b' }],
  [['G.g', 'gG.', '.G.'], { g: '#9bd676', G: '#3a8f4b' }],
];
/** Ce qui traîne par terre quand la pièce attend : selon la pièce, autre chose que de la poussière. */
const LITTER: Partial<Record<RoomKind, { items: Bit[]; n: number; dust: boolean }>> = {
  terrasse: { items: LEAVES, n: 4, dust: true },
  jardin: { items: [...LEAVES, ...WEEDS, ...WEEDS], n: 7, dust: false },
  potager: { items: [...WEEDS, ...WEEDS, LEAVES[0]], n: 7, dust: false },
  abri: { items: [...LEAVES, ...WEEDS], n: 6, dust: false },
  exterieur: { items: [...LEAVES, ...WEEDS], n: 5, dust: false },
  cour: { items: [...LEAVES, ...WEEDS], n: 6, dust: false },
  piscine: { items: LEAVES, n: 5, dust: false },
  voiture: { items: LEAVES, n: 4, dust: false },
  veranda: { items: LEAVES, n: 3, dust: true },
  garage: { items: [[['kk.', 'kkk', '.kk'], { k: '#4a4658' }], [['.k', 'kk'], { k: '#4a4658' }]], n: 2, dust: true },
  enfant: {
    items: [[['rr', 'rr'], { r: '#e05252' }], [['bb', 'bb'], { b: '#6c8cd5' }], [['yy', 'yy'], { y: '#ffd76a' }], [['.g.', 'ggg'], { g: '#5cbf6a' }], [['KrK', 'rrr', 'K.K'], { K: INK, r: '#ff8fab' }]],
    n: 4, dust: true,
  },
  dressing: {
    items: [[['.BB', '.BB', 'BBB', 'BB.'], { B: '#ff8fab' }], [['b.b', 'bbb', 'bbb'], { b: '#6c8cd5' }], [['.BB', 'BBB', 'BB.'], { B: '#ffd76a' }], [['ggg', 'g.g', 'g.g'], { g: '#5cbf6a' }]],
    n: 3, dust: true,
  },
  buanderie: { items: [[['.BB', '.BB', 'BBB', 'BB.'], { B: '#f4f0ff' }], [['b.b', 'bbb', 'bbb'], { b: '#ff8fab' }], [['.BB', 'BBB', 'BB.'], { B: '#6c8cd5' }]], n: 3, dust: true },
  atelier: { items: [[['ss', '.s'], { s: '#e8d3a8' }], [['s.s', '.s.'], { s: '#d9b98a' }], [['s'], { s: '#e8d3a8' }]], n: 7, dust: true },
  sallemanger: { items: [[['m.', '.m'], { m: '#f1e3cf' }], [['m'], { m: '#e8d3a8' }], [['mm'], { m: '#d9a066' }]], n: 6, dust: true },
  animaux: { items: [[['l.l', '.l.'], { l: '#d9c7a8' }], [['l'], { l: '#c9b48f' }], [['ll', '.l'], { l: '#d9c7a8' }]], n: 8, dust: true },
  communes: { items: [[['www', 'wrw', 'www'], { w: '#f4f0ff', r: '#e05252' }], [['yyy', 'yyy'], { y: '#ffd76a' }], [['.ww', 'www', 'ww.'], { w: '#f4f0ff' }]], n: 3, dust: true },
  sport: { items: [[['tttt', 'tttt'], { t: '#7fd4ff' }], [['b', 'B', 'B'], { b: '#f4f0ff', B: '#6c8cd5' }]], n: 1, dust: true },
};
/** Là où le désordre peut tomber : le sol, sous cette ligne (plus bas quand un grand décor occupe le fond). */
const GROUND_TOP: Partial<Record<RoomKind, number>> = { exterieur: 38, voiture: 38, abri: 36, cour: 30 };

/** Le désordre des pièces de la deuxième partie et du dehors : ce qui traîne dépend de la pièce. */
function messMore(cv: Canvas, level: Level | null, seed: string, kind: RoomKind) {
  if (level !== 'todo' && level !== 'urgent') return;
  const urgent = level === 'urgent';
  const outside = OUTSIDE.has(kind);
  const rand = seeded(seed + 'bazar');
  const top = GROUND_TOP[kind] ?? FLOOR + 6;
  const spot = (w: number, h = 2) => [2 + Math.floor(rand() * (HD_W - w - 4)), top + Math.floor(rand() * Math.max(1, HD_H - top - h - 1))] as const;
  const set = LITTER[kind] ?? { items: [] as Bit[], n: 0, dust: true };
  for (let i = 0; i < (urgent ? set.n * 3 : set.n) && set.items.length; i++) {
    const [rows, pal] = set.items[Math.floor(rand() * set.items.length)];
    cv.sprite(rows, ...spot(rows[0].length, rows.length), pal);
  }
  if (set.dust) {
    for (let i = 0; i < (urgent ? 7 : 4); i++) cv.sprite(['dD'], ...spot(2, 1), { D: '#6f6982', d: '#9d96ad' });
    for (let i = 0; i < (urgent ? 3 : 1); i++) cv.sprite(['.dd..', 'dDDd.', 'DDDDd', '.DDD.'], ...spot(5, 4), { D: '#6f6982', d: '#9d96ad' });
  }
  if (!urgent) return;
  if (!outside) {
    cv.sprite(WEB, 2, 2, { X: '#e6e4ee' });
    cv.sprite(WEB.map((l) => [...l].reverse().join('')), HD_W - 11, 2, { X: '#e6e4ee' });
    cv.sprite(['.K.', 'KKK', 'K.K'], 6, 9, { K: INK });
    cv.vline(7, 6, 3, '#e6e4ee');
  }
  // Une tache au sol, et tout devient un peu terne
  const [tx, ty] = spot(8, 3);
  cv.map((c) => dark(c, 0.18), tx, ty, 7, 2);
  cv.map((c) => dark(c, 0.18), tx + 1, ty + 2, 5, 1);
  cv.map((c) => grey(dark(c, outside ? 0.03 : 0.06), outside ? 0.14 : 0.25));
}

function mess(cv: Canvas, level: Level | null, seed: string, kind: RoomKind) {
  if (MORE.has(kind) || OUTSIDE.has(kind)) return messMore(cv, level, seed, kind);
  const rand = seeded(seed + 'poussiere');
  const spot = (w: number) => [2 + Math.floor(rand() * (HD_W - w - 4)), FLOOR + 6 + Math.floor(rand() * (HD_H - FLOOR - 10))] as const;
  const bunny = (x: number, y: number) => cv.sprite(['.dd..', 'dDDd.', 'DDDDd', '.DDD.'], x, y, { D: '#6f6982', d: '#9d96ad' });
  const speck = (x: number, y: number) => cv.sprite(['dD'], x, y, { D: '#6f6982', d: '#9d96ad' });
  if (level === 'todo') {
    for (let i = 0; i < 6; i++) speck(...spot(2));
    for (let i = 0; i < 2; i++) bunny(...spot(5));
  }
  if (level === 'urgent') {
    // Toiles d'araignée dans les deux coins, avec leur habitante
    cv.sprite(WEB, 2, 2, { X: '#e6e4ee' });
    cv.sprite(WEB.map((l) => [...l].reverse().join('')), HD_W - 11, 2, { X: '#e6e4ee' });
    cv.sprite(['.K.', 'KKK', 'K.K'], 6, 9, { K: INK });
    cv.vline(7, 6, 3, '#e6e4ee');
    for (let i = 0; i < 4; i++) bunny(...spot(5));
    for (let i = 0; i < 8; i++) speck(...spot(2));
    // Une tache, une chaussette, un papier froissé
    const [tx, ty] = spot(8);
    cv.map((c) => dark(c, 0.18), tx, ty, 7, 2);
    cv.map((c) => dark(c, 0.18), tx + 1, ty + 2, 5, 1);
    cv.sprite(['.BB', '.BB', 'BBB', 'BB.'], ...spot(3), { B: FABRIC.rose });
    cv.sprite(['.ww', 'www', 'ww.'], ...spot(3), { w: '#f4f0ff' });
    // Tout est un peu terne
    cv.map((c) => grey(dark(c, 0.06), 0.25));
  }
}


/* ---------- Profondeur : murs de côté et sol en perspective ---------- */

const SIDE = 7; // largeur des murs de côté, au plus près

/** Hauteur du bas des murs de côté à la colonne x (le mur du fond s'arrête en FLOOR). */
const sideBottom = (x: number) => {
  const cx = x < VX ? SIDE : HD_W - 1 - SIDE;
  return FLOOR + ((FLOOR - VY) / (cx - VX)) * (x - cx);
};

function perspectiveFloor(cv: Canvas, kind: RoomKind, seed: string) {
  const rand = seeded(seed + 'parquet');
  const style = floorStyle(kind);
  const { a, b } = style;
  const base = a;
  // u : position de gauche à droite (constante le long d'une ligne de fuite), t : profondeur
  const uv = (x: number, y: number) => [(x + 0.5 - VX) / (y + 0.5 - VY), 60 / (y + 0.5 - VY)] as const;
  const plank = (u: number) => Math.floor(u / 0.16);
  for (let y = FLOOR; y < HD_H; y++)
    for (let x = 0; x < HD_W; x++) {
      const [u, t] = uv(x, y);
      const [, tNext] = uv(x, y + 1);
      let c: C;
      if (style.mode === 'tile') {
        const tu = Math.floor(u / 0.42);
        const tt = Math.floor(t / 0.9);
        c = (tu + tt) % 2 ? b : a;
        const [uR] = uv(x + 1, y);
        if (Math.floor(uR / 0.42) !== tu || Math.floor(tNext / 0.9) !== tt) c = dark(c, 0.12);
        else if ((x * 7 + y * 3) % 23 === 0) c = light(c, 0.35); // reflet
      } else if (style.mode === 'grass') {
        // Pelouse tondue en bandes, quelques brins plus sombres ou plus clairs
        c = Math.floor(t / 0.5) % 2 ? a : b;
        const r = rand();
        if (r < 0.1) c = dark(c, 0.13);
        else if (r < 0.15) c = light(c, 0.16);
      } else if (style.mode === 'gravel') {
        const r = rand();
        c = r < 0.16 ? b : r < 0.24 ? light(a, 0.3) : r < 0.27 ? dark(b, 0.2) : a;
      } else if (style.mode === 'plain') {
        // Béton : uni, à peine moucheté
        const r = rand();
        c = r < 0.06 ? b : r < 0.09 ? light(a, 0.12) : a;
      } else {
        const p = plank(u);
        const shift = ((p * 37) % 10) / 10;
        const seg = Math.floor(t / 1.6 + shift);
        const segNext = Math.floor(tNext / 1.6 + shift);
        const tone = [0, 0.07, -0.05, 0.03, -0.02][((p % 5) + 5) % 5];
        c = tone >= 0 ? light(base, tone) : dark(base, -tone);
        const [uR] = uv(x + 1, y);
        if (plank(uR) !== p) c = dark(base, 0.24);
        else if (seg !== segNext) c = dark(base, 0.18);
        else if (rand() < 0.05) c = dark(c, 0.08);
      }
      cv.set(x, y, c);
    }
  if (OUTDOOR.has(kind)) {
    // Dehors : le fond s'éclaircit un peu vers l'horizon
    cv.map((c, _x, y) => (y < FLOOR + 3 ? light(c, 0.1 - (y - FLOOR) * 0.03) : c), 0, FLOOR, HD_W, 3);
    return;
  }
  // Ombre au pied des murs
  for (let x = 0; x < HD_W; x++) {
    const yb = Math.max(FLOOR, Math.ceil(sideBottom(x)));
    const top = x <= SIDE || x >= HD_W - 1 - SIDE ? yb : FLOOR;
    for (const [dy, t] of [[0, 0.24], [1, 0.1]] as const) {
      const c = cv.get(x, top + dy);
      if (c) cv.set(x, top + dy, dark(c, t));
    }
  }
}

/** Les deux murs de côté, plus sombres, avec leur plinthe qui suit la perspective. */
function sideWalls(cv: Canvas, kind: RoomKind) {
  const base = kind === 'terrasse' ? null : WALLS[kind];
  for (const left of [true, false]) {
    for (let i = 0; i <= SIDE; i++) {
      const x = left ? i : HD_W - 1 - i;
      const bottom = Math.round(sideBottom(x));
      for (let y = 0; y < bottom + 1; y++) {
        if (base) {
          let c = dark(base, 0.2 + (SIDE - i) * 0.008);
          if (y < 3) c = dark(c, 0.1);
          cv.set(x, y, c);
        }
      }
      // Plinthe le long du mur de côté, et sol jusqu'au mur
      cv.set(x, bottom - 1, base ? '#e6dccb' : '#5f6677');
      cv.set(x, bottom, base ? '#a89980' : INK);
      for (let y = bottom + 1; y < FLOOR + 6 && y < HD_H; y++) if (y >= FLOOR && cv.get(x, y) === null) cv.set(x, y, WOOD);
    }
    // L'arête du coin
    const cx = left ? SIDE + 1 : HD_W - 2 - SIDE;
    if (base) for (let y = 2; y < FLOOR - 1; y++) cv.set(cx, y, dark(base, 0.3));
  }
}

/* ---------- Petits objets en plus ---------- */

function clock(cv: Canvas, x: number, y: number) {
  for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
    const d = i * i + j * j;
    if (d <= 11) cv.set(x + i, y + j, d >= 7 ? INK : '#fbf7ee');
  }
  cv.vline(x, y - 2, 2, INK);
  cv.hline(x, y, 2, '#e05252');
}

function shelf(cv: Canvas, x: number, y: number, w: number, items: string) {
  cv.box(x, y, w, 2, '#a8713f');
  cv.set(x + 1, y + 2, '#7d4f30');
  cv.set(x + w - 2, y + 2, '#7d4f30');
  let i = x + 1;
  for (const it of items) {
    if (it === 'm') { cv.sprite(['mm.', 'mmK'], i, y - 2, { m: '#f4f0ff', K: INK }); i += 4; }
    else if (it === 'b') { cv.rect(i, y - 4, 1, 4, FABRIC.bleu); cv.rect(i + 1, y - 3, 1, 3, FABRIC.rose); cv.rect(i + 2, y - 4, 1, 4, FABRIC.jaune); i += 4; }
    else if (it === 'p') { cv.sprite(['.g.', 'ggg', 'ttt'], i, y - 3, { g: '#5cbf6a', t: '#d9774a' }); i += 4; }
    else if (it === 'f') { cv.sprite(['KKK', 'KyK', 'KKK'], i, y - 3, { K: '#7d4f30', y: '#ffd76a' }); i += 4; }
    else if (it === 'v') { cv.sprite(['.w.', 'ww.', 'ww.'], i, y - 3, { w: '#bfe6ff' }); i += 3; }
  }
}

function pendant(cv: Canvas, x: number, len: number) {
  cv.vline(x, 0, len, INK);
  cv.sprite(['.KK.', 'KyyK', 'yyyy'], x - 1, len, { K: '#3a3f5c', y: '#ffd76a' });
  cv.lights.push({ x, y: len + 4, r: 20, color: '#ffd27a', strength: 0.4 });
}

function garland(cv: Canvas, x0: number, x1: number, y: number, sag: number) {
  for (let x = x0; x <= x1; x++) {
    const t = (x - x0) / (x1 - x0);
    const yy = y + Math.round(Math.sin(t * Math.PI) * sag);
    cv.set(x, yy, '#3b3548');
    if ((x - x0) % 4 === 2) {
      const c = ['#ffd76a', '#ff8fab', '#7fd4ff', '#8fd16a'][((x - x0) / 4) % 4 | 0];
      cv.set(x, yy + 1, c);
      cv.lights.push({ x, y: yy + 1, r: 4, color: c, strength: 0.35 });
    }
  }
}

function petBowls(cv: Canvas, x: number, y: number) {
  cv.sprite(['.KKKK.', 'KccccK', '.KKKK.'], x, y, { K: '#e05252', c: '#a8713f' });
  cv.sprite(['.KKKK.', 'KwwwwK', '.KKKK.'], x + 7, y, { K: '#6c8cd5', w: '#bfe6ff' });
}

/** Un arbre à chat : niche, plateformes en moquette, poteaux en corde, pompon qui pend. */
function catTree(cv: Canvas, x: number, y: number) {
  const rope = '#e3cfa6';
  const carpet = '#f0e6d6';
  const post = (px: number, top: number, h: number) => {
    for (let j = 0; j < h; j++) cv.rect(px, top + j, 2, 1, j % 2 ? rope : dark(rope, 0.18));
  };
  post(x + 2, y + 3, 15);
  post(x + 8, y + 9, 9);
  solid(cv, x, y, 7, 3, 0.93, carpet);
  cv.box(x, y, 7, 3, carpet); // plateforme du haut
  solid(cv, x + 4, y + 7, 8, 6, 0.93, carpet);
  cv.box(x + 4, y + 7, 8, 6, carpet); // niche
  cv.rect(x + 7, y + 9, 3, 3, '#5a4a3a');
  solid(cv, x - 1, y + 17, 14, 3, 0.93, carpet);
  cv.box(x - 1, y + 17, 14, 3, carpet); // socle
  cv.vline(x + 6, y + 3, 2, INK); // pompon
  cv.set(x + 6, y + 5, '#ff8fab');
  cv.shadow(x - 1, y + 20, 14);
}

function extras(cv: Canvas, kind: RoomKind) {
  switch (kind) {
    case 'chambre':
      garland(cv, 36, 61, 3, 3);
      shelf(cv, 25, 15, 10, 'bf');
      cv.sprite(['ww.ww', 'pp.pp'], 8, 44, { w: '#f4f0ff', p: '#ff8fab' }); // chaussons
      break;
    case 'salon':
      clock(cv, 37, 8);
      catTree(cv, 1, 25);
      break;
    case 'cuisine':
      cv.hline(37, 10, 8, '#8b93a1'); // barre et ustensiles
      cv.sprite(['m.m.m', 'm.m.m', 'K.m.K', '..K..'], 38, 11, { m: '#c9ced6', K: INK });
      petBowls(cv, 47, 42);
      break;
    case 'bain':
      cv.sprite(['.yy.', 'yyyo', '.yy.'], 20, 19, { y: '#ffd23f', o: '#f2994a' }); // canard
      cv.sprite(['p.b', 'p.b', 'ppb'].map((l) => l), 10, 19, { p: '#ff8fab', b: '#7fd4ff' });
      plantHanging(cv, 30, 0);
      break;
    case 'wc':
      cv.box(18, 4, 8, 10, '#ffd76a'); // affiche
      cv.sprite(['.K.K', 'KKKK', '.KK.'], 20, 7, { K: INK });
      for (let i = 0; i < 3; i++) cv.box(46, 25 + i * 3, 6, 3, '#ffffff');
      break;
    case 'bureau':
      cv.box(31, 3, 10, 9, '#c98f5a'); // tableau de liège
      cv.rect(33, 5, 3, 3, '#ffd76a');
      cv.rect(37, 4, 2, 3, '#ff8fab');
      cv.rect(35, 8, 3, 2, '#7fd4ff');
      cv.sprite(['mm.', 'mmK'], 9, 18, { m: '#ff8fab', K: INK }); // tasse
      break;
    case 'cabinet':
      clock(cv, 39, 8);
      pendant(cv, 31, 3);
      break;
    case 'terrasse':
      cv.sprite(['.KK.', 'KKKy', '.KK.', '..K.'], 40, 10, { K: '#3a3f5c', y: '#ffb84d' }); // oiseau
      break;
    case 'entree':
    case 'logement':
      solid(cv, 19, 28, 4, 8, 0.88, '#3a3f5c');
      cv.box(19, 28, 4, 8, '#3a3f5c'); // porte-parapluie
      cv.vline(20, 22, 6, '#e05252');
      cv.sprite(['.rr.', 'rrrr'], 19, 21, { r: '#e05252' });
      clock(cv, 58, 18);
      break;
    case 'rangement':
      cv.vline(28, 16, 18, '#a8713f'); // balai
      cv.sprite(['.yyy.', 'yyyyy', 'y.y.y'], 26, 34, { y: '#e8b84a' });
      solid(cv, 30, 36, 6, 5, 0.86, '#6c8cd5', '#bfe6ff');
      cv.box(30, 36, 6, 5, '#6c8cd5'); // seau
      break;
    default:
      clock(cv, 26, 8);
      shelf(cv, 2, 20, 10, 'bm');
  }
}

function plantHanging(cv: Canvas, x: number, y: number) {
  // Suspension en macramé, pot blanc, lianes qui retombent
  cv.vline(x + 1, y, 4, '#d9c7a8');
  cv.vline(x + 5, y, 4, '#d9c7a8');
  cv.set(x + 3, y, '#d9c7a8');
  cv.box(x, y + 4, 7, 4, '#e9e4da');
  for (let i = 0; i < 7; i++) cv.set(x + i, y + 3, i % 2 ? '#3a8f4b' : '#5cbf6a');
  const vines: [number, number][] = [[0, 6], [2, 9], [4, 5], [6, 8]];
  for (const [dx, len] of vines)
    for (let j = 0; j < len; j++) cv.set(x + dx + (j % 3 === 2 ? 1 : 0), y + 8 + j, j % 2 ? '#3a8f4b' : '#5cbf6a');
}

/* ---------- Dehors : ciel, haies, arbres ---------- */

function openSky(cv: Canvas, sunX: number) {
  for (let y = 0; y < FLOOR; y++) cv.hline(0, y, HD_W, mix('#6fb8f0', '#d9f2ff', y / FLOOR));
  for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y <= 13) cv.set(sunX + x, 6 + y, x * x + y * y <= 6 ? '#fff3a8' : '#ffd23f');
  cv.lights.push({ x: sunX, y: 6, r: 60, color: '#fff1c2', strength: 0.45 });
  const cloud = ['..hhh.....', '.hhhhhh.hh', 'hhhhhhhhhh', '.ssssssss.'];
  const left = sunX > 32;
  cv.sprite(cloud, left ? 8 : 44, 3, { h: '#ffffff', s: '#dbeefa' });
  cv.sprite(cloud, left ? 30 : 22, 9, { h: '#ffffff', s: '#dbeefa' });
}

/** Une haie au fond : plus elle attend, plus elle déborde. */
function hedge(cv: Canvas, y0: number, level: Level | null, seed: string, x0 = 0, x1 = HD_W - 1) {
  const rand = seeded(seed + 'haie');
  for (let x = x0; x <= x1; x++) {
    const wild = level === 'urgent' ? Math.floor(rand() * 4) : level === 'todo' ? Math.floor(rand() * 2) : 0;
    const top = y0 - wild + (x % 7 === 0 ? 1 : 0);
    for (let y = top; y < FLOOR; y++) cv.set(x, y, (x + y * 2) % 5 === 0 ? '#2f7a3f' : (x * 3 + y) % 7 === 0 ? '#5cbf6a' : '#3f9a4f');
    cv.set(x, top, '#6fcf7a');
  }
}

function fence(cv: Canvas, y0: number) {
  for (let x = 0; x < HD_W; x++) {
    const top = y0 + (x % 4 === 1 ? -1 : 0);
    for (let y = top; y < FLOOR; y++) cv.set(x, y, x % 4 === 3 ? '#a8713f' : y === top ? '#f1dcb4' : '#d9b98a');
  }
  cv.hline(0, y0 + 3, HD_W, '#b98d5c');
}

/** Un arbre : (x, y) est le centre du feuillage. */
function tree(cv: Canvas, x: number, y: number, r: number) {
  cv.rect(x - 1, y + r - 2, 3, FLOOR + 5 - (y + r - 2), '#7d4f30');
  cv.vline(x + 1, y + r - 2, FLOOR + 5 - (y + r - 2), '#5a3820');
  for (let j = -r; j <= r; j++)
    for (let i = -r; i <= r; i++) {
      const d = i * i + j * j * 1.25;
      if (d > r * r) continue;
      let c = i + j < -r / 2 ? '#6fcf7a' : i + j > r / 2 ? '#2f7a3f' : '#3f9a4f';
      if ((i * 3 + j * 5 + 40) % 7 === 0) c = light(c, 0.18);
      if (d > r * r - r * 1.6) c = '#2a6a3a';
      cv.set(x + i, y + j, c);
    }
  cv.shadow(x - 4, FLOOR + 5, 9);
}

/** Les vitres de la véranda : le ciel et le jardin derrière des montants blancs. */
function glassWall(cv: Canvas) {
  for (let y = 0; y <= WALL_END; y++) cv.hline(0, y, HD_W, y < 13 ? mix('#7cc4f5', '#dff4ff', y / 13) : (y % 2 ? '#4fa65d' : '#5cbf6a'));
  cv.sprite(['..hhh.....', '.hhhhhh.hh', 'hhhhhhhhhh'], 12, 4, { h: '#ffffff' });
  cv.sprite(['..hhh.....', '.hhhhhh.hh', 'hhhhhhhhhh'], 40, 7, { h: '#ffffff' });
  for (let x = 0; x < HD_W; x++) if ((x * 5) % 13 === 0) cv.set(x, 12, '#3a8f4b'); // cime des arbustes
  for (let x = 7; x < HD_W; x += 8) cv.vline(x, 0, WALL_END + 1, '#f4f4f8');
  for (let x = 8; x < HD_W; x += 8) cv.vline(x, 0, WALL_END + 1, '#c9ced6');
  cv.hline(0, 0, HD_W, '#c9ced6');
  cv.hline(0, 1, HD_W, '#f4f4f8');
  cv.hline(0, 9, HD_W, '#f4f4f8');
  cv.rect(0, 19, HD_W, 3, '#e9e4da'); // muret
  cv.hline(0, 18, HD_W, '#f4f4f8');
  cv.hline(0, 22, HD_W, '#f2e8da');
  cv.hline(0, 23, HD_W, '#b9a98f');
}

/* ---------- Voiture ---------- */

const rep = (ch: string, n: number) => ch.repeat(n);
const CAR = [
  rep('.', 10) + rep('K', 14) + rep('.', 10),
  rep('.', 9) + 'K' + rep('W', 6) + 'K' + rep('W', 7) + 'K' + rep('.', 9),
  rep('.', 8) + 'K' + rep('W', 7) + 'K' + rep('W', 8) + 'K' + rep('.', 8),
  rep('.', 7) + 'K' + rep('W', 8) + 'K' + rep('W', 9) + 'K' + rep('.', 7),
  '..' + rep('K', 6) + rep('C', 8) + 'K' + rep('C', 10) + rep('K', 5) + '..',
  '.K' + rep('C', 14) + 'K' + rep('C', 15) + 'K.',
  'KL' + rep('C', 14) + 'K' + rep('C', 15) + 'RK',
  'K' + rep('C', 12) + 'K' + 'CC' + 'K' + rep('C', 9) + 'K' + rep('C', 6) + 'K',
  'K' + rep('c', 4) + rep('T', 5) + rep('c', 13) + rep('T', 5) + rep('c', 5) + 'K',
  'K' + rep('G', 3) + rep('T', 7) + rep('G', 11) + rep('T', 7) + rep('G', 4) + 'K',
  '.' + rep('K', 3) + 'TTTHTTT' + rep('K', 11) + 'TTTHTTT' + rep('K', 4) + '.',
  rep('.', 4) + rep('T', 7) + rep('.', 11) + rep('T', 7) + rep('.', 5),
  rep('.', 5) + rep('T', 5) + rep('.', 13) + rep('T', 5) + rep('.', 6),
];

/** Une voiture de profil (34 × 13). Plus elle attend, plus elle est couverte de boue. */
function car(cv: Canvas, x: number, y: number, c: C, level: Level | null, seed: string) {
  const glass = level === 'urgent' ? '#b9c4b4' : '#bfe6ff';
  cv.sprite(CAR, x, y, { K: INK, W: glass, C: c, c: dark(c, 0.22), G: '#8b93a1', L: '#ffe9a8', R: '#b83237', T: '#3a3f5c', H: '#c9ced6' });
  for (let i = 0; i < 16; i++) cv.set(x + 2 + i * 2, y + 5, light(c, 0.3)); // reflet le long de la caisse
  if (level !== 'urgent') {
    cv.set(x + 11, y + 1, '#ffffff');
    cv.set(x + 12, y + 2, '#ffffff');
    cv.set(x + 19, y + 1, '#ffffff');
  }
  cv.shadow(x + 3, y + 13, 28);
  const rand = seeded(seed + 'boue');
  const n = level === 'urgent' ? 34 : level === 'todo' ? 11 : 0;
  for (let i = 0; i < n; i++) {
    const px = x + 1 + Math.floor(rand() * 32);
    const py = y + 6 + Math.floor(rand() * 4);
    const cur = cv.get(px, py);
    if (cur === c || cur === dark(c, 0.22) || cur === '#8b93a1') {
      cv.set(px, py, rand() < 0.5 ? '#8a6a48' : '#6b4f36');
      if (rand() < 0.5 && cv.get(px + 1, py) === cur) cv.set(px + 1, py, '#8a6a48');
    }
  }
}

/* ---------- Les scènes du dehors ---------- */

function garden(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'jardin');
  hedge(cv, 14, level, seed);
  tree(cv, 9, 9, 8);
  // Massif de fleurs au pied de la haie (fanées quand tout attend)
  for (let x = 20; x < 62; x++) {
    cv.set(x, 23, '#5a3a28');
    if (x % 3 === 0) {
      const wilted = level === 'urgent' && (x / 3) % 2 === 0;
      cv.set(x, 22, wilted ? '#a8741a' : ['#ff8fab', '#ffd23f', '#ffffff', '#c27ba0'][(x / 3) % 4 | 0]);
      cv.set(x, 23, '#3a8f4b');
    }
  }
  // Banc
  cv.box(36, 26, 18, 5, '#a8713f');
  cv.hline(37, 28, 16, '#7d4f30');
  solid(cv, 35, 31, 20, 3, 0.9, '#b7794a');
  cv.box(35, 31, 20, 3, '#b7794a');
  cv.vline(36, 34, 4, '#7d4f30');
  cv.vline(53, 34, 4, '#7d4f30');
  cv.shadow(35, 38, 20);
  // Arrosoir
  cv.sprite(['...mm..', 'm.mmmm.', 'mmmmmmk', '..mmmm.', '..mmmm.'], 22, 33, { m: '#7fb4d8', k: '#5f8fb8' });
  if (level === 'ok') cv.sprite(['p.p', '.K.', 'p.p'], 27, 17, { p: '#ff8fab', K: INK }); // papillon
  // L'herbe pousse : des touffes de plus en plus hautes
  const tufts = level === 'urgent' ? 30 : level === 'todo' ? 11 : 0;
  for (let i = 0; i < tufts; i++) {
    const tx = 2 + Math.floor(rand() * 58);
    const ty = 27 + Math.floor(rand() * 18);
    cv.sprite(level === 'urgent' ? ['G..G', '.Gg.', '.GG.'] : ['G.G', '.G.'], tx, ty, { G: '#3a8f4b', g: '#9bd676' });
  }
}

function facade(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'facade');
  const wallC = '#f3e1c4';
  const tileA = '#d86f45';
  const tileB = '#c45f3a';
  // Cheminée, puis le toit
  cv.box(43, 0, 6, 8, '#c98f6a');
  cv.hline(42, 0, 8, INK);
  for (let y = 2; y <= 12; y++) {
    const inset = Math.round((12 - y) * 0.8);
    for (let x = 4 + inset; x <= 59 - inset; x++) cv.set(x, y, (y % 2 === 0 ? x % 4 < 2 : (x + 2) % 4 < 2) ? tileA : tileB);
    cv.set(4 + inset, y, INK);
    cv.set(59 - inset, y, INK);
  }
  cv.hline(12, 1, 40, INK);
  cv.hline(13, 2, 38, '#e98a5f');
  // Gouttière et descente
  cv.hline(3, 13, 58, '#aab2bf');
  cv.hline(3, 14, 58, '#6f7786');
  cv.vline(57, 15, 20, '#aab2bf');
  cv.vline(58, 15, 20, '#6f7786');
  // Façade et soubassement
  cv.rect(6, 15, 51, 20, wallC);
  cv.rect(6, 32, 51, 3, '#d9c7a8');
  cv.vline(5, 15, 20, INK);
  cv.vline(56, 15, 20, '#b9a98f');
  // Fenêtres à volets et jardinières
  for (const wx of [11, 42]) {
    cv.rect(wx, 18, 10, 9, INK);
    for (let j = 0; j < 7; j++) cv.hline(wx + 1, 19 + j, 8, mix('#7cc4f5', '#d8f2ff', j / 7));
    cv.vline(wx + 5, 19, 7, '#f4f4f8');
    cv.hline(wx + 1, 22, 8, '#f4f4f8');
    for (const sx of [wx - 3, wx + 10]) {
      cv.rect(sx, 18, 3, 9, '#6c8cd5');
      for (let j = 19; j < 27; j += 2) cv.hline(sx, j, 3, '#4f6fb8');
    }
    cv.hline(wx - 1, 27, 12, '#a8713f');
    for (let i = 0; i < 5; i++) cv.set(wx + i * 2, 26, i % 2 ? '#ff8fab' : '#e05252');
  }
  // Porte, marquise, lanterne, marche
  cv.box(27, 20, 10, 15, '#7d4f30');
  cv.frame(29, 22, 6, 5, '#5a3820');
  cv.frame(29, 28, 6, 5, '#5a3820');
  cv.set(35, 28, '#ffd76a');
  cv.hline(25, 19, 14, '#b8553a');
  cv.hline(25, 18, 14, INK);
  cv.set(39, 22, '#ffd76a');
  cv.set(39, 21, INK);
  cv.box(25, 35, 14, 2, '#c9ced6');
  // Allée jusqu'à la porte
  for (let y = 37; y < HD_H; y++) {
    const hw = Math.round(7 + (y - 37) * 0.9);
    for (let x = 32 - hw; x < 32 + hw; x++) cv.set(x, y, (x * 5 + y * 3) % 11 === 0 ? '#c2b6a0' : (x + y) % 7 === 0 ? '#ebe2d0' : '#d9cfbd');
  }
  // Buissons sous les fenêtres
  for (const bx of [10, 43]) cv.sprite(['..gggg..', '.gGggGg.', 'gggGgggg', 'GgggggGG'], bx, 31, { g: '#4fa65d', G: '#3a8f4b' });
  // Ce qui s'encrasse : mousse sur le toit, feuilles dans la gouttière, coulures sur la façade, lierre
  const moss = level === 'urgent' ? 30 : level === 'todo' ? 9 : 0;
  for (let i = 0; i < moss; i++) {
    const mx = 8 + Math.floor(rand() * 48);
    const my = 3 + Math.floor(rand() * 10);
    for (let k = 0; k < 2; k++) {
      const cur = cv.get(mx + k, my);
      if (cur === tileA || cur === tileB) cv.set(mx + k, my, k ? '#4f8f45' : '#6fae5a');
    }
  }
  for (let i = 0; i < (level === 'urgent' ? 12 : level === 'todo' ? 4 : 0); i++) cv.set(5 + Math.floor(rand() * 54), 12, i % 2 ? '#d9822b' : '#a8741a');
  for (let i = 0; i < (level === 'urgent' ? 10 : level === 'todo' ? 3 : 0); i++) {
    const sx = 7 + Math.floor(rand() * 48);
    const len = 3 + Math.floor(rand() * 5);
    for (let j = 0; j < len; j++) if (cv.get(sx, 15 + j) === wallC) cv.set(sx, 15 + j, dark(wallC, 0.14));
  }
  if (level === 'urgent') for (let y = 34; y > 17; y--) cv.set(7 + ((y * 7) % 3), y, y % 2 ? '#3a8f4b' : '#5cbf6a');
}

function courtyard(cv: Canvas, level: Level | null) {
  // Arbres derrière le mur
  for (const [tx, ty, r] of [[8, 6, 6], [55, 5, 7]] as const)
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j * 1.2 <= r * r) cv.set(tx + i, ty + j, i + j < -2 ? '#6fcf7a' : i + j > 3 ? '#2f7a3f' : '#3f9a4f');
  // Mur en pierres
  for (let y = 12; y < FLOOR; y++)
    for (let x = 0; x < HD_W; x++) {
      const off = Math.floor((y - 12) / 3) % 2 ? 3 : 0;
      const joint = (y - 12) % 3 === 2 || (x + off) % 6 === 5;
      cv.set(x, y, joint ? '#9c9483' : Math.floor((x + off) / 6) % 3 === 0 ? '#d3cbb9' : '#c4bba8');
    }
  cv.hline(0, 11, HD_W, '#e9e2d1');
  cv.hline(0, 10, HD_W, INK);
  // Le portail : la rue derrière, puis les barreaux
  for (let y = 7; y < FLOOR; y++) cv.hline(23, y, 18, y < 14 ? mix('#9fd3f5', '#d9f2ff', (y - 7) / 7) : y < 20 ? '#7fc48a' : '#b9b4a8');
  for (let x = 23; x <= 40; x++) {
    const top = 7 + Math.round(Math.abs(x - 31.5) * 0.3);
    if (x % 2 === 1) cv.vline(x, top, FLOOR - top, '#3a3f5c');
    cv.set(x, top, '#3a3f5c');
  }
  cv.hline(23, 13, 18, '#3a3f5c');
  cv.hline(23, 21, 18, '#3a3f5c');
  cv.vline(31, 7, FLOOR - 7, '#2a2f48');
  cv.vline(32, 7, FLOOR - 7, '#2a2f48');
  cv.set(30, 16, '#ffd76a');
  // Piliers
  for (const px of [19, 41]) {
    cv.box(px, 6, 4, 18, '#ded6c4');
    cv.box(px - 1, 4, 6, 3, '#eee7d6');
  }
  // Boîte aux lettres
  cv.box(47, 14, 7, 5, '#ffd23f');
  cv.hline(48, 16, 5, INK);
  // Poubelles à roulettes
  for (const [bx, lid] of [[46, '#5cbf6a'], [55, '#ffd23f']] as const) {
    solid(cv, bx, 27, 7, 10, 0.9, '#5f6677');
    cv.box(bx, 27, 7, 10, '#5f6677');
    cv.box(bx - 1, 25, 9, 3, lid);
    cv.set(bx + 1, 37, INK);
    cv.set(bx + 5, 37, INK);
    cv.shadow(bx, 38, 7);
  }
  plant(cv, 4, 22, true);
  if (level === 'todo' || level === 'urgent') cv.sprite(['..k..', '.kkk.', 'kkkkk', 'kkkkk'], 39, 34, { k: '#3a3f5c' }); // sac en attente
  if (level === 'urgent') {
    cv.sprite(['.kk.', 'kkkk', 'kkkk'], 34, 35, { k: '#4a4f6c' });
    for (let x = 0; x < HD_W; x += 3) if (cv.get(x, 23) !== '#3a3f5c') cv.set(x, 23, '#6fae5a'); // mousse au pied du mur
  }
}

function pool(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'eau');
  hedge(cv, 15, level, seed);
  // Parasol et transat
  cv.vline(9, 9, 18, '#c9ced6');
  cv.sprite(['....rrrr....', '..rrwwrrww..', '.rwwrrwwrrw.', 'rrwwrrwwrrww'], 3, 5, { r: '#e05252', w: '#ffffff' });
  for (let i = 0; i < 12; i++) cv.rect(13 + i, 25 - Math.floor(i / 3), 1, 2, i % 3 ? '#ffd76a' : '#ffffff');
  cv.hline(12, 27, 14, '#7d4f30');
  // Le bassin : de plus en plus vert
  const water = level === 'urgent' ? '#7fae6a' : level === 'todo' ? '#5fc4c4' : '#4fc3f7';
  const deep = level === 'urgent' ? '#5f8f55' : level === 'todo' ? '#3f9fb0' : '#2f8fd0';
  for (let y = 28; y <= 40; y++) {
    const t = (y - 28) / 12;
    const xl = Math.round(16 - 8 * t);
    const xr = Math.round(48 + 8 * t);
    for (let x = xl; x <= xr; x++) {
      const edge = x <= xl + 1 || x >= xr - 1 || y === 28 || y >= 39;
      let c = edge ? '#f6efe0' : mix(water, deep, t * 0.6);
      if (!edge && y === 29) c = dark(c, 0.18);
      else if (!edge && (x + y * 3) % 11 === 0 && cv.get(x - 1, y)) c = light(c, 0.4);
      cv.set(x, y, c);
    }
    cv.set(xl, y, '#d9cdb6');
    cv.set(xr, y, '#d9cdb6');
  }
  cv.hline(8, 41, 49, '#c9bda6');
  // Échelle et bouée
  cv.vline(44, 24, 6, '#c9ced6');
  cv.vline(47, 24, 6, '#c9ced6');
  cv.hline(44, 24, 4, '#e6e8ef');
  cv.hline(45, 27, 2, '#8b93a1');
  cv.sprite(['.pwwp.', 'pw..wp', 'pw..wp', '.pwwp.'], 22, 32, { p: '#ff8fab', w: '#ffffff' });
  cv.sprite(['.rw.', 'ybrw', '.yb.'], 57, 31, { r: '#e05252', w: '#ffffff', y: '#ffd23f', b: '#6c8cd5' }); // ballon
  // Algues et dépôts
  for (let i = 0; i < (level === 'urgent' ? 16 : level === 'todo' ? 3 : 0); i++) {
    const ax = 14 + Math.floor(rand() * 36);
    const ay = 30 + Math.floor(rand() * 8);
    cv.set(ax, ay, '#3f6f3a');
    if (level === 'urgent') cv.set(ax + 1, ay, '#4f8f45');
  }
}

function shed(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'abri');
  hedge(cv, 15, level, seed);
  tree(cv, 55, 8, 7);
  // Le cabanon
  cv.rect(8, 11, 31, 24, '#c98f5a');
  for (let x = 11; x < 39; x += 4) cv.vline(x, 11, 24, '#a8713f');
  cv.frame(8, 11, 31, 24, INK);
  for (let y = 3; y <= 10; y++) {
    const inset = Math.floor((10 - y) * 1.6);
    for (let x = 6 + inset; x <= 40 - inset; x++) cv.set(x, y, (x + y) % 3 === 0 ? '#4d5364' : '#5f6677');
    cv.set(6 + inset, y, INK);
    cv.set(40 - inset, y, INK);
  }
  cv.hline(17, 2, 13, INK);
  cv.hline(6, 11, 35, INK);
  cv.rect(17, 17, 10, 18, '#a8713f');
  cv.frame(17, 17, 10, 18, INK);
  for (let i = 0; i < 8; i++) cv.set(18 + i, 19 + i * 2, '#c98f5a');
  cv.set(25, 26, '#ffd76a');
  cv.box(30, 16, 6, 6, '#bfe6ff');
  cv.vline(33, 17, 4, '#f4f4f8');
  cv.shadow(8, 35, 31);
  // Râteau et pelle contre le mur
  cv.vline(41, 16, 19, '#a8713f');
  cv.sprite(['m.m.m', 'mmmmm'], 39, 14, { m: '#8b93a1' });
  cv.vline(44, 18, 14, '#a8713f');
  cv.box(43, 31, 3, 4, '#8b93a1');
  // Brouette
  cv.sprite(['GGGGGGGGGG..', '.gggggggg.mm', '..gggggg.m..', '....KK...m..', '...KwwK.....', '....KK......'], 47, 30, { G: '#5cbf6a', g: '#3a8f4b', m: '#7d4f30', K: INK, w: '#c9ced6' });
  cv.shadow(48, 36, 10);
  // Pots empilés
  cv.sprite(['.TTT.', 'ttttt', '.TTT.', 'ttttt', '.ttt.'], 2, 31, { t: '#d9774a', T: '#b85c3a' });
  if (level === 'urgent') cv.sprite(WEB.slice(0, 6).map((r) => r.slice(0, 6)), 9, 12, { X: '#e6e4ee' });
  for (let i = 0; i < (level === 'urgent' ? 14 : level === 'todo' ? 4 : 0); i++) {
    const mx = 9 + Math.floor(rand() * 28);
    const my = 4 + Math.floor(rand() * 7);
    const cur = cv.get(mx, my);
    if (cur === '#4d5364' || cur === '#5f6677') cv.set(mx, my, '#6fae5a');
  }
}

function veggies(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'potager');
  fence(cv, 16);
  // La serre
  for (let y = 6; y <= 10; y++) {
    const inset = (10 - y) * 2;
    cv.hline(3 + inset, y, 22 - inset * 2, '#d6f1ff');
    cv.set(3 + inset, y, '#f4f4f8');
    cv.set(24 - inset, y, '#f4f4f8');
  }
  cv.rect(3, 11, 22, 13, '#bfe6ff');
  for (let x = 4; x < 24; x++) for (let y = 17; y < 23; y++) if ((x * 3 + y * 5) % 4 < 2) cv.set(x, y, y % 2 ? '#4fa65d' : '#5cbf6a');
  for (const tx of [7, 12, 20]) cv.set(tx, 17, '#e05252');
  for (const mx of [3, 8, 13, 18, 24]) cv.vline(mx, 11, 13, '#f4f4f8');
  cv.hline(3, 11, 22, '#f4f4f8');
  cv.hline(3, 23, 22, '#c9ced6');
  cv.vline(13, 6, 5, '#f4f4f8');
  // Quatre carrés de culture
  const beds: [number, number][] = [[28, 26], [45, 26], [28, 34], [45, 34]];
  beds.forEach(([bx, by], n) => {
    cv.box(bx, by, 15, 6, '#a8713f');
    cv.rect(bx + 1, by + 1, 13, 4, '#6b4a33');
    for (let i = 0; i < 4; i++) cv.set(bx + 2 + i * 3, by + 4, '#5a3a28');
    const tired = level === 'urgent';
    if (n === 0) for (let i = 0; i < 4; i++) cv.sprite(['.g.', 'gGg'], bx + 1 + i * 3, by + 1, { g: tired ? '#c9c06a' : '#9bd676', G: '#5cbf6a' }); // salades
    else if (n === 1) for (let i = 0; i < 5; i++) cv.sprite(['g', 'g', 'o'], bx + 2 + i * 2 + (i > 2 ? 1 : 0), by + 1, { g: '#3a8f4b', o: '#f2994a' }); // carottes
    else if (n === 2) for (let i = 0; i < 3; i++) cv.sprite(['.m.', 'gmr', 'rmg', '.m.'], bx + 2 + i * 4, by, { m: '#a8713f', g: '#3a8f4b', r: tired ? '#b8553a' : '#e05252' }); // tomates
    else cv.sprite(['..g...g....', '.ooo.ooo.g.', 'ooooooooooo'.slice(0, 8) + '...'], bx + 2, by + 1, { g: '#3a8f4b', o: '#f2994a' }); // potirons
    // Les mauvaises herbes s'invitent
    for (let i = 0; i < (level === 'urgent' ? 4 : level === 'todo' ? 1 : 0); i++) cv.sprite(['G.g', '.G.'], bx + 1 + Math.floor(rand() * 11), by + 2 + Math.floor(rand() * 2), { G: '#2f7a3f', g: '#9bd676' });
  });
  // Épouvantail et arrosoir
  cv.sprite(['..hhh..', '.hhhhh.', '..yyy..', '..yyy..', 'rrrrrrr', '..rrr..', '..rrr..', '...m...', '...m...', '...m...'], 9, 27, { h: '#7d4f30', y: '#ffd76a', r: '#e05252', m: '#a8713f' });
  cv.shadow(10, 37, 5);
  cv.sprite(['...mm..', 'm.mmmm.', 'mmmmmmk', '..mmmm.'], 18, 35, { m: '#7fb4d8', k: '#5f8fb8' });
}

function driveway(cv: Canvas, level: Level | null, seed: string) {
  hedge(cv, 14, level, seed, 0, 41);
  // Le coin de la maison et la porte du garage
  cv.rect(42, 5, 22, 19, '#f3e1c4');
  cv.vline(42, 5, 19, '#b9a98f');
  cv.rect(40, 2, 24, 3, '#d86f45');
  cv.hline(40, 4, 24, '#b8553a');
  cv.hline(40, 1, 24, INK);
  cv.box(46, 9, 16, 15, '#e6e8ef');
  for (let y = 12; y < 23; y += 3) cv.hline(47, y, 14, '#c9ced6');
  car(cv, 12, 25, '#e05252', level, seed);
  // Seau et éponge
  solid(cv, 51, 33, 6, 5, 0.9, '#6c8cd5', '#bfe6ff');
  cv.box(51, 33, 6, 5, '#6c8cd5');
  cv.hline(52, 32, 4, '#c9ced6');
  cv.rect(58, 36, 3, 2, '#ffd23f');
  cv.shadow(51, 38, 6);
}

/* ---------- Garage ---------- */

function pegboard(cv: Canvas, x: number, y: number) {
  cv.box(x, y, 17, 10, '#d9b98a');
  cv.sprite(['mmm', '.h.', '.h.', '.h.'], x + 2, y + 2, { m: '#8b93a1', h: '#a8713f' }); // marteau
  cv.sprite(['mmmmm', 'mmmm.', 'hh...'], x + 6, y + 2, { m: '#c9ced6', h: '#e05252' }); // scie
  cv.sprite(['m.m', '.m.', '.m.', '.m.'], x + 12, y + 2, { m: '#8b93a1' }); // clé
  cv.sprite(['y', 'm', 'm'], x + 8, y + 6, { y: '#ffd23f', m: '#8b93a1' }); // tournevis
}

function workbench(cv: Canvas, x: number, y: number, w: number) {
  solid(cv, x, y, w, 3, 0.86, '#b7794a');
  cv.box(x, y, w, 3, '#b7794a');
  cv.box(x + 1, y + 3, 3, 10, '#7d4f30');
  cv.box(x + w - 4, y + 3, 3, 10, '#7d4f30');
  cv.hline(x + 4, y + 8, w - 8, '#a8713f');
  cv.shadow(x, y + 13, w);
}

function garage(cv: Canvas, level: Level | null, seed: string) {
  cv.rect(22, 1, 20, 2, '#f4f4f8'); // néon
  cv.lights.push({ x: 32, y: 3, r: 30, color: '#eaf4ff', strength: 0.5 });
  pegboard(cv, 9, 4);
  workbench(cv, 9, 16, 18);
  cv.box(19, 13, 6, 3, '#e05252'); // caisse à outils
  cv.hline(21, 12, 2, INK);
  cv.sprite(['mm.', 'mmm', '.m.'], 11, 13, { m: '#5f6677' }); // étau
  // Étagère et pots de peinture
  solid(cv, 44, 4, 12, 20, 0.86, '#8b93a1');
  cv.box(44, 4, 12, 20, '#8b93a1');
  cv.hline(45, 10, 10, '#5f6677');
  cv.hline(45, 16, 10, '#5f6677');
  const cans: [number, number, number, number, C][] = [[45, 6, 4, 4, '#e05252'], [50, 7, 4, 3, '#6c8cd5'], [45, 12, 4, 4, '#ffd76a'], [50, 12, 5, 4, '#f4f4f8'], [46, 18, 8, 5, '#d9a066']];
  for (const [bx, by, bw, bh, c] of cans) cv.box(bx, by, bw, bh, c);
  car(cv, 15, 25, '#6c8cd5', level, seed);
  // Pneus empilés et bidon
  for (let i = 0; i < 3; i++) {
    cv.box(2, 30 + i * 3, 9, 3, '#3a3f5c');
    cv.hline(4, 31 + i * 3, 5, '#5f6677');
  }
  cv.shadow(2, 39, 9);
  solid(cv, 53, 31, 5, 6, 0.9, '#f2994a');
  cv.box(53, 31, 5, 6, '#f2994a');
  cv.set(55, 30, INK);
  cv.shadow(53, 37, 5);
}

/* ---------- Les scènes du dedans ---------- */

/** Une caisse ou un carton posé au sol. */
function crate(cv: Canvas, x: number, y: number, w: number, h: number, c: C) {
  solid(cv, x, y, w, h, 0.9, c);
  cv.box(x, y, w, h, c);
  cv.hline(x + 1, y + Math.floor(h / 2), w - 2, dark(c, 0.22));
  cv.shadow(x, y + h, w);
}

/** Lave-linge ou sèche-linge. */
function machine(cv: Canvas, x: number, y: number, door: C) {
  solid(cv, x + 1, y, 15, 20, 0.85, '#f4f4f8');
  cv.box(x, y, 16, 20, '#f4f4f8');
  cv.hline(x + 1, y + 3, 14, '#c9ced6');
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (i * i + j * j <= 26) cv.set(x + 8 + i, y + 11 + j, i * i + j * j >= 18 ? '#8b93a1' : door);
  cv.set(x + 12, y + 1, '#8fd16a');
  cv.shadow(x, y + 20, 16);
}

function stairs(cv: Canvas) {
  picture(cv, 10, 5, 7, 6, 'mer');
  picture(cv, 25, 4, 7, 6, 'chat');
  picture(cv, 36, 2, 6, 5, 'montagne');
  pendant(cv, 14, 3);
  plant(cv, 9, 17, true);
  // Les marches montent vers la droite, sur un limon blanc
  const panel = '#efe6d6';
  for (let i = 0; i < 9; i++) {
    const x = 20 + i * 4;
    const top = 31 - i * 3;
    cv.rect(x, top + 1, 4, 34 - top, panel);
    cv.hline(x, top, 5, '#d9a066');
    cv.hline(x, top + 1, 4, '#b98d5c');
    cv.vline(x, top + 2, 2, '#d3c7b0');
    cv.vline(x + 2, top - 8, 8, '#fbf7ee'); // barreau
  }
  cv.hline(20, 35, 36, '#b9a98f');
  cv.frame(41, 23, 9, 12, '#c9bda6'); // placard sous l'escalier
  cv.set(48, 29, '#ffd76a');
  for (const dy of [0, 1]) seg(cv, [19, 22 + dy], [56, -6 + dy], '#7d4f30'); // rampe
  cv.box(17, 20, 3, 15, '#7d4f30');
  cv.box(16, 18, 5, 3, '#a8713f');
  cv.shadow(17, 35, 39);
  rug(cv, 12, 39, 30, 5, '#c94545');
}

function cellar(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'cave');
  // Briques du mur du fond
  for (let y = 2; y <= WALL_END; y++)
    for (let x = 8; x <= 55; x++) {
      const off = Math.floor(y / 3) % 2 ? 3 : 0;
      if (y % 3 === 2 || (x + off) % 6 === 5) cv.set(x, y, '#7c7267');
      else if (Math.floor((x + off) / 6 + y / 3) % 4 === 0) cv.set(x, y, '#a3978a');
    }
  // Traces d'humidité
  for (let i = 0; i < (level === 'urgent' ? 6 : level === 'todo' ? 2 : 0); i++) {
    const dx = 10 + Math.floor(rand() * 40);
    const dy = 3 + Math.floor(rand() * 14);
    cv.map((c) => mix(dark(c, 0.16), '#4f6f5a', 0.12), dx, dy, 6, 3);
    cv.map((c) => dark(c, 0.1), dx + 1, dy + 3, 4, 1);
  }
  // Soupirail
  cv.box(34, 3, 10, 5, '#cdeeff');
  for (let x = 36; x < 43; x += 2) cv.vline(x, 4, 3, '#5f6677');
  cv.lights.push({ x: 39, y: 6, r: 16, color: '#dff4ff', strength: 0.4 });
  // Casier à bouteilles
  solid(cv, 9, 6, 18, 17, 0.88, '#7d4f30');
  cv.box(9, 6, 18, 17, '#7d4f30');
  for (let y = 8; y < 22; y += 3) for (let x = 11; x < 26; x += 3) {
    cv.rect(x, y, 2, 2, (x + y) % 5 === 0 ? '#5a3820' : '#2f5a3a');
    if ((x + y) % 5 !== 0) cv.set(x, y, '#6fae7a');
  }
  cv.shadow(9, 23, 18);
  // Chauffe-eau
  cv.vline(48, 1, 4, '#c98f6a');
  cv.vline(52, 1, 4, '#c98f6a');
  solid(cv, 46, 5, 9, 20, 0.9, '#e6e8ef');
  cv.box(46, 5, 9, 20, '#f4f4f8');
  cv.vline(53, 7, 16, '#d6d8e0');
  cv.rect(48, 18, 3, 3, '#3a3f5c');
  cv.set(49, 19, '#e05252');
  cv.shadow(46, 25, 9);
  // Ampoule nue
  cv.vline(31, 0, 6, INK);
  cv.rect(30, 6, 3, 3, '#ffd76a');
  cv.lights.push({ x: 31, y: 8, r: 24, color: '#ffe39a', strength: 0.6 });
  // Cartons, tonneau
  crate(cv, 3, 30, 11, 8, '#d9a066');
  crate(cv, 5, 24, 8, 6, '#c98f5a');
  solid(cv, 44, 28, 10, 10, 0.9, '#a8713f', '#7d4f30');
  cv.box(44, 28, 10, 10, '#a8713f');
  cv.hline(45, 30, 8, '#5f6677');
  cv.hline(45, 35, 8, '#5f6677');
  cv.shadow(44, 38, 10);
  if (level === 'todo' || level === 'urgent') cv.sprite(WEB.slice(0, 5).map((r) => r.slice(0, 5)), 28, 2, { X: '#d6d3e0' });
}

function attic(cv: Canvas) {
  const wood = WALLS.grenier;
  for (let x = 13; x <= 55; x += 6) cv.vline(x, 2, 20, dark(wood, 0.12));
  // Œil-de-bœuf
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
    const d = i * i + j * j;
    if (d <= 27) cv.set(32 + i, 9 + j, d >= 19 ? '#7d4f30' : i === 0 || j === 0 ? '#f1e3cf' : mix('#7cc4f5', '#d8f2ff', (j + 5) / 10));
  }
  cv.lights.push({ x: 32, y: 9, r: 28, color: '#fff1c2', strength: 0.5 });
  sunbeam(cv, 28, 8, 0.14);
  // La pente du toit, de chaque côté
  for (let y = 0; y <= 15; y++) {
    const w = Math.round((16 - y) * 1.5);
    for (let i = 0; i < w; i++) {
      const c = i === w - 1 ? '#5a3820' : (i + y) % 5 === 0 ? '#6b4a33' : '#7d5a3a';
      cv.set(i, y, c);
      cv.set(HD_W - 1 - i, y, c);
    }
  }
  cv.hline(0, 0, HD_W, '#5a3820');
  // Malle
  solid(cv, 10, 27, 17, 9, 0.88, '#7d4f30');
  cv.box(10, 27, 17, 9, '#8a5a36');
  cv.hline(11, 30, 15, '#5a3820');
  cv.rect(17, 29, 3, 3, '#ffd76a');
  for (const cx of [10, 25]) cv.rect(cx, 27, 2, 2, '#e8b84a');
  cv.shadow(10, 36, 17);
  // Cartons et valises
  crate(cv, 42, 27, 12, 9, '#d9a066');
  crate(cv, 44, 20, 9, 7, '#c9a777');
  cv.rect(46, 22, 4, 2, '#f4f0ff');
  cv.box(2, 34, 8, 4, '#6c8cd5');
  cv.box(3, 31, 6, 3, '#c94545');
  cv.shadow(2, 38, 8);
  // Mannequin de couture
  cv.sprite(['.ppp.', 'ppppp', 'ppppp', '.ppp.', '.ppp.', 'ppppp', '..m..', '..m..', '..m..', '.mmm.'], 31, 26, { p: '#e9c9b0', m: '#5f6677' });
  cv.shadow(31, 36, 5);
}

function dining(cv: Canvas, level: Level | null) {
  windowAt(cv, 11, 4, 12, 11, FABRIC.jaune);
  sunbeam(cv, 11, 12, 0.1);
  picture(cv, 28, 6, 9, 6, 'montagne');
  // Buffet et bouquet
  solid(cv, 40, 13, 16, 11, 0.86, '#a8713f');
  cv.box(40, 13, 16, 11, '#a8713f');
  cv.frame(41, 15, 7, 8, '#7d4f30');
  cv.frame(48, 15, 7, 8, '#7d4f30');
  cv.set(46, 19, '#ffd76a');
  cv.set(49, 19, '#ffd76a');
  cv.shadow(40, 24, 16);
  cv.sprite(['.r.y.', 'rgryg', '.ggg.', '..b..', '.bbb.', '.bbb.'], 45, 7, { r: '#e05252', y: '#ffd23f', g: '#3a8f4b', b: '#7fd4ff' });
  pendant(cv, 31, 4);
  rug(cv, 9, 37, 46, 8, '#b56a6a');
  // Chaises derrière la table
  for (const cx of [19, 28, 37]) {
    cv.box(cx, 22, 6, 9, '#a8713f');
    cv.hline(cx + 1, 25, 4, '#7d4f30');
  }
  // Grande table et chemin de table
  solid(cv, 15, 30, 32, 4, 0.86, '#b7794a');
  cv.box(15, 30, 32, 4, '#b7794a');
  cv.rect(26, 30, 10, 4, '#f4f0ff');
  cv.vline(17, 34, 7, '#7d4f30');
  cv.vline(44, 34, 7, '#7d4f30');
  cv.shadow(15, 41, 32);
  cv.sprite(['.r.', 'rrr', 'ggg'], 29, 27, { r: '#ff6b6b', g: '#5cbf6a' }); // corbeille de fruits
  // La vaisselle qui reste
  const plate = (x: number) => {
    cv.hline(x, 29, 4, '#f4f0ff');
    cv.set(x + 1, 28, '#d9a066');
  };
  if (level === 'todo' || level === 'urgent') {
    plate(18);
    plate(38);
    cv.vline(23, 27, 3, '#bfe6ff');
  }
  if (level === 'urgent') {
    plate(22);
    plate(40);
    cv.vline(36, 27, 3, '#bfe6ff');
    cv.vline(43, 27, 3, '#bfe6ff');
    cv.rect(27, 32, 3, 1, '#c27ba0'); // tache sur le chemin de table
    cv.set(33, 31, '#d9a066');
  }
}

function laundry(cv: Canvas, level: Level | null) {
  // Étagère : lessive, adoucissant, serviettes
  cv.hline(9, 8, 33, '#f4f4f8');
  cv.hline(9, 9, 33, '#8b93a1');
  cv.box(11, 3, 4, 5, '#6c8cd5');
  cv.box(17, 4, 3, 4, '#ff8fab');
  cv.box(22, 2, 5, 6, '#ffd76a');
  cv.rect(23, 4, 3, 2, '#e05252');
  cv.rect(31, 6, 8, 2, '#7fd4ff');
  cv.rect(31, 4, 8, 2, '#ffffff');
  cv.hline(31, 5, 8, '#d6d8e0');
  cv.hline(31, 7, 8, '#4fa8d8');
  machine(cv, 9, 12, '#7fc8ff');
  machine(cv, 26, 12, '#3a3f5c');
  cv.rect(40, 1, 4, 1, '#ffd76a');
  cv.lights.push({ x: 42, y: 3, r: 26, color: '#fff1c2', strength: 0.5 });
  // Étendoir
  seg(cv, [45, 21], [56, 37], '#c9ced6');
  seg(cv, [57, 21], [46, 37], '#c9ced6');
  cv.hline(43, 20, 17, '#8b93a1');
  cv.box(44, 21, 4, 7, FABRIC.bleu);
  cv.box(49, 21, 4, 5, FABRIC.rose);
  cv.box(54, 21, 4, 8, '#f4f0ff');
  cv.shadow(45, 38, 12);
  // Le panier : le tas de linge grandit
  solid(cv, 3, 31, 10, 8, 0.88, '#d9a066', '#7a5a3a');
  cv.box(3, 31, 10, 8, '#d9a066');
  for (let x = 5; x < 12; x += 2) cv.vline(x, 33, 5, '#b98d5c');
  cv.shadow(3, 39, 10);
  const pile = level === 'urgent' ? 7 : level === 'todo' ? 4 : 2;
  const cloth = [FABRIC.bleu, FABRIC.rose, '#f4f0ff', FABRIC.jaune, FABRIC.vert, FABRIC.violet, FABRIC.corail];
  for (let r = 0; r < pile; r++) {
    const w = Math.max(3, 9 - Math.floor(r * 0.9));
    cv.hline(3 + Math.floor((10 - w) / 2) + (r % 2), 30 - r, w, cloth[r % cloth.length]);
  }
}

function dressingRoom(cv: Canvas, level: Level | null) {
  // La penderie ouverte
  cv.rect(9, 2, 34, 22, '#efe3d0');
  cv.frame(9, 2, 34, 22, INK);
  cv.box(11, 3, 7, 4, '#c27ba0');
  cv.box(20, 4, 6, 3, '#7fc8ff');
  cv.sprite(['.kkk.', 'kkkkk'], 30, 5, { k: '#3a3f5c' });
  cv.box(37, 3, 4, 4, '#d9a066');
  cv.hline(10, 7, 32, '#c9b79c');
  cv.hline(10, 9, 32, '#8b93a1');
  const clothes = [FABRIC.bleu, '#f4f0ff', FABRIC.rose, '#3a3f5c', FABRIC.jaune, FABRIC.vert, FABRIC.violet, '#e05252', '#f4f0ff', FABRIC.corail];
  clothes.forEach((c, i) => {
    const x = 11 + i * 3;
    const len = [8, 6, 9, 7, 5, 8, 6, 9, 5, 7][i];
    cv.set(x + 1, 9, INK);
    cv.rect(x, 10, 3, len, c);
    cv.vline(x + 2, 10, len, dark(c, 0.15));
  });
  cv.hline(10, 20, 32, '#c9b79c');
  [['#e05252', 11], ['#3a3f5c', 16], ['#f4f0ff', 21], ['#a8713f', 26], ['#6c8cd5', 31], ['#ffd76a', 36]].forEach(([c, x]) => cv.sprite(['ss.', 'sss'], x as number, 21, { s: c as C }));
  // Miroir en pied
  cv.box(46, 4, 8, 20, '#bfe6ff');
  cv.frame(46, 4, 8, 20, '#c98a1b');
  cv.set(48, 7, '#ffffff');
  cv.set(49, 8, '#ffffff');
  cv.set(50, 16, '#ffffff');
  cv.rect(30, 1, 4, 1, '#ffd76a');
  cv.lights.push({ x: 32, y: 3, r: 26, color: '#fff1c2', strength: 0.45 });
  rug(cv, 13, 37, 36, 7, '#c9a0c9');
  // Pouf
  solid(cv, 24, 31, 12, 6, 0.88, FABRIC.rose);
  cv.box(24, 31, 12, 6, FABRIC.rose);
  cv.hline(25, 34, 10, dark(FABRIC.rose, 0.2));
  cv.shadow(24, 37, 12);
  if (level === 'urgent') cv.sprite(['.bbbb.', 'bbbbbb', 'yy..bb'], 27, 28, { b: FABRIC.bleu, y: FABRIC.jaune }); // tas sur le pouf
}

function pantry(cv: Canvas) {
  // Étagères garnies
  for (const sy of [7, 13, 19]) {
    cv.hline(9, sy, 35, '#b7794a');
    cv.hline(9, sy + 1, 35, '#7d4f30');
  }
  for (const ux of [9, 26, 43]) cv.vline(ux, 2, 22, '#a8713f');
  const jar = (x: number, y: number, c: C) => {
    cv.rect(x, y + 1, 3, 3, c);
    cv.hline(x, y, 3, '#c9ced6');
    cv.set(x, y + 1, light(c, 0.4));
  };
  ['#e05252', '#ffd23f', '#5cbf6a', '#c27ba0'].forEach((c, i) => jar(11 + i * 4, 3, c));
  for (const bx of [29, 32, 35, 38]) {
    cv.vline(bx, 2, 5, '#2f5a3a');
    cv.set(bx, 2, '#c9ced6');
  }
  ['#e05252', '#6c8cd5', '#8fd16a', '#f2994a'].forEach((c, i) => {
    cv.rect(11 + i * 4, 10, 3, 3, '#c9ced6');
    cv.hline(11 + i * 4, 11, 3, c);
  });
  cv.box(28, 8, 4, 5, '#f2994a');
  cv.box(33, 9, 4, 4, '#6c8cd5');
  cv.box(38, 8, 4, 5, '#ffd76a');
  cv.box(11, 15, 6, 4, '#d9a066');
  jar(19, 15, '#f1e3cf');
  jar(23, 15, '#a8713f');
  cv.box(28, 14, 6, 5, '#f4f0ff');
  cv.sprite(['.ooo.', 'ooooo'], 36, 17, { o: '#f2994a' });
  // Ail et saucisson suspendus
  cv.vline(22, 20, 2, '#d9c7a8');
  cv.sprite(['ww', 'ww'], 21, 21, { w: '#f4f0ff' });
  // Congélateur
  solid(cv, 46, 8, 10, 26, 0.9, '#e6e8ef');
  cv.box(46, 8, 10, 26, '#f4f4f8');
  cv.hline(47, 18, 8, INK);
  cv.vline(48, 11, 5, '#8b93a1');
  cv.vline(48, 21, 7, '#8b93a1');
  cv.shadow(46, 34, 10);
  // Cagette de pommes, sac de pommes de terre, pack d'eau
  crate(cv, 10, 30, 12, 6, '#d9a066');
  for (let i = 0; i < 5; i++) cv.rect(11 + i * 2, 29, 2, 1, i % 2 ? '#e05252' : '#8fd16a');
  cv.sprite(['..k..', '.sss.', 'sssss', 'sssss', 'sssss'], 25, 30, { s: '#c9a777', k: '#7d4f30' });
  cv.shadow(25, 35, 5);
  cv.box(33, 31, 9, 5, '#bfe6ff');
  for (let x = 35; x < 42; x += 2) cv.vline(x, 32, 3, '#7fc8ff');
  cv.shadow(33, 36, 9);
  cv.rect(30, 1, 4, 1, '#ffd76a');
  cv.lights.push({ x: 32, y: 3, r: 26, color: '#fff1c2', strength: 0.45 });
}

function kidsRoom(cv: Canvas) {
  // Étoiles au mur
  for (let y = 3; y < 21; y++) for (let x = 9; x < 56; x++) if ((x * 7 + y * 13) % 41 === 0) cv.set(x, y, '#fff7c2');
  windowAt(cv, 11, 4, 12, 10, FABRIC.jaune);
  sunbeam(cv, 11, 12, 0.1);
  // Fanions
  for (let x = 28; x <= 56; x++) {
    const yy = 2 + Math.round(Math.sin(((x - 28) / 28) * Math.PI) * 2);
    cv.set(x, yy, '#3b3548');
    if ((x - 28) % 4 === 1) cv.sprite(['ccc', '.c.'], x - 1, yy + 1, { c: ['#e05252', '#ffd23f', '#5cbf6a', '#6c8cd5'][((x - 28) / 4) % 4 | 0] });
  }
  shelf(cv, 26, 13, 11, 'bp');
  // Petit lit
  cv.box(40, 13, 16, 9, '#f4f0ff');
  cv.box(39, 20, 18, 11, '#ffffff');
  cv.box(41, 21, 7, 4, '#ffffff');
  for (let j = 0; j < 5; j++) for (let i = 0; i < 16; i++) cv.set(40 + i, 25 + j, (i * 3 + j * 5) % 7 === 0 ? '#ffd76a' : '#7fd4ff');
  cv.hline(40, 25, 16, '#4fa8d8');
  cv.frame(39, 24, 18, 7, INK);
  cv.rect(40, 31, 2, 2, '#c9ced6');
  cv.rect(54, 31, 2, 2, '#c9ced6');
  cv.shadow(39, 31, 18);
  cv.sprite(['b.b', 'bbb', 'bBb', 'bbb'], 50, 17, { b: '#a8713f', B: '#e8d3a8' }); // ours
  // Coffre à jouets
  solid(cv, 22, 26, 13, 8, 0.88, FABRIC.rose);
  cv.box(22, 26, 13, 8, FABRIC.rose);
  cv.hline(23, 29, 11, dark(FABRIC.rose, 0.25));
  cv.set(28, 30, '#ffd76a');
  cv.shadow(22, 34, 13);
  cv.sprite(['.rr.', 'rwwr', '.rr.'], 25, 23, { r: '#e05252', w: '#ffffff' }); // ballon qui dépasse
  rug(cv, 8, 37, 30, 7, '#8fd16a');
  // Cubes bien rangés
  cv.box(11, 32, 3, 3, '#e05252');
  cv.box(14, 32, 3, 3, '#6c8cd5');
  cv.box(12, 29, 3, 3, '#ffd76a');
  cv.sprite(['.yy', 'y..', 'y..', '.yy'], 31, 5, { y: '#ffe39a' }); // veilleuse
  cv.lights.push({ x: 32, y: 7, r: 12, color: '#ffe39a', strength: 0.4 });
}

function guestRoom(cv: Canvas) {
  windowAt(cv, 42, 4, 12, 11, FABRIC.vert);
  sunbeam(cv, 42, 12, 0.12);
  picture(cv, 26, 5, 9, 6, 'mer');
  rug(cv, 30, 39, 24, 6, '#d9b98a');
  plant(cv, 1, 24);
  bed(cv, 9, 12);
  // Une couette verte plutôt que rose, et des serviettes pliées pour les invités
  const swap: Record<string, C> = { '#ff8fab': '#8fd1a0', '#ffb3c7': '#c4ead0', '#d9607e': '#5fae78' };
  cv.map((c) => swap[c] ?? c, 8, 24, 30, 14);
  cv.rect(17, 28, 9, 2, '#ffffff');
  cv.hline(17, 29, 9, '#d6d8e0');
  cv.rect(18, 26, 7, 2, '#7fd4ff');
  cv.hline(18, 27, 7, '#4fa8d8');
  nightstand(cv, 38, 24);
  // Valise
  solid(cv, 49, 30, 9, 8, 0.9, '#f2994a');
  cv.box(49, 30, 9, 8, '#f2994a');
  cv.vline(52, 31, 6, '#c96f23');
  cv.vline(55, 31, 6, '#c96f23');
  cv.hline(52, 28, 3, INK);
  cv.set(52, 29, INK);
  cv.set(54, 29, INK);
  cv.shadow(49, 38, 9);
}

function sunroom(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'vitres');
  // Traces sur les vitres
  for (let i = 0; i < (level === 'urgent' ? 12 : level === 'todo' ? 4 : 0); i++) {
    const sx = 2 + Math.floor(rand() * 56);
    const sy = 2 + Math.floor(rand() * 12);
    for (let k = 0; k < 4; k++) if (cv.get(sx + k, sy + k) !== '#f4f4f8') cv.set(sx + k, sy + k, '#eef3f6');
  }
  plantHanging(cv, 28, 0);
  cv.sprite(['.g.', 'ggg', 'ttt'], 15, 15, { g: '#5cbf6a', t: '#d9774a' });
  cv.sprite(['g.g', 'ggg', 'ttt'], 45, 15, { g: '#3a8f4b', t: '#6c8cd5' });
  plant(cv, 1, 20, true);
  plant(cv, 56, 21, true);
  rug(cv, 14, 37, 36, 7, '#7fb4a0');
  // Deux fauteuils en rotin
  for (const ax of [9, 41]) {
    const rattan = '#d9b98a';
    cv.box(ax + 1, 18, 12, 9, rattan);
    for (let j = 20; j < 26; j += 2) for (let i = ax + 3; i < ax + 12; i += 2) cv.set(i, j, '#b98d5c');
    solid(cv, ax, 24, 14, 9, 0.9, rattan);
    cv.box(ax, 24, 3, 9, rattan);
    cv.box(ax + 11, 24, 3, 9, rattan);
    cv.box(ax + 2, 26, 10, 4, '#f4f0ff');
    cv.rect(ax + 3, 30, 8, 3, '#b98d5c');
    cv.shadow(ax, 33, 14);
  }
  // Guéridon, théière et tasse
  solid(cv, 27, 29, 10, 2, 0.88, '#f4f4f8');
  cv.hline(27, 29, 10, '#f4f4f8');
  cv.hline(27, 30, 10, '#8b93a1');
  cv.vline(31, 31, 6, '#c9ced6');
  cv.vline(32, 31, 6, '#8b93a1');
  cv.hline(29, 37, 6, '#8b93a1');
  cv.sprite(['.bb.', 'bbbb', 'bbbb'], 28, 26, { b: '#6c8cd5' });
  cv.sprite(['mm', 'mm'], 34, 27, { m: '#ffffff' });
}

function workshop(cv: Canvas, level: Level | null, seed: string) {
  const rand = seeded(seed + 'atelier');
  pendant(cv, 32, 3);
  pegboard(cv, 9, 4);
  workbench(cv, 9, 17, 20);
  cv.rect(14, 15, 11, 2, '#e8d3a8'); // planche en cours
  cv.sprite(['mm.', 'mmm', '.m.'], 10, 14, { m: '#5f6677' });
  // Chevalet et toile
  seg(cv, [38, 35], [41, 7], '#7d4f30');
  seg(cv, [47, 35], [43, 7], '#7d4f30');
  cv.box(36, 9, 13, 13, '#fbf7ee');
  for (let j = 0; j < 11; j++) for (let i = 0; i < 11; i++) {
    const c = j > 7 ? '#5cbf6a' : j > 5 && Math.abs(i - 4) < j - 3 ? '#9d89c2' : (i - 8) * (i - 8) + (j - 2) * (j - 2) <= 3 ? '#ffd23f' : '#bfe6ff';
    cv.set(37 + i, 10 + j, c);
  }
  cv.hline(35, 22, 15, '#7d4f30');
  cv.shadow(37, 36, 11);
  // Guitare contre le mur
  cv.sprite(['..k..', '..n..', '..n..', '..n..', '..n..', '.bbb.', 'bbbbb', 'bbkbb', 'bbbbb', '.bbb.'], 51, 22, { n: '#7d4f30', b: '#e8a04a', k: INK });
  cv.shadow(51, 32, 5);
  // Tabouret et pots de peinture
  cv.hline(29, 30, 7, '#c98f5a');
  cv.hline(29, 31, 7, '#7d4f30');
  cv.vline(30, 32, 5, '#7d4f30');
  cv.vline(34, 32, 5, '#7d4f30');
  cv.shadow(29, 37, 7);
  cv.box(2, 33, 5, 5, '#6c8cd5');
  cv.box(8, 34, 4, 4, '#e05252');
  cv.shadow(2, 38, 10);
  // Éclaboussures de peinture quand tout attend
  for (let i = 0; i < (level === 'urgent' ? 8 : 0); i++) cv.rect(6 + Math.floor(rand() * 50), 36 + Math.floor(rand() * 9), 2, 1, ['#e05252', '#6c8cd5', '#ffd23f', '#5cbf6a'][i % 4]);
}

function gym(cv: Canvas) {
  // Grand miroir
  cv.box(10, 4, 28, 14, '#bfe6ff');
  cv.frame(10, 4, 28, 14, '#c9ced6');
  for (let k = 0; k < 6; k++) {
    cv.set(14 + k, 12 - k, '#ffffff');
    cv.set(26 + k, 14 - k, '#e6f6ff');
  }
  // Affiche
  cv.box(44, 5, 9, 11, '#ffd76a');
  cv.sprite(['.kk..', 'kkkk.', '.kkkk', '..kk.'], 46, 8, { k: '#e05252' });
  cv.rect(28, 1, 8, 1, '#f4f4f8');
  cv.lights.push({ x: 32, y: 3, r: 30, color: '#eaf4ff', strength: 0.45 });
  // Haltères sur leur support
  solid(cv, 10, 23, 20, 2, 0.9, '#5f6677');
  cv.box(10, 23, 20, 2, '#5f6677');
  cv.vline(11, 25, 9, '#3a3f5c');
  cv.vline(28, 25, 9, '#3a3f5c');
  cv.shadow(10, 34, 20);
  ['#e05252', '#6c8cd5', '#5cbf6a', '#ffd76a'].forEach((c, i) => cv.sprite(['c.c', 'cmc', 'c.c'], 11 + i * 5, 20, { c, m: '#c9ced6' }));
  // Tapis de course
  solid(cv, 40, 32, 17, 3, 0.9, '#3a3f5c');
  cv.box(40, 32, 17, 3, '#3a3f5c');
  cv.hline(41, 32, 15, '#8b93a1');
  cv.vline(54, 16, 16, '#8b93a1');
  cv.vline(55, 16, 16, '#5f6677');
  cv.box(49, 14, 8, 4, '#3a3f5c');
  cv.set(51, 15, '#8fd16a');
  cv.set(53, 15, '#e05252');
  cv.hline(45, 22, 10, '#c9ced6');
  cv.shadow(40, 35, 17);
  // Ballon de gym
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
    const d = i * i + j * j;
    if (d <= 27) cv.set(34 + i, 31 + j, d >= 20 ? '#9c5f80' : i + j < -3 ? '#e0a8c8' : '#c27ba0');
  }
  cv.shadow(30, 37, 9);
  rug(cv, 8, 39, 22, 4, '#a78bdb'); // tapis de yoga
  cv.sprite(['.kk.', 'k..k', 'kkkk', 'kkkk'], 3, 33, { k: '#3a3f5c' }); // kettlebell
}

function commons(cv: Canvas, level: Level | null) {
  cv.rect(27, 1, 8, 1, '#ffd76a');
  cv.lights.push({ x: 31, y: 3, r: 30, color: '#fff1c2', strength: 0.45 });
  // Boîtes aux lettres
  cv.rect(10, 5, 26, 12, '#8b93a1');
  cv.frame(10, 5, 26, 12, INK);
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    cv.rect(11 + c * 6, 6 + r * 5, 5, 4, '#dfe3ea');
    cv.hline(11 + c * 6, 9 + r * 5, 5, '#b9c1cf');
    cv.hline(12 + c * 6, 7 + r * 5, 3, '#3a3f5c');
    cv.set(15 + c * 6, 8 + r * 5, '#e8b84a');
    const full = level === 'urgent' ? (c + r) % 2 === 0 : level === 'todo' && c === 1 && r === 0;
    if (full) cv.rect(12 + c * 6, 7 + r * 5, 3, 2, c % 2 ? '#ffd23f' : '#ff8fab'); // prospectus qui dépasse
  }
  // Interphone, porte vitrée
  cv.box(38, 9, 3, 6, '#3a3f5c');
  cv.set(39, 11, '#8fd16a');
  cv.box(43, 3, 13, 21, '#5f6677');
  for (let j = 0; j < 12; j++) cv.hline(45, 5 + j, 9, mix('#9fd3f5', '#d9f2ff', j / 12));
  cv.vline(49, 5, 12, '#5f6677');
  cv.rect(44, 19, 2, 1, '#ffd76a');
  rug(cv, 40, 38, 16, 4, '#8b6f4a');
  // Vélo
  for (const wx of [13, 26]) for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) {
    const d = i * i + j * j;
    if (d <= 17 && d >= 9) cv.set(wx + i, 33 + j, '#3a3f5c');
  }
  seg(cv, [13, 33], [18, 27], '#e05252');
  seg(cv, [18, 27], [24, 27], '#e05252');
  seg(cv, [24, 27], [26, 33], '#e05252');
  seg(cv, [18, 27], [20, 33], '#e05252');
  seg(cv, [20, 33], [24, 27], '#e05252');
  seg(cv, [13, 33], [20, 33], '#e05252');
  cv.hline(16, 26, 4, INK);
  cv.hline(23, 25, 4, INK);
  cv.set(24, 26, INK);
  cv.shadow(9, 38, 22);
  // Poubelle
  solid(cv, 33, 28, 7, 9, 0.9, '#5f6677');
  cv.box(33, 28, 7, 9, '#5f6677');
  cv.box(32, 26, 9, 3, '#5cbf6a');
  cv.shadow(33, 37, 7);
}

function petCorner(cv: Canvas, level: Level | null) {
  // Empreintes au mur
  for (const [px, py] of [[20, 4], [42, 5], [22, 14], [52, 12], [38, 15]] as const) cv.sprite(['p.p', '.P.', 'PPP'], px, py, { p: light(WALLS.animaux, 0.4), P: light(WALLS.animaux, 0.4) });
  // Cage à oiseau suspendue
  cv.vline(13, 0, 3, INK);
  cv.hline(9, 3, 9, '#8b93a1');
  for (let x = 9; x < 18; x += 2) cv.vline(x, 4, 9, '#c9ced6');
  cv.hline(9, 13, 9, '#8b93a1');
  cv.hline(10, 10, 7, '#a8713f');
  cv.sprite(['yy.', 'yyo', 'yy.'], 12, 7, { y: '#ffd23f', o: '#f2994a' });
  // Aquarium sur son meuble : l'eau verdit quand il attend
  const water = level === 'urgent' ? '#8fb87a' : level === 'todo' ? '#8fd0c4' : '#7fd4ff';
  solid(cv, 24, 18, 18, 14, 0.86, '#a8713f');
  cv.box(24, 18, 18, 14, '#a8713f');
  cv.frame(25, 20, 8, 11, '#7d4f30');
  cv.frame(33, 20, 8, 11, '#7d4f30');
  cv.shadow(24, 32, 18);
  cv.rect(25, 8, 16, 10, water);
  cv.hline(26, 16, 14, '#e8d3a8');
  for (const [gx, gh] of [[27, 5], [29, 3], [37, 6], [39, 4]] as const) cv.vline(gx, 16 - gh, gh, gx % 4 ? '#3a8f4b' : '#5cbf6a');
  cv.sprite(['.oo', 'ooo'], 31, 11, { o: '#f2994a' });
  cv.sprite(['bb.', 'bbb'], 34, 13, { b: '#e05252' });
  cv.set(36, 10, '#ffffff');
  cv.set(36, 12, '#ffffff');
  cv.frame(25, 8, 16, 10, INK);
  cv.hline(25, 7, 16, '#3a3f5c');
  cv.lights.push({ x: 33, y: 10, r: 14, color: '#bfe9ff', strength: 0.4 });
  // Bac à litière
  solid(cv, 6, 30, 15, 6, 0.86, '#6c8cd5', '#e8d3a8');
  cv.box(6, 30, 15, 6, '#6c8cd5');
  cv.hline(7, 30, 13, '#e8d3a8');
  if (level === 'todo' || level === 'urgent') for (let i = 0; i < (level === 'urgent' ? 5 : 2); i++) cv.set(8 + i * 2 + (i % 2), 30, '#7a5a3a');
  cv.shadow(6, 36, 15);
  catTree(cv, 45, 15);
  // Gamelles sur leur tapis
  cv.rect(26, 36, 18, 4, '#9d89c2');
  cv.hline(26, 36, 18, '#b9a8d8');
  petBowls(cv, 28, 36);
}

/** Les pièces de la deuxième partie : chacune dessine toute sa scène, saleté propre comprise. */
function moreScene(cv: Canvas, kind: RoomKind, level: Level | null, seed: string) {
  switch (kind) {
    case 'jardin': return garden(cv, level, seed);
    case 'exterieur': return facade(cv, level, seed);
    case 'cour': return courtyard(cv, level);
    case 'piscine': return pool(cv, level, seed);
    case 'abri': return shed(cv, level, seed);
    case 'potager': return veggies(cv, level, seed);
    case 'voiture': return driveway(cv, level, seed);
    case 'garage': return garage(cv, level, seed);
    case 'escalier': return stairs(cv);
    case 'cave': return cellar(cv, level, seed);
    case 'grenier': return attic(cv);
    case 'sallemanger': return dining(cv, level);
    case 'buanderie': return laundry(cv, level);
    case 'dressing': return dressingRoom(cv, level);
    case 'cellier': return pantry(cv);
    case 'enfant': return kidsRoom(cv);
    case 'amis': return guestRoom(cv);
    case 'veranda': return sunroom(cv, level, seed);
    case 'atelier': return workshop(cv, level, seed);
    case 'sport': return gym(cv);
    case 'communes': return commons(cv, level);
    case 'animaux': return petCorner(cv, level);
    default:
  }
}

/* ---------- Les saisons : une guirlande dedans, le temps qu'il fait dehors ---------- */

const FOLIAGE: ReadonlySet<C> = new Set(['#3f9a4f', '#2f7a3f', '#5cbf6a', '#6fcf7a', '#2a6a3a', '#4fa65d', '#3a8f4b']);
/** Ce qui pend à la guirlande, selon la saison (et la lueur de chaque breloque, s'il y en a une). */
const CHARMS: Record<Season, { bits: Bit[]; glow: boolean; every: number }> = {
  noel: { bits: [[['r'], { r: '#ff5a5a' }], [['g'], { g: '#5fe08a' }], [['y'], { y: '#ffd76a' }], [['w'], { w: '#ffffff' }]], glow: true, every: 4 },
  valentin: { bits: [[['h.h', 'hhh', '.h.'], { h: '#ff6b9a' }], [['h.h', 'hhh', '.h.'], { h: '#ffb3c7' }]], glow: false, every: 6 },
  printemps: { bits: [[['.p.', 'pyp', '.p.'], { p: '#ffb7d0', y: '#ffd76a' }], [['.w.', 'wyw', '.w.'], { w: '#ffffff', y: '#ffd76a' }], [['g', 'g'], { g: '#5cbf6a' }]], glow: false, every: 5 },
  ete: { bits: [[['k', 'r', 'r'], { k: '#3b3548', r: '#ff6b6b' }], [['k', 'y', 'y'], { k: '#3b3548', y: '#ffd23f' }], [['k', 't', 't'], { k: '#3b3548', t: '#4fd3d3' }]], glow: true, every: 5 },
  automne: { bits: [...LEAVES, [['y.', 'yy'], { y: '#e8b84a' }]], glow: false, every: 4 },
  halloween: { bits: [[['.w.', 'www', 'wkw', 'w.w'], { w: '#f4f0ff', k: '#2a2236' }], [['.g.', 'ooo', 'ooo'], { g: '#5cbf6a', o: '#ff8a2a' }], [['k.k', 'kkk'], { k: '#3a2a52' }]], glow: false, every: 7 },
};

/** Avant le décor : le sol du dehors prend la couleur de la saison (neige, herbe roussie, fleurs). */
function seasonGround(cv: Canvas, kind: RoomKind, season: Season, seed: string) {
  if (!OUTSIDE.has(kind)) return;
  const rand = seeded(seed + season + 'sol');
  if (season === 'noel') cv.map((c, x, y) => mix(c, (x + y * 3) % 7 === 0 ? '#dfe9fb' : '#f6f9ff', 0.82), 0, FLOOR, HD_W, HD_H - FLOOR);
  if (season === 'automne') cv.map((c) => mix(c, '#c98a2b', 0.2), 0, FLOOR, HD_W, HD_H - FLOOR);
  if (season === 'ete') cv.map((c) => mix(c, '#f2d36a', 0.1), 0, FLOOR, HD_W, HD_H - FLOOR);
  if (season === 'printemps' && floorStyle(kind).mode === 'grass')
    for (let i = 0; i < 26; i++) cv.set(1 + Math.floor(rand() * 62), FLOOR + 2 + Math.floor(rand() * (HD_H - FLOOR - 3)), ['#ffb7d0', '#ffffff', '#ffd76a', '#c9a0ff'][i % 4]);
}

/** Après le décor : la guirlande de saison à l'intérieur ; dehors, la neige, les feuilles, les fleurs, les chauves-souris. */
function seasonDecor(cv: Canvas, kind: RoomKind, season: Season, seed: string) {
  const rand = seeded(seed + season);
  if (!OUTSIDE.has(kind)) {
    const { bits, glow, every } = CHARMS[season];
    for (let x = 9; x <= 54; x++) {
      const yy = 1 + Math.round(Math.sin(((x - 9) / 45) * Math.PI) * 2);
      cv.set(x, yy, '#3b3548');
      if ((x - 9) % every !== Math.floor(every / 2)) continue;
      const [rows, pal] = bits[Math.floor((x - 9) / every) % bits.length];
      cv.sprite(rows, x - Math.floor(rows[0].length / 2), yy + 1, pal);
      if (glow) cv.lights.push({ x, y: yy + 2, r: 4, color: Object.values(pal).pop()!, strength: 0.35 });
    }
    return;
  }
  // Dehors
  const foliage = (to: (x: number, y: number, c: C) => C | null) =>
    cv.map((c, x, y) => (y < FLOOR + 6 && FOLIAGE.has(c) ? to(x, y, c) ?? c : c));
  const air = kind !== 'exterieur';
  if (season === 'noel') {
    // La neige coiffe les haies, les arbres et les toits (le premier rang de chaque colonne), et il neige
    const ROOF = new Set<C>(['#d86f45', '#c45f3a', '#e98a5f', '#4d5364', '#5f6677']);
    for (let x = 0; x < HD_W; x++) {
      let was = '';
      for (let y = 0; y < FLOOR + 4; y++) {
        const c = cv.get(x, y) ?? '';
        const is = FOLIAGE.has(c) ? 'f' : ROOF.has(c) ? 'r' : '';
        if (is && is !== was) {
          cv.set(x, y, '#f6f9ff');
          const below = cv.get(x, y + 1) ?? '';
          if ((is === 'r' || rand() < 0.5) && (FOLIAGE.has(below) || ROOF.has(below))) cv.set(x, y + 1, is === 'r' ? '#f6f9ff' : '#dfe9fb');
          y++;
        }
        was = is || (c === '#f6f9ff' || c === '#dfe9fb' ? was : '');
      }
    }
    for (let i = 0; i < 16; i++) cv.set(Math.floor(rand() * HD_W), Math.floor(rand() * (FLOOR + 10)), '#ffffff');
  }
  if (season === 'automne') {
    foliage((x, y) => ['#e8a04a', '#d9822b', '#c9a227', '#b85c1e'][(x * 3 + y * 5) % 4]);
    for (let i = 0; i < 9; i++) {
      const [rows, pal] = LEAVES[i % LEAVES.length];
      cv.sprite(rows, 2 + Math.floor(rand() * 58), FLOOR + 3 + Math.floor(rand() * (HD_H - FLOOR - 6)), pal);
    }
  }
  if (season === 'printemps') foliage(() => { const r = rand(); return r < 0.11 ? '#ffb7d0' : r < 0.15 ? '#ffffff' : null; });
  if (!air) {
    // La maison vue de face : la décoration est à la porte
    if (season === 'valentin') cv.sprite(['h.h', 'hhh', '.h.'], 30, 22, { h: '#ff6b9a' });
    if (season === 'noel') cv.sprite(['.gg.', 'grrg', 'g..g', '.gg.'], 30, 22, { g: '#3a8f4b', r: '#ff5a5a' });
    if (season === 'ete') for (const px of [22, 39]) cv.sprite(['.y.', 'yby', '.y.', '.g.', '.g.'], px, 30, { y: '#ffd23f', b: '#7d4f30', g: '#3a8f4b' });
  }
  if (season === 'ete' && air) for (let i = 0; i < 3; i++) cv.sprite(['p.p', '.K.', 'p.p'], 6 + Math.floor(rand() * 50), 4 + Math.floor(rand() * 14), { p: i % 2 ? '#ffd23f' : '#ff8fab', K: INK });
  if (season === 'valentin' && air) for (let i = 0; i < 3; i++) cv.sprite(['h.h', 'hhh', '.h.'], 6 + Math.floor(rand() * 50), 3 + Math.floor(rand() * 10), { h: i % 2 ? '#ff6b9a' : '#ffb3c7' });
  if (season === 'halloween') {
    for (let i = 0; i < (air ? 3 : 0); i++) cv.sprite(['k...k', 'kk.kk', '.kkk.'], 5 + Math.floor(rand() * 50), 2 + Math.floor(rand() * 10), { k: '#3a2a52' });
    for (const px of [1, 57]) {
      cv.sprite(['..g..', '.ooo.', 'okoko', 'ooooo', '.oko.'], px, 36, { g: '#5cbf6a', o: '#ff8a2a', k: '#2a2236' });
      cv.lights.push({ x: px + 2, y: 38, r: 6, color: '#ffb347', strength: 0.4 });
    }
  }
}

/* ---------- Lumière et finitions ---------- */

const SHADE = '#2e2350';

/**
 * Éclaire la pièce comme en pixel art : autour des lampes, deux anneaux de lumière nets
 * (avec une seule rangée de pixels en damier à la frontière), et un léger assombrissement
 * violet sur le pourtour, pas vers le noir.
 */
function lighting(cv: Canvas, level: Level | null) {
  const night = level === null;
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      const c = cv.px[y][x];
      if (!c) continue;
      let out = c;
      // Le pourtour de l'image, un cadre d'ombre de deux pixels
      const edge = Math.min(x, y, cv.w - 1 - x, cv.h - 1 - y);
      if (edge === 0) out = mix(out, SHADE, 0.22);
      else if (edge === 1 && (x + y) % 2 === 0) out = mix(out, SHADE, 0.1);
      if (night) out = mix(out, '#1b2550', 0.28);
      let best = 0;
      let tint = '#fff1c2';
      for (const l of cv.lights) {
        const f = Math.hypot(x - l.x, y - l.y) / l.r;
        const checker = (x + y) % 2 === 0;
        const ring = f < 0.42 || (f < 0.46 && checker) ? 2 : f < 0.78 || (f < 0.82 && checker) ? 1 : 0;
        const v = ring * l.strength;
        if (v > best) {
          best = v;
          tint = l.color;
        }
      }
      if (best) out = mix(out, tint, Math.min(0.32, best * 0.16 * (night ? 1.6 : 1)));
      cv.px[y][x] = out;
    }
}

const lum = (c: C) => {
  const [r, g, b] = hex(c);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};

/** Contours colorés : le trait noir prend la teinte sombre de ce qu'il entoure (plus doux, plus lisible). */
function selout(cv: Canvas) {
  const src = cv.px.map((r) => [...r]);
  for (let y = 0; y < cv.h; y++)
    for (let x = 0; x < cv.w; x++) {
      if (src[y][x] !== INK) continue;
      const around = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => src[y + dy]?.[x + dx]).filter((c): c is C => !!c && c !== INK);
      if (!around.length) continue;
      const darkest = around.reduce((a, b) => (lum(a) < lum(b) ? a : b));
      cv.px[y][x] = mix(darkest, SHADE, 0.62);
    }
}

/* ---------- Où les animaux peuvent aller ---------- */

/** Une surface où un animal peut sauter : de x0 à x1, les pattes sur la ligne y. */
export interface Perch {
  x0: number;
  x1: number;
  y: number;
  /** Un chien peut y monter aussi (canapé, lit) ; sinon, réservé aux chats. */
  dog: boolean;
  /** Un coin douillet pour dormir. */
  cozy: boolean;
}

/** Le sol où l'on se promène : devant les meubles. */
export const FLOOR_WALK = { x0: 4, x1: 60, y0: 41, y1: 47 };

/** Les surfaces de chaque pièce (mêmes coordonnées que le dessin ci-dessus). */
export function perchesOf(kind: RoomKind): Perch[] {
  const p = (x0: number, x1: number, y: number, dog = false, cozy = false): Perch => ({ x0, x1, y, dog, cozy });
  switch (kind) {
    case 'chambre':
      return [p(39, 58, 31, true, true), p(10, 20, 15)];
    case 'salon':
      return [p(20, 42, 28, true, true), p(24, 37, 37), p(8, 9, 25, false, true), p(45, 55, 15)];
    case 'cuisine':
      return [p(6, 42, 13), p(11, 25, 37)];
    case 'bain':
      return [p(6, 29, 22)];
    case 'wc':
      return [p(29, 39, 22), p(45, 52, 9)];
    case 'bureau':
      return [p(8, 34, 19), p(48, 56, 15)];
    case 'cabinet':
      return [p(27, 34, 32), p(46, 54, 14)];
    case 'entree':
    case 'logement':
      return [p(27, 35, 25), p(44, 52, 16)];
    case 'rangement':
      return [p(35, 45, 11)];
    case 'terrasse':
      return [];
    case 'garage':
      return [p(26, 37, 24), p(14, 18, 15), p(3, 9, 29, false, true)];
    case 'jardin':
      return [p(37, 52, 30, true, true)];
    case 'exterieur':
      return [p(14, 40, 1), p(11, 20, 26)];
    case 'cour':
      return [p(1, 17, 9), p(47, 61, 24)];
    case 'piscine':
      return [p(14, 23, 24, true, true)];
    case 'abri':
      return [p(18, 28, 1), p(48, 55, 29, false, true)];
    case 'potager':
      return [p(11, 16, 5)];
    case 'voiture':
      return [p(23, 34, 24), p(38, 44, 28, false, true)];
    case 'escalier':
      return [p(24, 27, 27, true), p(32, 35, 21, true), p(40, 43, 15)];
    case 'cave':
      return [p(45, 52, 27), p(6, 11, 23, false, true)];
    case 'grenier':
      return [p(11, 25, 26, true, true), p(45, 51, 19)];
    case 'sallemanger':
      return [p(17, 44, 29), p(41, 44, 12)];
    case 'buanderie':
      return [p(10, 40, 11, false, true)];
    case 'dressing':
      return [p(25, 34, 30, true, true)];
    case 'cellier':
      return [p(47, 54, 7)];
    case 'enfant':
      return [p(41, 55, 27, true, true), p(23, 33, 25)];
    case 'amis':
      return [p(12, 31, 31, true, true), p(50, 56, 29)];
    case 'veranda':
      return [p(12, 20, 28, true, true), p(44, 52, 28, true, true)];
    case 'atelier':
      return [p(11, 27, 16), p(30, 34, 29)];
    case 'sport':
      return [p(42, 52, 31, true), p(33, 35, 25)];
    case 'communes':
      return [p(11, 34, 4), p(33, 39, 25)];
    case 'animaux':
      return [p(45, 51, 14, false, true), p(26, 39, 6), p(8, 18, 31)];
    default:
      return [p(25, 39, 32), p(10, 20, 15)];
  }
}

export interface RoomStyle {
  /** Murs de côté et sol en perspective. */
  depth: boolean;
  /** Lumière des fenêtres et des lampes, ombres violettes tramées. */
  light: boolean;
  /** Petits objets en plus et plantes variées. */
  props: boolean;
  /** Contours colorés plutôt que noirs. */
  selout: boolean;
}

export const BEST_STYLE: RoomStyle = { depth: true, light: true, props: true, selout: true };
export const OLD_STYLE: RoomStyle = { depth: false, light: false, props: false, selout: false };

/* ---------- La scène ---------- */

export function roomArtHD(kind: RoomKind, level: Level | null, seed: string, style: RoomStyle = BEST_STYLE, season: Season | null = null): { w: number; h: number; rects: { x: number; y: number; w: number; fill: C }[] } {
  const cv = new Canvas(HD_W, HD_H);
  cv.props = style.props;
  cv.depth = style.depth;
  cv.plants = [...kind].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  wall(cv, kind);
  if (style.depth) {
    perspectiveFloor(cv, kind, seed);
    if (!OUTDOOR.has(kind)) sideWalls(cv, kind);
  } else floor(cv, kind, seed);
  const curtain = { chambre: FABRIC.rose, salon: FABRIC.corail, bureau: FABRIC.vert, cabinet: FABRIC.violet, autre: FABRIC.bleu } as Partial<Record<RoomKind, C>>;
  if (season) seasonGround(cv, kind, season, seed);
  if (MORE.has(kind)) moreScene(cv, kind, level, seed);
  else switch (kind) {
    case 'chambre':
      windowAt(cv, 8, 4, 14, 11, curtain.chambre!);
      sunbeam(cv, 10, 14, 0.12);
      picture(cv, 28, 4, 8, 6, 'chat');
      rug(cv, 3, 39, 20, 6, '#c27ba0');
      plant(cv, 1, 23);
      nightstand(cv, 26, 24);
      bed(cv, 36, 12);
      break;
    case 'salon':
      windowAt(cv, 44, 4, 12, 11, curtain.salon!);
      sunbeam(cv, 44, 12, 0.12);
      bookshelf(cv, 2, 3, 12, 21, seed);
      picture(cv, 20, 5, 12, 7, 'mer');
      rug(cv, 12, 36, 38, 8, '#9d89c2');
      sofa(cv, 15, 18, FABRIC.bleu);
      coffeeTable(cv, 22, 38);
      plant(cv, 55, 25, true);
      break;
    case 'cuisine':
      windowAt(cv, 5, 2, 12, 8, '#ffffff');
      kitchen(cv);
      diningTable(cv, 8, 38);
      plant(cv, 40, 34);
      break;
    case 'bain':
      bathroom(cv, false);
      break;
    case 'wc':
      windowAt(cv, 44, 3, 10, 6, '#ffffff');
      bathroom(cv, true);
      break;
    case 'bureau':
      windowAt(cv, 46, 4, 12, 11, curtain.bureau!);
      sunbeam(cv, 46, 12, 0.1);
      office(cv);
      cv.box(44, 19, 16, 2, '#7d4f30');
      cv.sprite(['VUB.SZ', 'VUBYSZ'], 46, 17, { V: '#e05252', U: '#8fd16a', B: '#6c8cd5', Y: '#ffd76a', S: '#ff8fab', Z: '#c27ba0' });
      plant(cv, 54, 30);
      break;
    case 'cabinet':
      windowAt(cv, 44, 4, 12, 10, curtain.cabinet!);
      sunbeam(cv, 44, 12, 0.1);
      rug(cv, 8, 38, 46, 7, '#c27ba0');
      cabinet(cv, seed);
      plant(cv, 56, 24, true);
      break;
    case 'terrasse':
      terrace(cv);
      break;
    case 'entree':
    case 'logement':
      entrance(cv);
      if (kind === 'logement') picture(cv, 56, 5, 7, 6, 'montagne');
      plant(cv, 56, 27);
      break;
    case 'rangement':
      storage(cv);
      break;
    default:
      windowAt(cv, 8, 4, 14, 11, curtain.autre!);
      sunbeam(cv, 10, 14, 0.12);
      picture(cv, 36, 5, 10, 7, 'montagne');
      rug(cv, 14, 38, 32, 6, '#7fc8ff');
      diningTable(cv, 22, 33);
      lampStand(cv, 47, 20);
      plant(cv, 54, 26, true);
  }
  if (style.props && !MORE.has(kind)) extras(cv, kind);
  if (season) seasonDecor(cv, kind, season, seed);
  mess(cv, level, seed, kind);
  if (style.selout) selout(cv);
  if (style.light) lighting(cv, level);
  if (level === 'ok') cv.map((c) => light(c, 0.04));
  // Assemblage en bandes horizontales d'une même couleur
  const rects: { x: number; y: number; w: number; fill: C }[] = [];
  for (let y = 0; y < HD_H; y++) {
    let x = 0;
    while (x < HD_W) {
      const c = cv.px[y][x];
      let n = 1;
      while (x + n < HD_W && cv.px[y][x + n] === c) n++;
      if (c) rects.push({ x, y, w: n, fill: c });
      x += n;
    }
  }
  return { w: HD_W, h: HD_H, rects };
}

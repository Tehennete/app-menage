/*
 * Les animaux à l'échelle des pièces : un pixel de l'animal = un pixel du décor.
 * Un chat fait environ 16 pixels de long. Chaque image est construite à partir d'une pose
 * (corps, tête dessinée à la main, pattes et queue tracées), puis le pelage et un contour coloré.
 */
import type { Coat, Species } from '../engine/types';
import { type Palette, coatDef } from './catArt';
import { EYES, TINTS, parseCoat } from './coat';

export const SW = 26; // largeur d'une image, contour compris
export const SH = 18;
/** Le point posé au sol, au milieu du corps (dans l'image, contour compris). */
export const ANCHOR_X = 13;
export const ANCHOR_Y = 16;

const W = 24;
const H = 16;
const G = 15; // ligne des pattes

type Grid = string[][];
type P = [number, number];

const blank = (): Grid => Array.from({ length: H }, () => Array<string>(W).fill('.'));
const put = (g: Grid, x: number, y: number, c: string) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && y >= 0 && x < W && y < H) g[y][x] = c;
};
const ell = (g: Grid, cx: number, cy: number, rx: number, ry: number, c = 'B') => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) put(g, x, y, c);
};
const line = (g: Grid, [x0, y0]: P, [x1, y1]: P, c: string, thick = 1) => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = y0 + ((y1 - y0) * i) / n;
    put(g, x, y, c);
    if (thick > 1) put(g, x, y - 1, c);
  }
};
const poly = (g: Grid, pts: P[], c: string, thick = 1) => pts.forEach((p, i) => i && line(g, pts[i - 1], p, c, thick));
const paste = (g: Grid, rows: string[], x: number, y: number) => rows.forEach((r, j) => [...r].forEach((c, i) => c !== '.' && put(g, x + i, y + j, c)));

/* ---------- Têtes, dessinées pixel par pixel (de profil, vers la droite) ---------- */

export type Face = 'neutre' | 'cligne' | 'miaou' | 'langue' | 'crache' | 'dort' | 'haut';

const CAT_FACES: Record<Face, string[]> = {
  neutre: ['.H..H.', '.HHHH.', 'HHHEHH', 'HHHHHN', '.HHHH.'],
  cligne: ['.H..H.', '.HHHH.', 'HHbbHH', 'HHHHHN', '.HHHH.'],
  miaou: ['.H..H.', '.HHHH.', 'HHHEHH', 'HHHHHN', '.HHHMM', '....M.'],
  langue: ['.H..H.', '.HHHH.', 'HHbbHH', 'HHHHHN', '.HHHHT', '.....T'],
  crache: ['......', 'HH..H.', 'HHHHHH', 'HHHEHH', 'HHHHHN', '.HHMMM'],
  dort: ['.H..H.', '.HHHH.', 'HHbbHH', 'HHHHHN', '.HHHH.'],
  haut: ['..H..H', '.HHHHH', 'HHHHEH', 'HHHHHN', '.HHHH.'],
};
const DOG_FACES: Record<Face, string[]> = {
  neutre: ['..HHH...', '.dHHHH..', 'ddHHHEHH', '.dHHHHHN', '..HHHHH.'],
  cligne: ['..HHH...', '.dHHHH..', 'ddHHbbHH', '.dHHHHHN', '..HHHHH.'],
  miaou: ['..HHH...', '.dHHHH..', 'ddHHHEHH', '.dHHHHHN', '..HHHMMM', '....MM..'],
  langue: ['..HHH...', '.dHHHH..', 'ddHHHEHH', '.dHHHHHN', '..HHHHT.', '.....TT.'],
  crache: ['..HHH...', '.dHHHH..', 'ddHHMEHH', '.dHHHHHN', '..HHMMMM'],
  dort: ['..HHH...', '.dHHHH..', 'ddHHbbHH', '.dHHHHHN', '..HHHHH.'],
  haut: ['...HHH..', '..dHHHHH', '.ddHHHEH', '..dHHHHN', '...HHHH.'],
};

/* Lapin et rongeur : le corps du chat, une autre tête (les oreilles du lapin sont ajoutées au dessin). */
const sameFace = (open: string[], shut: string[]): Record<Face, string[]> => ({ neutre: open, cligne: shut, miaou: open, langue: open, crache: open, dort: shut, haut: open });
const RABBIT_FACES = sameFace(['......', '.HHHH.', 'HHHEHH', 'HHHHHN', '.HHHH.'], ['......', '.HHHH.', 'HHbbHH', 'HHHHHN', '.HHHH.']);
const RODENT_FACES = sameFace(['.HH...', '.HHHH.', 'HHHEHH', 'HHHHHN', '.HHHH.'], ['.HH...', '.HHHH.', 'HHbbHH', 'HHHHHN', '.HHHH.']);
const FACES: Record<'chat' | 'chien' | 'lapin' | 'rongeur', Record<Face, string[]>> = { chat: CAT_FACES, chien: DOG_FACES, lapin: RABBIT_FACES, rongeur: RODENT_FACES };

/* Oiseau et tortue : quelques images toutes faites (debout, un pas, endormi) plutôt que des poses articulées. */
const BIRD = ['.....HHH.', '....HHEHN', '....HHHH.', 'Q..BBBBB.', 'QQBBBBBB.', '.QBbBBBb.', '...bbbb..', '....L.L..', '...LL.LL.'];
const BIRD_HOP = [...BIRD.slice(0, 7), '....L.L..', '.........'];
const BIRD_SLEEP = ['..BBBBB..', 'QBBHbbBB.', 'QQBBBBBB.', '..bbbbbb.'];
const TURTLE = ['...SSSSSS......', '..SBBSBBSS.....', '.SBBSBBBSBS.HH.', '.BSBBBSBBBBHHEH', 'QbbbbbbbbbbHHHH', '..LL.....LL....', '..LL.....LL....'];
const TURTLE_STEP = [...TURTLE.slice(0, 5), '.LL.......LL...', '.LL.......LL...'];
const TURTLE_SLEEP = ['...SSSSSS..', '..SBBSBBSS.', '.SBBSBBBSBS', '.BSBBBSBBBB', '.bbbbbbbbbb'];
const RESTING = new Set(['dodo', 'pain', 'dos']);

function simplePet(species: 'oiseau' | 'tortue', name: string, k: number): Grid {
  const g = blank();
  const rest = RESTING.has(name);
  const step = k % 2 === 1 && name !== 'assis' && name !== 'debout';
  if (species === 'oiseau') {
    if (rest) paste(g, BIRD_SLEEP, 8, 12);
    else paste(g, step ? BIRD_HOP : BIRD, 8, step ? 6 : 7);
  } else if (rest) paste(g, TURTLE_SLEEP, 6, 11);
  else paste(g, step ? TURTLE_STEP : TURTLE, 5, 9);
  return g;
}

/* ---------- Les poses ---------- */

export type { Species } from '../engine/types';

interface Leg {
  hip: P;
  foot: P;
  near: boolean;
}

interface Pose {
  body: [number, number, number, number][]; // ellipses : cx, cy, rx, ry
  face: Face;
  head: P;
  legs: Leg[];
  tail: P[];
  puff?: boolean;
  /** Retourner la tête (sur le dos, pattes en l'air). */
  belly?: boolean;
}

/** Une pose à partir de son nom et d'une phase : « marche:2 », « assis:1 », « bond:0 »... */
export function pose(name: string, k: number, species: Species): Pose {
  const dog = species === 'chien';
  const hy = dog ? 3 : 3;
  const standLegs = (dx: [number, number, number, number], lift: [number, number, number, number], hipY = 11, top = 0): Leg[] => [
    { hip: [9, hipY], foot: [9 + dx[1], G - lift[1]], near: false },
    { hip: [14, hipY], foot: [14 + dx[3], G - lift[3]], near: false },
    { hip: [7, hipY + top], foot: [7 + dx[0], G - lift[0]], near: true },
    { hip: [16, hipY + top], foot: [16 + dx[2], G - lift[2]], near: true },
  ];
  const tailUp = (sway: number, tip = 0): P[] => (dog ? [[6, 9], [4, 7 + tip], [3 + sway, 5 + tip]] : [[6, 9], [4, 8], [3, 6], [3 + Math.min(0, sway), 4], [4 + sway, 3 + tip]]);
  switch (name) {
    case 'marche': {
      const dx: [number, number, number, number][] = [[-1, 1, 1, -1], [0, 0, 0, 0], [1, -1, -1, 1], [0, 0, 0, 0]];
      const lift: [number, number, number, number][] = [[0, 0, 0, 0], [1, 0, 0, 0], [0, 0, 0, 0], [0, 0, 1, 0]];
      return { body: [[11.5, 9.6, 5.6, 2.4]], face: 'neutre', head: [15, hy + (k % 2)], legs: standLegs(dx[k % 4], lift[k % 4]), tail: tailUp([0, 1, 0, -1][k % 4]) };
    }
    case 'trot': {
      // Course : corps étiré, puis ramassé, en l'air au milieu
      const stretched = k % 2 === 0;
      const up = k % 4 === 1 ? 1 : 0;
      return {
        body: [[11.5, 9.4 - up, stretched ? 6.6 : 4.8, 2.3]],
        face: 'neutre',
        head: [stretched ? 16 : 14, hy + 1 - up],
        legs: stretched
          ? [{ hip: [9, 11 - up], foot: [5, 13], near: false }, { hip: [14, 11 - up], foot: [19, 13], near: false }, { hip: [7, 11 - up], foot: [3, 14], near: true }, { hip: [16, 11 - up], foot: [21, 14], near: true }]
          : [{ hip: [9, 11 - up], foot: [12, 14 - up], near: false }, { hip: [13, 11 - up], foot: [10, 14 - up], near: false }, { hip: [8, 11 - up], foot: [11, 15 - up], near: true }, { hip: [14, 11 - up], foot: [12, 15 - up], near: true }],
        tail: dog ? [[6, 9 - up], [3, 8 - up], [1, 7 - up]] : [[6, 9 - up], [3, 9 - up], [1, 8 - up], [0, 7 - up]],
      };
    }
    case 'debout':
      return { body: [[11.5, 9.6, 5.6, 2.4]], face: k === 2 ? 'cligne' : k === 3 ? 'miaou' : k === 4 ? 'langue' : k === 5 ? 'haut' : 'neutre', head: [15, hy], legs: standLegs([0, 0, 0, 0], [0, 0, 0, 0]), tail: tailUp(k === 1 ? 1 : k === 2 ? -1 : 0, dog && k % 2 ? 1 : 0) };
    case 'assis': {
      const tip: P[][] = [[[7, 15], [5, 15], [4, 14], [4, 13]], [[7, 15], [5, 15], [3, 14], [3, 13]], [[7, 15], [5, 15], [4, 14], [5, 13]]];
      return {
        body: [[9.5, 12.6, 3.6, 2.6], [12, 9.6, 2.8, 3.4]],
        face: k === 3 ? 'cligne' : k === 4 ? 'haut' : k === 5 ? 'miaou' : 'neutre',
        head: [11, 2],
        legs: [{ hip: [12, 11], foot: [12, G], near: false }, { hip: [14, 11], foot: [14, G], near: true }],
        tail: dog ? [[7, 14], [5, 15], [3, 15 - (k % 2)]] : tip[k % 3],
      };
    }
    case 'pain':
      // En pain de mie : pattes rentrées, yeux mi-clos
      return { body: [[11.5, 12.8, 5.6, 2.5]], face: k % 3 === 2 ? 'cligne' : 'dort', head: [14, 7], legs: [], tail: [[6, 15], [9, 15], [13, 15]] };
    case 'dodo': {
      const breath = k % 2 ? 0.25 : 0;
      return { body: [[11, 13.2 - breath, 5.8, 2.4 + breath]], face: 'dort', head: [12, 9], legs: [], tail: [[5, 15], [9, 15], [14, 15], [17, 14]] };
    }
    case 'toilette':
      return {
        body: [[9.5, 12.6, 3.6, 2.6], [12, 9.6, 2.8, 3.4]],
        face: k % 2 ? 'cligne' : 'langue',
        head: [11, 3 + (k % 2)],
        legs: [{ hip: [12, 11], foot: [12, G], near: false }, { hip: [14, 11], foot: k % 2 ? [16, 8] : [16, 7], near: true }],
        tail: [[7, 15], [5, 15], [4, 14], [4, 13]],
      };
    case 'gratte':
      return {
        body: [[9.5, 12.6, 3.6, 2.6], [12, 9.6, 2.8, 3.4]],
        face: 'cligne',
        head: [11, 3],
        legs: [{ hip: [12, 11], foot: [12, G], near: false }, { hip: [14, 11], foot: [14, G], near: true }, { hip: [8, 11], foot: k % 2 ? [9, 4] : [9, 5], near: true }],
        tail: [[7, 15], [4, 15], [2, 14]],
      };
    case 'etire': {
      if (k === 0) return { body: [[14, 12.4, 4, 1.9], [8, 9.6, 3.6, 2.3]], face: 'miaou', head: [17, 8], legs: [{ hip: [15, 13], foot: [21, G], near: false }, { hip: [16, 13], foot: [22, G], near: true }, { hip: [7, 11], foot: [7, G], near: true }, { hip: [9, 11], foot: [9, G], near: false }], tail: [[5, 9], [4, 7], [4, 4], [5, 2]] };
      return { body: [[11.5, 9.8, 6.4, 2.2]], face: 'cligne', head: [16, 4], legs: [{ hip: [14, 11], foot: [15, G], near: false }, { hip: [16, 11], foot: [17, G], near: true }, { hip: [8, 11], foot: [8, G], near: false }, { hip: [6, 11], foot: [2, G - 1], near: true }], tail: [[5, 10], [3, 10], [1, 9]] };
    }
    case 'guette': {
      // Ramassé, prêt à bondir ; k impair : le derrière qui se dandine
      const w = k % 2 ? 1 : 0;
      return {
        body: [[12, 12.2, 5.4, 2.0], [8 + w, 11.6, 3, 2.1]],
        face: 'neutre',
        head: [15, 7],
        legs: [{ hip: [10, 13], foot: [11, G], near: false }, { hip: [15, 13], foot: [17, G], near: false }, { hip: [7 + w, 13], foot: [8 + w, G], near: true }, { hip: [16, 13], foot: [18, G], near: true }],
        tail: [[6 + w, 12], [3, 12], [1, 11 + (k % 3 === 2 ? -1 : 0)]],
      };
    }
    case 'bond':
      return {
        body: [[12, 9, 6.6, 2.1]],
        face: 'haut',
        head: [16, 4],
        legs: [{ hip: [15, 10], foot: [20, 8], near: false }, { hip: [16, 10], foot: [21, 9], near: true }, { hip: [8, 10], foot: [3, 12], near: false }, { hip: [7, 10], foot: [2, 13], near: true }],
        tail: [[5, 9], [2, 9], [0, 10]],
      };
    case 'atterrit':
      return {
        body: [[12, 12.4, 5.2, 2.0]],
        face: 'cligne',
        head: [15, 7],
        legs: [{ hip: [15, 13], foot: [17, G], near: false }, { hip: [16, 13], foot: [18, G], near: true }, { hip: [9, 13], foot: [8, G], near: false }, { hip: [7, 13], foot: [6, G], near: true }],
        tail: [[6, 12], [3, 11], [2, 9]],
      };
    case 'dos':
      // Sur le dos, pattes en l'air (on le caresse)
      return {
        body: [[11.5, 12.6, 5.6, 2.4]],
        face: 'cligne',
        head: [15, 9],
        belly: true,
        legs: [
          { hip: [8, 11], foot: [7 + (k % 2), 8], near: false },
          { hip: [14, 11], foot: [15 - (k % 2), 8], near: false },
          { hip: [9, 11], foot: [9 - (k % 2), 7], near: true },
          { hip: [13, 11], foot: [13 + (k % 2), 7], near: true },
        ],
        tail: [[6, 14], [3, 15], [1, 14 - (k % 2)]],
      };
    case 'petrit':
      return {
        body: [[11.5, 12.4, 5, 2.4]],
        face: 'cligne',
        head: [14, 6],
        legs: [{ hip: [14, 13], foot: [15, k % 2 ? G - 1 : G], near: false }, { hip: [16, 13], foot: [17, k % 2 ? G : G - 1], near: true }],
        tail: [[6, 14], [4, 15], [2, 14]],
      };
    case 'herisse': {
      const legs = standLegs([0, 0, 0, 0], [0, 0, 0, 0], 10);
      return { body: [[11.5, 8.4, 5, 2.4], [11.5, 7.2, 3.6, 1.6]], face: k ? 'crache' : 'neutre', head: [15, 4], legs, tail: [[6, 8], [5, 6], [5, 3], [6, 1]], puff: true };
    }
    case 'renifle':
      return { body: [[11.5, 9.8, 5.6, 2.4]], face: 'neutre', head: [16, 8 + (k % 2)], legs: standLegs([0, 0, k % 2 ? 1 : 0, 0], [0, 0, 0, 0]), tail: tailUp(k % 2 ? 1 : -1) };
    case 'salut':
      // Le chien qui invite à jouer : avant baissé, derrière en l'air, queue qui remue
      return { body: [[14, 12.4, 4, 1.9], [8, 9.4, 3.6, 2.3]], face: 'langue', head: [17, 8], legs: [{ hip: [15, 13], foot: [20, G], near: false }, { hip: [16, 13], foot: [21, G], near: true }, { hip: [7, 11], foot: [7, G], near: true }, { hip: [9, 11], foot: [9, G], near: false }], tail: [[5, 8], [3 + (k % 2) * 2, 5], [2 + (k % 2) * 3, 4]] };
    case 'ebroue': {
      const s = k % 2 ? 1 : -1;
      return { body: [[11.5 + s * 0.6, 9.6, 5.6, 2.4]], face: 'cligne', head: [15 + s, hy], legs: standLegs([0, 0, 0, 0], [0, 0, 0, 0]), tail: tailUp(s) };
    }
    default:
      return pose('debout', 0, species);
  }
}

/** Dessine une pose (avant pelage). */
function draw(p: Pose, species: Species): Grid {
  const g = blank();
  const faces = FACES[species === 'oiseau' || species === 'tortue' ? 'chat' : species];
  const small = species === 'lapin' || species === 'rongeur';
  for (const l of p.legs.filter((x) => !x.near)) {
    line(g, l.hip, l.foot, 'l');
    put(g, l.foot[0] + 1, l.foot[1], 'l');
  }
  // Le lapin a un pompon blanc, le hamster presque pas de queue
  if (!small) poly(g, p.tail, 'Q', p.puff || species === 'chien' ? 2 : 1);
  else if (species === 'lapin') for (const [dx, dy] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) put(g, p.tail[0][0] + dx, p.tail[0][1] + dy, 'W');
  for (const [cx, cy, rx, ry] of p.body) ell(g, cx, cy, rx, ry);
  // Le ventre, dans l'ombre
  for (let x = 0; x < W; x++) {
    let low = -1;
    for (let y = H - 1; y >= 0; y--) if (g[y][x] === 'B') { low = y; break; }
    if (low >= 0 && !p.belly) g[low][x] = 'b';
    if (low >= 0 && p.belly) {
      let top = 0;
      while (top < H && g[top][x] !== 'B') top++;
      if (top < H) g[top][x] = 'W';
    }
  }
  if (p.puff) for (let x = 6; x <= 16; x++) for (let y = 0; y < H; y++) if (g[y][x] === 'B') { if ((x + y) % 2 === 0) put(g, x, y - 1, 'B'); break; }
  paste(g, faces[p.face], p.head[0], p.head[1]);
  if (species === 'lapin' && !p.belly) {
    // Les grandes oreilles, couchées quand il dort
    const [hx, hy] = p.head;
    const flat = p.face === 'dort';
    for (let i = 1; i <= 3; i++) put(g, flat ? hx + 1 - i : hx + 1, flat ? hy + 1 : hy + 1 - i, 'H');
    for (let i = 1; i <= 2; i++) put(g, flat ? hx + 3 - i : hx + 3, flat ? hy : hy + 1 - i, 'H');
  }
  for (const l of p.legs.filter((x) => x.near)) {
    line(g, l.hip, l.foot, 'L');
    put(g, l.foot[0] + 1, l.foot[1], 'L');
  }
  return g;
}

/* ---------- Pelage et contour ---------- */

const hash = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
const lum = (c: string) => {
  const [r, g, b] = hex(c);
  return 0.3 * r + 0.59 * g + 0.11 * b;
};
const SHADE = '#2e2350';

/** Une image prête à afficher : lignes de couleurs (« » = transparent), contour coloré compris. */
export function smallPet(fur: Coat, name: string, k: number, species: Species): string[][] {
  const g = species === 'oiseau' || species === 'tortue' ? simplePet(species, name, k) : draw(pose(name, k, species), species);
  const def = coatDef(fur);
  const p = def.pal;
  const F = p.F;
  const D = p.D;
  const P = p.P ?? p.D;
  const Q = p.Q ?? p.D;
  // Un pelage sur mesure : son motif et ses taches, reportés sur le corps à cette petite échelle
  const look = parseCoat(fur);
  const T = look ? TINTS[look.patch].F : '#f7f3ff';
  const U = look ? TINTS[look.patch2].F : '#f7f3ff';
  const custom = (c: string, x: number, y: number, out: string): string => {
    if (!look) return out;
    const body = c === 'B' || c === 'H' || c === 'Q';
    switch (look.motif) {
      case 'tigre':
        if ((c === 'B' && x % 3 === 0 && y <= 9) || (c === 'Q' && (x + y) % 3 === 0) || (c === 'H' && y <= 3 && x % 2 === 0)) out = P;
        break;
      case 'tachete':
        if ((c === 'B' || c === 'H') && hash(x >> 1, y >> 1) % 4 === 0) out = P;
        break;
      case 'point':
        if (c === 'H' || c === 'L' || c === 'l' || c === 'Q' || c === 'd') out = P;
        break;
      case 'ecaille':
        if ((c === 'B' || c === 'H') && hash(x, y) % 3 === 0) out = P;
        break;
      default:
    }
    // Les taches, par-dessus : le ventre et le bout des pattes pour le plastron, de grandes plaques pour les côtés
    const muzzle = c === 'H' && x >= 19 && y >= 5;
    const paws = (c === 'L' || c === 'l') && y >= G - 1;
    switch (look.patches) {
      case 'museau':
        if (muzzle) out = T;
        break;
      case 'plastron':
        if (muzzle || paws || c === 'b') out = T;
        break;
      case 'oeil':
        if (c === 'H' && y <= 4) out = T;
        break;
      case 'cote':
        if (body && hash(x >> 2, y >> 1) % 5 < 2) out = T;
        break;
      case 'deux': {
        const h = hash(x >> 2, y >> 1) % 5;
        if (body && h < 2) out = h ? T : U;
        break;
      }
      default:
    }
    return out;
  };
  const color = (c: string, x: number, y: number): string | null => {
    if (c === '.') return null;
    if (c === 'E' && look) return look.eyes === 'sombre' ? '#1a1626' : EYES[look.eyes].color;
    if (c === 'E') return p.E && fur !== 'roux' && fur !== 'gris' && fur !== 'blanc' && fur !== 'creme' && fur !== 'calico' ? p.E : '#1a1626';
    if (c === 'N') return species === 'chien' ? '#2a2236' : species === 'oiseau' ? '#f2994a' : '#ff8fb0';
    if (c === 'S') return D;
    if (c === 'M') return '#7a2a3a';
    if (c === 'T') return '#ff8fb0';
    if (c === 'W') return '#f7f3ff';
    const dark = c === 'b' || c === 'l' || c === 'd';
    let out = dark ? D : F;
    switch (fur) {
      case 'roux':
      case 'gris':
      case 'creme':
        if ((c === 'B' && x % 3 === 0 && y <= 9) || (c === 'Q' && (x + y) % 3 === 0) || (c === 'H' && y <= 3 && x % 2 === 0)) out = P;
        break;
      case 'smoking':
        if (c === 'b' || (c === 'L' && y >= G - 1) || (c === 'l' && y >= G - 1) || (c === 'H' && x >= 19 && y >= 5)) out = '#f7f3ff';
        break;
      case 'calico': {
        const h = hash(x >> 2, y >> 1) % 5;
        if ((c === 'B' || c === 'H' || c === 'Q') && h < 2) out = h ? P : Q;
        break;
      }
      case 'siamois':
        if (c === 'H' || c === 'L' || c === 'l' || c === 'Q' || c === 'd') out = P;
        break;
      case 'ecaille':
        if ((c === 'B' || c === 'H') && hash(x, y) % 3 === 0) out = P;
        break;
      case 'brun':
        if (c === 'd') out = P;
        break;
      default:
    }
    return custom(c, x, y, out);
  };
  const colored: (string | null)[][] = g.map((row, y) => row.map((c, x) => color(c, x, y)));
  // Contour coloré, comme dans les pièces : la teinte sombre de ce qu'il entoure
  const out: string[][] = Array.from({ length: SH }, () => Array<string>(SW).fill(''));
  for (let y = 0; y < SH; y++)
    for (let x = 0; x < SW; x++) {
      const c = colored[y - 1]?.[x - 1];
      if (c) {
        out[y][x] = c;
        continue;
      }
      const around = [[0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) => colored[y - 1 + dy]?.[x - 1 + dx]).filter((v): v is string => !!v && v !== '#ff8fb0' && v !== '#7a2a3a');
      if (around.length) out[y][x] = mix(around.reduce((a, b) => (lum(a) < lum(b) ? a : b)), SHADE, 0.62);
    }
  return out;
}

/** Pour l'affichage avec Pixels : lignes de caractères et palette. */
export function smallPetArt(fur: Coat, name: string, k: number, species: Species): { rows: string[]; pal: Palette } {
  const img = smallPet(fur, name, k, species);
  const pal: Palette = {};
  const keys = new Map<string, string>();
  const chars = 'ABCDEFGHIJLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const rows = img.map((r) =>
    r
      .map((c) => {
        if (!c) return '.';
        let k = keys.get(c);
        if (!k) {
          k = chars[keys.size % chars.length];
          keys.set(c, k);
          pal[k] = c;
        }
        return k;
      })
      .join(''),
  );
  return { rows, pal };
}

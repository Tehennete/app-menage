/*
 * Les meubles des pièces, dessinés comme dans un jeu en pixel art : une silhouette qu'on reconnaît d'abord,
 * puis trois ou quatre tons par matière, et un trait sombre autour de chaque objet.
 *
 * Chaque meuble se dessine sur son calque, vu de face et un peu d'en haut (on voit le dessus des tables, des
 * lits, des plans de travail), puis se pose d'un coup avec son contour et son ombre au sol.
 */
import { type C, Canvas, FABRIC, type Ramp, layer, lineOf, mix, oval, panel, place, ramp } from './roomCanvas';

/* ---------- Les matières ---------- */

export const OAK = ramp('#cf9a62');
export const WALNUT = ramp('#8a5a38');
export const WHITE = ramp('#f3f0ea');
export const STEEL = ramp('#aeb6c5');
export const DARK = ramp('#4a4f6c');
export const CLAY = ramp('#d9774a');
export const CREAM = ramp('#e9dcc3');
/** Les feuilles : G reflet, g vert, h ombre, H creux. */
const LEAF = { G: '#a3e38c', g: '#5cbf6a', h: '#3c9450', H: '#27693c' };
const GOLD = '#ffd76a';
const BRASS = '#e8a93a';

/** Un dessin au pixel : une lettre par couleur, un point pour le vide. */
const stamp = (rows: string[], pal: Record<string, C>): Canvas => {
  const L = layer(rows[0].length, rows.length);
  L.sprite(rows, 0, 0, pal);
  return L;
};

/* ---------- Plantes ---------- */

const POT = ['TTTTTtt', 'tttttuu', '.Ttttu.', '.Ttttu.', '..tuu..'];
const POT_BIG = ['TTTTTtt', 'tttttuu', '.Ttttu.', '.Ttttu.', '.Ttttu.', '..tuu..'];
const SMALL_PLANTS = [
  // Une touffe ronde
  ['...GG....', '..GGggG..', '.GGgggghg', 'GGgghgggh', 'GgggggGhh', '.gghgghh.', '..hhghh..'],
  // Des feuilles droites, en pointe
  ['....G....', '.G..G..g.', '.Gg.Gg.gh', '.Gg.Gg.gh', '..GgGgGh.', '..GgGggh.', '...Gggh..'],
  // Un cactus boule et sa fleur
  ['....P....', '...GgG...', '..GgGgh..', '.GgGgGgh.', '.GgGgGgh.', '.GgGgGgh.', '..ggGgh..'],
  // Une plante araignée : des feuilles qui retombent de chaque côté
  ['G...G...g', '.G..G..g.', '..G.G.g..', 'G.GgGgg.h', '.GGgGggh.', '..GgGgh..', '...ggh...'],
  // Une plante en fleurs
  ['...P.....', '..GgG.Y..', '.GgPggGg.', 'GggggGggh', '.gGgYgghh', '..gghhh..', '...hhh...'],
];
const BIG_PLANTS = [
  // Un ficus : un tronc et une boule de feuilles
  ['....GGG....', '..GGGgggG..', '.GGggGgggh.', '.GgggggGgh.', 'GGgghgggghh', 'GgggGggghgh', 'GggggghgGhh', '.ggGggghhh.', '.gghgghhhh.', '..hhhghhh..', '.....e.....', '.....e.....'],
  // Un palmier d'intérieur : des feuilles qui retombent
  ['.G...G...g.', '..G..G..g..', 'G..G.G.g..h', '.G.GgGgg.h.', '..GGgGgggh.', 'G..GggGh..h', '.Gg.GgG.gh.', '...GgGgh...', '....Ggh....', '....Ggh....', '....Ggh....', '....ggh....'],
  // Un grand cactus, ses bras et sa fleur
  ['.....P.....', '....GGg....', '....GGgh...', '.G..GGgh...', 'Gg..GGgh.G.', 'Gg..GGgh.Gh', 'GggGGGgh.Gh', '.ggGGGghgGh', '....GGggggh', '....GGgh...', '....GGgh...', '....GGgh...'],
];
const POTS: C[] = ['#d9774a', '#ebe6dc', '#6c8cd5'];

/** Une plante en pot : (x, y) est le coin d'une colonne de 7 pixels, comme le pot. Petite (12 de haut) ou grande (18). */
export function plant(cv: Canvas, x: number, y: number, big = false, kind = 0) {
  const list = big ? BIG_PLANTS : SMALL_PLANTS;
  const pot = ramp(POTS[Math.abs(kind) % POTS.length]);
  const leaves = { ...LEAF, P: '#ff8fab', Y: GOLD, e: WALNUT.shade };
  const rows = list[Math.abs(kind) % list.length];
  const potRows = big ? POT_BIG : POT;
  const potY = y + rows.length;
  place(cv, stamp(potRows, { T: pot.hi, t: pot.base, u: pot.shade }), x, potY, { shadow: true });
  place(cv, stamp(rows, leaves), x - (big ? 2 : 1), y);
}

/** Une plante suspendue (9 × 16) : deux cordes, un pot blanc, des lianes qui retombent. */
export function hangingPlant(cv: Canvas, x: number, y: number) {
  const rows = [
    '..c...c..',
    '..c...c..',
    '.c.GgG.c.',
    '.GGgGggh.',
    'G1111112h',
    'g1222223g',
    'G.12223.h',
    'g..333..g',
    'G.......h',
    'g.......g',
    '.g......h',
    '.h.......',
  ];
  place(cv, stamp(rows, { ...LEAF, c: '#cdb890', 1: WHITE.hi, 2: WHITE.base, 3: WHITE.shade }), x, y, { soft: true });
}

/* ---------- Petits objets ---------- */

/** Une tasse (3 × 2) : blanche par défaut, son anse à droite. */
export function mug(cv: Canvas, x: number, y: number, c: C = WHITE.base) {
  place(cv, stamp(['aa.', 'aab'], { a: c, b: mix(c, '#3b2a6b', 0.3) }), x, y, { soft: true });
}

/** Une lampe de chevet (5 × 5) et sa lumière. */
export function tableLamp(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.YYY.', 'YYyyo', 'YYyyo', '..m..', '.mnn.'], { Y: '#fff0a8', y: GOLD, o: BRASS, m: STEEL.base, n: STEEL.shade }), x, y);
  cv.lights.push({ x: x + 2, y: y + 1, r: 14, color: '#ffd27a', strength: 0.5 });
}

/** Un coussin (7 × 6), avec un bouton au milieu. */
export function cushion(cv: Canvas, x: number, y: number, c: C) {
  const L = layer(7, 6);
  const r = ramp(c);
  panel(L, 0, 0, 7, 6, r, { round: 1 });
  L.set(3, 2, r.shade);
  place(cv, L, x, y, { soft: true });
}

/* ---------- Chambre ---------- */

/** Un lit vu du pied (28 × 27, posé en x − 1) : tête de lit, deux oreillers, drap rabattu, couette rayée. */
export function bed(cv: Canvas, x: number, y: number, quilt: C = FABRIC.rose) {
  const L = layer(28, 27);
  const q = ramp(quilt);
  // La tête de lit : un cadre de noyer et son panneau
  panel(L, 1, 0, 26, 13, WALNUT, { round: 1 });
  L.rect(3, 2, 22, 9, mix(WALNUT.base, WALNUT.hi, 0.3));
  L.hline(3, 2, 22, WALNUT.shade);
  L.vline(3, 2, 9, WALNUT.shade);
  // Le matelas, dont on voit le drap
  panel(L, 0, 10, 28, 15, WHITE);
  // Les oreillers, gonflés
  for (const px of [2, 15]) {
    const P = layer(11, 6);
    panel(P, 0, 0, 11, 6, WHITE, { round: 1, top: 1 });
    P.hline(4, 4, 4, WHITE.shade);
    place(L, P, px, 6, { soft: true });
  }
  // Le drap rabattu sur la couette
  L.rect(0, 13, 28, 2, WHITE.hi);
  L.hline(0, 15, 28, q.deep);
  // La couette : le dessus, puis le pan qui retombe au pied du lit, plus sombre
  for (let j = 16; j <= 24; j++)
    for (let i = 0; i < 28; i++) {
      const stripe = i % 7 === 3 || i % 7 === 4;
      const front = j >= 21;
      let c = front ? (stripe ? q.base : q.shade) : stripe ? q.hi : q.base;
      if (j === 16 && !stripe) c = mix(q.base, q.hi, 0.5);
      if (j === 24) c = stripe ? q.shade : q.deep;
      if (i === 27) c = mix(c, q.deep, 0.4);
      L.set(i, j, c);
    }
  L.hline(0, 21, 28, mix(q.shade, q.deep, 0.5));
  // Le sommier et ses pieds
  L.rect(1, 25, 26, 1, WALNUT.deep);
  L.rect(1, 25, 2, 2, WALNUT.base);
  L.rect(25, 25, 2, 2, WALNUT.base);
  place(cv, L, x - 1, y, { shadow: true });
}

/** Une table de chevet à deux tiroirs (9 × 10), sa lampe dessus. */
export function nightstand(cv: Canvas, x: number, y: number) {
  const L = layer(9, 10);
  panel(L, 0, 0, 9, 8, OAK, { top: 1 });
  L.hline(1, 4, 7, OAK.deep);
  for (const ky of [2, 6]) {
    L.set(4, ky, GOLD);
    L.set(4, ky + 1, ky === 2 ? OAK.deep : OAK.shade);
  }
  L.rect(0, 8, 2, 2, OAK.shade);
  L.rect(7, 8, 2, 2, OAK.shade);
  place(cv, L, x, y, { shadow: true });
  tableLamp(cv, x + 2, y - 6);
}

/* ---------- Salon ---------- */

/** Un canapé deux places (32 × 18) : dossier, accoudoirs ronds, deux coussins d'assise, et deux coussins de couleur. */
export function sofa(cv: Canvas, x: number, y: number, c: C) {
  const f = ramp(c);
  const seat = ramp(mix(c, '#ffffff', 0.14));
  const L = layer(32, 18);
  // Le dossier, en deux coussins
  panel(L, 3, 0, 26, 12, f, { round: 2 });
  L.vline(16, 2, 8, f.deep);
  L.vline(15, 2, 8, mix(f.base, f.shade, 0.6));
  // L'assise
  for (const sx of [6, 16]) {
    const S = layer(10, 5);
    panel(S, 0, 0, 10, 5, seat, { round: 1, top: 1 });
    place(L, S, sx, 9, { soft: true });
  }
  L.rect(6, 15, 20, 1, f.shade);
  // Les accoudoirs, devant
  for (const ax of [0, 26]) {
    const A = layer(6, 12);
    panel(A, 0, 0, 6, 12, f, { round: 2, top: 1 });
    place(L, A, ax, 4, { soft: true });
  }
  // Les pieds
  L.rect(2, 16, 2, 2, WALNUT.base);
  L.rect(28, 16, 2, 2, WALNUT.base);
  place(cv, L, x, y, { shadow: true });
  cushion(cv, x + 7, y + 3, FABRIC.jaune);
  cushion(cv, x + 19, y + 3, FABRIC.corail);
}

/** Un fauteuil (16 × 14), de la même famille que le canapé ; `cushionColor` pour un coussin d'une autre couleur. */
export function armchair(cv: Canvas, x: number, y: number, c: C, cushionColor?: C) {
  const f = ramp(c);
  const seat = ramp(cushionColor ?? mix(c, '#ffffff', 0.14));
  const L = layer(16, 14);
  panel(L, 2, 0, 12, 9, f, { round: 2 });
  const S = layer(8, 4);
  panel(S, 0, 0, 8, 4, seat, { round: 1, top: 1 });
  place(L, S, 4, 7, { soft: true });
  L.rect(4, 11, 8, 1, f.shade);
  for (const ax of [0, 12]) {
    const A = layer(4, 9);
    panel(A, 0, 0, 4, 9, f, { round: 1, top: 1 });
    place(L, A, ax, 3, { soft: true });
  }
  L.rect(1, 12, 2, 2, WALNUT.base);
  L.rect(13, 12, 2, 2, WALNUT.base);
  place(cv, L, x, y, { shadow: true });
}

/** Une table basse (18 × 7) : un plateau, quatre pieds, une tasse et un livre. */
export function coffeeTable(cv: Canvas, x: number, y: number) {
  const L = layer(18, 7);
  panel(L, 0, 0, 18, 3, OAK, { top: 1 });
  for (const lx of [1, 15]) {
    L.rect(lx, 3, 2, 4, OAK.base);
    L.vline(lx + 1, 3, 4, OAK.shade);
  }
  L.hline(3, 5, 12, OAK.shade);
  place(cv, L, x, y, { shadow: true });
  mug(cv, x + 4, y - 2);
  // Un livre posé à plat
  place(cv, stamp(['aaaaa', 'wwwwb'], { a: FABRIC.bleu, b: mix(FABRIC.bleu, '#2a1c55', 0.4), w: '#f6f1e3' }), x + 10, y - 2, { soft: true });
}

const BOOKS: C[] = ['#e05252', '#f2994a', '#ffd76a', '#5cbf6a', '#6c8cd5', '#a78bdb', '#ff8fab', '#f3ead8', '#3fa7a0'];

/** Une bibliothèque : des livres de toutes tailles, quelques-uns penchés, et un bibelot. */
export function bookshelf(cv: Canvas, x: number, y: number, w: number, h: number, rand: () => number) {
  const L = layer(w, h);
  panel(L, 0, 0, w, h, WALNUT);
  L.rect(1, 1, w - 2, h - 2, WALNUT.deep);
  let shelfNo = 0;
  for (let top = 1; top + 5 <= h - 2; top += 6, shelfNo++) {
    const board = top + 5;
    L.hline(1, board, w - 2, mix(WALNUT.base, WALNUT.hi, 0.4));
    let bx = 1;
    // Sur une étagère sur deux, un bibelot au bout : une petite plante ou un cadre
    const trinket = shelfNo % 2 === 1;
    const end = w - 1 - (trinket ? 4 : 0);
    while (bx < end) {
      const bw = rand() < 0.35 ? 2 : 1;
      if (bx + bw > end) break;
      if (rand() < 0.12) {
        bx += 1;
        continue;
      }
      const bh = 3 + Math.floor(rand() * 3);
      const c = BOOKS[Math.floor(rand() * BOOKS.length)];
      L.rect(bx, board - bh, bw, bh, c);
      L.hline(bx, board - bh, bw, mix(c, '#fff6dc', 0.45));
      if (bw === 2) L.vline(bx + 1, board - bh + 1, bh - 1, mix(c, '#2a1c55', 0.3));
      bx += bw;
    }
    if (trinket) L.sprite(['.g.', 'ggh', '.t.'], w - 4, board - 3, { g: LEAF.g, h: LEAF.h, t: CLAY.base });
  }
  place(cv, L, x, y, { shadow: true });
}

/** Un arbre à chat (14 × 21) : un socle, deux poteaux en corde, une niche avec son trou rond, un plateau tout en haut. */
export function catTree(cv: Canvas, x: number, y: number) {
  const rope = ramp('#d2ad7a');
  const L = layer(14, 21);
  const post = (px: number, top: number, n: number) => {
    for (let j = 0; j < n; j++) {
      L.set(px, top + j, j % 2 ? rope.base : rope.hi);
      L.set(px + 1, top + j, j % 2 ? rope.shade : rope.base);
    }
  };
  // Le poteau du haut et son plateau
  post(9, 3, 3);
  panel(L, 5, 0, 9, 3, CREAM, { top: 1, round: 1 });
  // La niche
  panel(L, 1, 6, 12, 7, CREAM, { top: 1 });
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) if (!((i === 0 || i === 3) && j === 0)) L.set(4 + i, 9 + j, '#4a3b3f');
  // Les deux poteaux du bas, le socle
  post(2, 13, 5);
  post(10, 13, 5);
  panel(L, 0, 18, 14, 3, CREAM, { top: 1 });
  place(cv, L, x, y, { shadow: true });
  // Le pompon qui pend du plateau
  cv.vline(x + 6, y + 3, 2, lineOf(CREAM.base));
  cv.set(x + 6, y + 5, '#ff8fab');
}

/* ---------- Chaises et tables ---------- */

/** Une chaise vue de profil (6 × 11) : `flip` la tourne vers la gauche. Dossier, assise épaisse, deux pieds. */
export function chairSide(cv: Canvas, x: number, y: number, flip = false, r: Ramp = OAK) {
  const rows = ['w.....', 'w.....', 'ww....', 'w.....', 'ww....', 'WWWWWW', 'vvvvvv', 'w....w', 'w....w', 'w....w', 'v....v'];
  const pal = { W: r.hi, w: r.base, v: r.shade };
  place(cv, stamp(flip ? rows.map((l) => [...l].reverse().join('')) : rows, pal), x, y, { shadow: true });
}

/** Le dossier d'une chaise rangée derrière une table (7 × h) : deux montants et des barreaux. */
export function chairBack(cv: Canvas, x: number, y: number, h = 8, r: Ramp = OAK) {
  const L = layer(7, h);
  L.rect(0, 0, 7, 2, r.base);
  L.hline(0, 0, 7, r.hi);
  for (const px of [0, 6]) L.vline(px, 1, h - 1, r.base);
  L.vline(6, 2, h - 2, r.shade);
  for (let j = 3; j < h - 1; j += 2) L.hline(1, j, 5, r.shade);
  place(cv, L, x, y);
}

/** Une table à manger (w × 10) : un plateau épais et quatre pieds, dont on voit les deux de devant. */
export function table(cv: Canvas, x: number, y: number, w = 20, r: Ramp = OAK) {
  const L = layer(w, 10);
  panel(L, 0, 0, w, 4, r, { top: 2 });
  for (const lx of [1, w - 3]) {
    L.rect(lx, 4, 2, 6, r.base);
    L.vline(lx + 1, 4, 6, r.shade);
  }
  place(cv, L, x, y, { shadow: true });
}

/** Une corbeille de fruits (5 × 4). */
export function fruitBowl(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.rgy.', 'rrgyy', 'wwwww', '.www.'], { r: '#e05252', g: '#8fd16a', y: GOLD, w: WHITE.base }), x, y, { soft: true });
}

/* ---------- Cuisine ---------- */

/** Un frigo à deux portes (13 × 29) : congélateur en haut, poignées, aimants et un mot. */
export function fridge(cv: Canvas, x: number, y: number) {
  const body = ramp('#eceff5');
  const L = layer(13, 29);
  panel(L, 0, 0, 13, 28, body, { round: 1 });
  L.hline(1, 10, 11, body.deep);
  L.hline(1, 11, 11, body.hi);
  // Les poignées, du côté de la charnière opposée
  L.vline(2, 4, 5, STEEL.shade);
  L.vline(2, 13, 8, STEEL.shade);
  L.vline(3, 4, 5, STEEL.hi);
  L.vline(3, 13, 8, STEEL.hi);
  // Aimants, et un mot tenu par un aimant
  L.set(7, 3, '#e05252');
  L.set(9, 6, GOLD);
  L.rect(7, 15, 4, 4, '#fff6c8');
  L.hline(8, 17, 2, '#c9b46a');
  L.set(8, 15, '#6c8cd5');
  L.set(10, 22, '#5cbf6a');
  // Les pieds
  L.rect(1, 28, 2, 1, DARK.base);
  L.rect(10, 28, 2, 1, DARK.base);
  place(cv, L, x, y, { shadow: true });
}

/** Une casserole rouge et son couvercle (6 × 4). */
export function pot(cv: Canvas, x: number, y: number, c: C = '#e05252') {
  const r = ramp(c);
  place(cv, stamp(['..mm..', '.RRRr.', 'nRrrsn', '.rrrs.'], { m: STEEL.shade, n: DARK.base, R: r.hi, r: r.base, s: r.shade }), x, y, { soft: true });
}

/**
 * Le linéaire de cuisine (de x = 2 à 45) : évier et son robinet, plaques et four, placards vert d'eau,
 * une hotte au-dessus des plaques et un placard haut.
 */
export function kitchenRun(cv: Canvas) {
  const door = ramp('#a9dcc4');
  const stone = ramp('#dcd6c8');
  // La hotte : un conduit et sa jupe
  const H = layer(14, 8);
  panel(H, 4, 0, 6, 4, STEEL);
  for (let j = 0; j < 4; j++) {
    const half = 4 + j;
    for (let i = 7 - half; i < 7 + half; i++) H.set(i, 4 + j, j === 0 ? STEEL.hi : j === 3 ? STEEL.shade : STEEL.base);
  }
  H.hline(2, 7, 10, DARK.base);
  place(cv, H, 23, 1);
  // Le placard du haut, à deux portes
  const U = layer(9, 8);
  panel(U, 0, 0, 9, 8, WHITE, { top: 1 });
  U.vline(4, 1, 6, WHITE.deep);
  U.set(3, 5, STEEL.shade);
  U.set(5, 5, STEEL.shade);
  place(cv, U, 38, 1);
  // Les meubles bas : quatre façades, la troisième est le four
  const B = layer(44, 16);
  for (let i = 0; i < 4; i++) {
    if (i === 2) continue;
    const D = layer(9, 11);
    panel(D, 0, 0, 9, 11, door, { top: 1 });
    D.hline(3, 2, 3, STEEL.shade);
    place(B, D, 1 + i * 11, 4, { soft: true });
  }
  B.rect(0, 15, 44, 1, DARK.base);
  for (let j = 3; j < 15; j++) for (let i = 0; i < 44; i++) if (!B.get(i, j)) B.set(i, j, door.shade);
  // Le four : un bandeau de boutons, une barre, une vitre où l'on voit rougeoyer
  const O = layer(11, 12);
  panel(O, 0, 0, 11, 12, STEEL, { top: 1 });
  for (const kx of [2, 4, 6, 8]) O.set(kx, 2, DARK.base);
  O.hline(2, 4, 7, WHITE.hi);
  O.rect(2, 6, 7, 5, DARK.deep);
  O.hline(3, 9, 5, '#ff9a4d');
  O.hline(4, 8, 3, '#ffd27a');
  place(B, O, 22, 3, { soft: true });
  // Le plan de travail, par-dessus
  panel(B, 0, 0, 44, 3, stone, { top: 2 });
  // L'évier : une cuve sombre dans le plan, et les plaques noires
  B.rect(4, 0, 10, 2, STEEL.deep);
  B.hline(5, 1, 8, STEEL.shade);
  B.rect(22, 0, 12, 2, DARK.deep);
  for (const rx of [24, 30]) {
    B.hline(rx, 0, 3, '#ff6b6b');
    B.set(rx + 1, 1, '#b03a44');
  }
  place(cv, B, 2, 14, { shadow: true });
  // Le robinet en col de cygne
  place(cv, stamp(['.mm.', 'm..m', 'm..N', 'm...'], { m: STEEL.hi, N: STEEL.shade }), 9, 10);
  pot(cv, 25, 10);
}

/* ---------- Salle de bains ---------- */

const WATER = '#8fd3f7';
const WATER_HI = '#d5f1ff';

/** Un rideau de douche (7 × h) : des plis, des anneaux sur la tringle. */
export function showerCurtain(cv: Canvas, x: number, y: number, h: number, c: C = '#8fc9f2') {
  const r = ramp(c);
  const L = layer(7, h);
  const fold = [r.hi, r.base, r.base, r.shade, r.hi, r.base, r.shade];
  for (let j = 0; j < h; j++) for (let i = 0; i < 7; i++) if (!(j === h - 1 && i % 3 === 0)) L.set(i, j, fold[i]);
  place(cv, L, x, y);
  for (const rx of [x, x + 3, x + 6]) cv.set(rx, y - 1, STEEL.deep);
}

/** Une baignoire sur pieds (30 × 12) : un rebord épais, l'eau qu'on devine, un ventre arrondi, des pieds en laiton. */
export function bathtub(cv: Canvas, x: number, y: number) {
  const L = layer(30, 12);
  panel(L, 1, 2, 28, 8, WHITE, { round: 2 });
  L.hline(4, 8, 22, WHITE.shade);
  panel(L, 0, 0, 30, 3, WHITE, { top: 1, round: 1 });
  L.rect(3, 1, 24, 1, WATER);
  L.rect(5, 1, 4, 1, WATER_HI);
  L.rect(18, 1, 2, 1, WATER_HI);
  for (const fx of [3, 24]) {
    L.rect(fx, 10, 3, 2, BRASS);
    L.set(fx, 10, GOLD);
  }
  place(cv, L, x, y, { shadow: true });
  // Le robinet, au bout
  place(cv, stamp(['mm.', 'mNm', '.m.'], { m: STEEL.hi, N: STEEL.shade }), x + 24, y - 3, { soft: true });
}

/** Un lavabo sur colonne (13 × 19, robinet compris) : la vasque, le pied, et un miroir au-dessus si on veut. */
export function sink(cv: Canvas, x: number, y: number) {
  const rows = [
    '.....mm......',
    '.....mN......',
    '1111111111111',
    '12cccCcccc231',
    '.122222222333',
    '..1222222233.',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '....12223....',
    '...1222233...',
    '...1222233...',
  ];
  place(cv, stamp(rows, { 1: WHITE.hi, 2: WHITE.base, 3: WHITE.shade, c: WATER, C: WATER_HI, m: STEEL.hi, N: STEEL.shade }), x, y, { shadow: true });
}

/** Un miroir (w × h) : un cadre, un reflet en diagonale. */
export function mirror(cv: Canvas, x: number, y: number, w: number, h: number, frame: Ramp = STEEL) {
  const L = layer(w, h);
  panel(L, 0, 0, w, h, frame);
  for (let j = 1; j < h - 1; j++)
    for (let i = 1; i < w - 1; i++) {
      const d = i + j;
      L.set(i, j, d === 4 || d === 5 || d === 8 ? '#f0fbff' : j > h / 2 ? '#a9d8f2' : '#c2e6fa');
    }
  place(cv, L, x, y);
}

/** Une serviette pliée sur sa barre (10 × 12) : deux rayures, le pan de derrière qui dépasse. */
export function towel(cv: Canvas, x: number, y: number, c: C) {
  const r = ramp(c);
  cv.hline(x, y, 10, STEEL.shade);
  cv.set(x, y + 1, STEEL.deep);
  cv.set(x + 9, y + 1, STEEL.deep);
  const L = layer(8, 11);
  L.rect(1, 0, 7, 8, r.shade);
  panel(L, 0, 0, 7, 11, r, { top: 1 });
  L.hline(0, 7, 7, WHITE.hi);
  L.hline(0, 9, 7, WHITE.hi);
  place(cv, L, x + 1, y);
}

/** Des toilettes vues de face (14 × 22) : le réservoir et son bouton, l'abattant ovale, la cuvette. */
export function toilet(cv: Canvas, x: number, y: number) {
  const rows = [
    '.111111111111.',
    '.122222222223.',
    '.12222mm22223.',
    '.122222222223.',
    '.122222222223.',
    '.122222222223.',
    '.122222222223.',
    '.123333333333.',
    '..1111111111..',
    '11111111111111',
    '12444444444423',
    '12455555555423',
    '.124444444423.',
    '.122222222223.',
    '..1222222223..',
    '..1222222223..',
    '...12222223...',
    '...12222223...',
    '...12222223...',
    '..1222222223..',
    '..1222222223..',
    '..1333333333..',
  ];
  place(cv, stamp(rows, { 1: WHITE.hi, 2: WHITE.base, 3: WHITE.shade, 4: mix(WHITE.base, WHITE.shade, 0.7), 5: WHITE.deep, m: STEEL.shade }), x, y, { shadow: true });
}

/** Le rouleau de papier sur son support (6 × 6). */
export function paperRoll(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['mmmmm.', '.1111.', '111122', '.11122', '...12.', '...12.'], { m: STEEL.shade, 1: '#ffffff', 2: WHITE.shade }), x, y);
}

/** La brosse dans son pot (3 × 8). */
export function toiletBrush(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.m.', '.m.', '.m.', '.m.', '111', '122', '122', '122'], { m: STEEL.shade, 1: WHITE.hi, 2: WHITE.base }), x, y, { shadow: true });
}

/** Une poubelle à pédale (6 × 8). */
export function bin(cv: Canvas, x: number, y: number, r: Ramp = STEEL) {
  const L = layer(6, 8);
  panel(L, 0, 0, 6, 2, r, { top: 1 });
  panel(L, 0, 2, 6, 6, r);
  L.hline(2, 0, 2, r.deep);
  place(cv, L, x, y, { shadow: true });
}

/* ---------- Bureau ---------- */

/** Un écran sur son pied (18 × 15) : des lignes de code de trois couleurs. */
export function monitor(cv: Canvas, x: number, y: number) {
  const L = layer(18, 15);
  panel(L, 0, 0, 18, 12, DARK, { round: 1 });
  L.rect(1, 1, 16, 10, '#23263d');
  const lines: [number, number, C][] = [[2, 6, '#7fd4ff'], [3, 9, '#8fd16a'], [3, 5, GOLD], [2, 10, '#7fd4ff'], [3, 7, '#ff8fab'], [2, 4, '#8fd16a']];
  lines.forEach(([ix, n, c], j) => L.hline(ix, 2 + Math.floor(j * 1.5), n, c));
  L.rect(7, 12, 4, 2, DARK.shade);
  L.rect(5, 14, 8, 1, DARK.base);
  place(cv, L, x, y);
  cv.lights.push({ x: x + 9, y: y + 6, r: 18, color: '#bfe9ff', strength: 0.35 });
}

/** Une lampe de bureau (5 × 7) : l'abat-jour penché, le bras, le socle. */
export function deskLamp(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.YYY.', 'YYyyo', 'Yyyo.', '..m..', '.m...', '.m...', 'mmm..'], { Y: '#fff0a8', y: GOLD, o: BRASS, m: STEEL.shade }), x, y);
  cv.lights.push({ x: x + 1, y: y + 3, r: 9, color: '#ffd27a', strength: 0.4 });
}

/** Un bureau (w × 16) : un plateau, un pied à gauche, un caisson à trois tiroirs à droite. */
export function desk(cv: Canvas, x: number, y: number, w = 34, r: Ramp = OAK) {
  const L = layer(w, 16);
  panel(L, 0, 0, w, 3, r, { top: 1 });
  panel(L, 1, 3, 3, 13, r);
  const U = layer(10, 13);
  panel(U, 0, 0, 10, 13, r);
  for (const dy of [0, 4, 8]) {
    U.hline(1, dy + 4, 8, r.deep);
    U.rect(4, dy + 2, 2, 1, BRASS);
  }
  place(L, U, w - 11, 3, { soft: true });
  place(cv, L, x, y, { shadow: true });
}

/** Une chaise de bureau vue de dos (12 × 17) : dossier arrondi, accoudoirs, pied en étoile sur roulettes. */
export function officeChair(cv: Canvas, x: number, y: number, c: C) {
  const f = ramp(c);
  const L = layer(12, 17);
  panel(L, 1, 0, 10, 9, f, { round: 2 });
  L.hline(3, 6, 6, f.shade);
  L.rect(0, 9, 12, 2, f.shade);
  L.hline(0, 9, 12, f.base);
  for (const ax of [0, 11]) L.vline(ax, 5, 4, DARK.base);
  L.rect(5, 11, 2, 3, STEEL.shade);
  L.hline(1, 14, 10, DARK.base);
  for (const wx of [1, 5, 6, 10]) L.set(wx, 15, DARK.deep);
  place(cv, L, x, y, { shadow: true });
}

/* ---------- Lumières, animaux ---------- */

/** Un lampadaire (7 × 18) : abat-jour, tige, socle. */
export function floorLamp(cv: Canvas, x: number, y: number) {
  const rows = ['.YYYYY.', 'YYYyyyo', 'YYyyyyo', 'YYyyyoo', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '...m...', '..mmm..', '.mnnnn.'];
  place(cv, stamp(rows, { Y: '#fff0a8', y: GOLD, o: BRASS, m: STEEL.base, n: STEEL.shade }), x, y, { shadow: true });
  cv.lights.push({ x: x + 3, y: y + 2, r: 16, color: '#ffd27a', strength: 0.5 });
}

/** Les deux gamelles : les croquettes et l'eau (6 × 3 chacune). */
export function petBowls(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.kkkk.', 'RrrrrS', '.rrrS.'], { k: '#a8713f', R: '#ff8a8a', r: '#e05252', S: '#b03a44' }), x, y, { soft: true });
  place(cv, stamp(['.wwWw.', 'BbbbbS', '.bbbS.'], { w: WATER, W: WATER_HI, B: '#9db8ef', b: '#6c8cd5', S: '#4a63a8' }), x + 8, y, { soft: true });
}

/* ---------- Cabinet, terrasse ---------- */

/** Une petite table (w × 7) : un plateau et deux pieds fins. */
export function sideTable(cv: Canvas, x: number, y: number, w = 12, r: Ramp = OAK) {
  const L = layer(w, 7);
  panel(L, 0, 0, w, 3, r, { top: 1 });
  L.vline(1, 3, 4, r.base);
  L.vline(w - 2, 3, 4, r.shade);
  place(cv, L, x, y, { shadow: true });
}

/** Une boîte de mouchoirs (5 × 4), un mouchoir qui dépasse. */
export function tissueBox(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['..1..', '.111.', 'aaaaa', 'abbbb'], { 1: '#ffffff', a: '#9db8ef', b: '#6c8cd5' }), x, y, { soft: true });
}

/** Un guéridon de bistrot (10 × 9) : un plateau rond sur un pied central. */
export function bistroTable(cv: Canvas, x: number, y: number, r: Ramp = WHITE) {
  const rows = ['.11111111.', '1222222223', '.33333333.', '....mn....', '....mn....', '....mn....', '....mn....', '...mmnn...', '.mmm..nnn.'];
  place(cv, stamp(rows, { 1: r.hi, 2: r.base, 3: r.shade, m: STEEL.base, n: STEEL.shade }), x, y, { shadow: true });
}

/** Un verre de jus et sa paille (2 × 4). */
export function glass(cv: Canvas, x: number, y: number, c: C = '#ffb84d') {
  place(cv, stamp(['.r', 'cc', 'jj', 'jj'], { r: '#e05252', c: '#eaf7ff', j: c }), x, y, { soft: true });
}

/* ---------- Entrée ---------- */

/** Une porte à deux panneaux (w × h), sa poignée en laiton. */
export function door(cv: Canvas, x: number, y: number, w: number, h: number, c: C = '#a8713f') {
  const r = ramp(c);
  const L = layer(w, h);
  panel(L, 0, 0, w, h, r);
  const ph = Math.floor((h - 5) / 2);
  for (const py of [2, 3 + ph]) {
    L.rect(2, py, w - 4, ph, mix(r.base, r.shade, 0.35));
    L.hline(2, py, w - 4, r.deep);
    L.vline(2, py, ph, r.deep);
    L.hline(3, py + ph - 1, w - 5, r.hi);
  }
  L.rect(w - 3, Math.floor(h / 2), 2, 2, GOLD);
  L.set(w - 3, Math.floor(h / 2) + 1, BRASS);
  place(cv, L, x, y);
}

/** Un manteau sur son cintre (7 × 11) : le col, les épaules, les manches. */
export function coat(cv: Canvas, x: number, y: number, c: C) {
  const r = ramp(c);
  const rows = ['...m...', '..AaA..', '.AAaAA.', 'AAAaAAb', 'AaAaAab', 'AaAaAab', 'AaAaAab', '.aAaAb.', '.AAaAb.', '.AAaAb.', '.aaabb.'];
  place(cv, stamp(rows, { m: STEEL.deep, A: r.base, a: r.shade, b: r.deep }), x, y);
}

/** Un meuble à chaussures (14 × 8), deux paires posées dessus. */
export function shoeCabinet(cv: Canvas, x: number, y: number) {
  const L = layer(14, 8);
  panel(L, 0, 0, 14, 8, OAK, { top: 1 });
  L.hline(1, 4, 12, OAK.deep);
  L.rect(5, 2, 4, 1, BRASS);
  L.rect(5, 6, 4, 1, BRASS);
  place(cv, L, x, y, { shadow: true });
  place(cv, stamp(['rr..', 'rrrr', 'wwww'], { r: '#e05252', w: '#ffffff' }), x + 1, y - 3, { soft: true });
  place(cv, stamp(['zz..', 'zz..', 'zzzz'], { z: DARK.base }), x + 8, y - 3, { soft: true });
}

/** Un porte-parapluies (5 × 13) : un parapluie rouge fermé, la poignée en crosse. */
export function umbrellaStand(cv: Canvas, x: number, y: number) {
  const rows = ['.rr..', 'r....', 'r....', '.r...', '.r...', '.Rr..', '.Rr..', 'ZZZZZ', 'Zzzzz', 'Zzzzz', 'Zzzzz', 'Zzzzz', 'Zzzzz'];
  place(cv, stamp(rows, { r: '#b03a44', R: '#e05252', Z: DARK.hi, z: DARK.base }), x, y, { shadow: true });
}

/** Une console (w × 13) : un plateau, un tiroir, des pieds fins. */
export function consoleTable(cv: Canvas, x: number, y: number, w = 14, r: Ramp = OAK) {
  const L = layer(w, 13);
  panel(L, 0, 0, w, 5, r, { top: 1 });
  L.rect(Math.floor(w / 2) - 1, 3, 2, 1, BRASS);
  L.vline(1, 5, 8, r.base);
  L.vline(w - 2, 5, 8, r.shade);
  place(cv, L, x, y, { shadow: true });
}

/* ---------- Rangement, buanderie ---------- */

/** Une boîte de rangement (w × h) : un couvercle plus clair, une étiquette. */
export function storageBox(cv: Canvas, x: number, y: number, w: number, h: number, c: C) {
  const r = ramp(c);
  const L = layer(w, h);
  panel(L, 0, 0, w, h, r, { top: 1 });
  L.hline(0, 1, w, r.shade);
  if (h >= 4 && w >= 5) L.rect(Math.floor(w / 2) - 1, 2, 2, 1, '#ffffff');
  place(cv, L, x, y, { soft: true });
}

/** Une armoire métallique à deux portes (16 × 20) : des ouïes en haut, deux poignées. */
export function locker(cv: Canvas, x: number, y: number) {
  const r = ramp('#c3cadb');
  const L = layer(16, 20);
  panel(L, 0, 0, 16, 19, r, { top: 1 });
  L.vline(8, 1, 18, r.deep);
  L.vline(7, 1, 18, mix(r.base, r.shade, 0.5));
  for (const vx of [2, 10]) for (const vy of [3, 5]) L.hline(vx, vy, 4, r.deep);
  L.rect(6, 9, 1, 3, DARK.base);
  L.rect(10, 9, 1, 3, DARK.base);
  L.rect(1, 19, 2, 1, DARK.base);
  L.rect(13, 19, 2, 1, DARK.base);
  place(cv, L, x, y, { shadow: true });
}

/** Un panier en osier (w × h), tressé. */
export function basket(cv: Canvas, x: number, y: number, w = 10, h = 8) {
  const r = ramp('#d6a56a');
  const L = layer(w, h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (!(j === h - 1 && (i === 0 || i === w - 1))) L.set(i, j, j === 0 ? r.hi : (i + (j % 2) * 2) % 4 < 2 ? r.base : r.shade);
  L.hline(0, 1, w, r.deep);
  place(cv, L, x, y, { shadow: true });
}

/** Un balai appuyé au mur (5 × h) : le manche, la brosse en paille. */
export function broom(cv: Canvas, x: number, y: number, h = 22) {
  // Un balai de paille posé contre le mur : manche en bois, ligature rouge, paille en éventail rayée
  const L = layer(8, h);
  const top = h - 9;
  L.vline(3, 0, top, OAK.base);
  L.vline(4, 0, top, OAK.shade);
  L.set(3, 0, OAK.hi);
  const straw = ramp('#f2c14e');
  const rows = [
    '..aRRa..',
    '..arra..',
    '..HYYy..',
    '.HYyYyb.',
    '.HyYyYyb',
    'HYyYyYyb',
    'HyYyYyYb',
    'YyYyYyYb',
    'y.y.y.yb',
  ];
  const pal: Record<string, string> = { R: '#e05252', r: '#a8343f', a: '#7a2530', H: straw.hi, Y: straw.base, y: BRASS, b: straw.shade };
  rows.forEach((row, j) => [...row].forEach((c, i) => { if (c !== '.') L.set(i, top + j, pal[c]); }));
  place(cv, L, x - 1, y, { shadow: true });
}

/** Un seau (7 × 7) et son anse. */
export function bucket(cv: Canvas, x: number, y: number, c: C = '#6c8cd5') {
  const r = ramp(c);
  const rows = ['.mmmmm.', 'm.....m', 'AAAAAAA', 'aWWWWWb', '.aaaab.', '.aaaab.', '..aab..'];
  place(cv, stamp(rows, { m: STEEL.shade, A: r.hi, a: r.base, b: r.shade, W: WATER }), x, y, { shadow: true });
}

/** Un lave-linge ou un sèche-linge (16 × 20) : le bandeau, les boutons, le hublot. */
export function washer(cv: Canvas, x: number, y: number, drum: C) {
  const L = layer(16, 20);
  panel(L, 0, 0, 16, 19, WHITE, { top: 1 });
  L.hline(1, 4, 14, WHITE.shade);
  L.rect(2, 2, 4, 1, STEEL.shade);
  L.set(11, 2, '#8fd16a');
  L.set(13, 2, DARK.base);
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
    const d = i * i + j * j;
    if (d <= 28) L.set(8 + i, 11 + j, d >= 19 ? STEEL.shade : d >= 13 ? STEEL.hi : i + j < -3 ? mix(drum, '#ffffff', 0.45) : drum);
  }
  L.rect(1, 19, 2, 1, DARK.base);
  L.rect(13, 19, 2, 1, DARK.base);
  place(cv, L, x, y, { shadow: true });
}

/** Un carton (w × h) : du ruban adhésif, les rabats. */
export function carton(cv: Canvas, x: number, y: number, w: number, h: number, c: C = '#d6a56a') {
  const r = ramp(c);
  const L = layer(w, h);
  panel(L, 0, 0, w, h, r, { top: 1 });
  L.vline(Math.floor(w / 2), 0, Math.min(h, 4), '#f1e3cf');
  L.hline(0, 1, w, r.shade);
  place(cv, L, x, y, { shadow: true });
}

/* ---------- Salle à manger, chambres ---------- */

/** Un buffet à deux portes (w × h) sur pieds. */
export function sideboard(cv: Canvas, x: number, y: number, w = 16, h = 11, r: Ramp = WALNUT) {
  const L = layer(w, h);
  panel(L, 0, 0, w, h - 1, r, { top: 1 });
  const half = Math.floor(w / 2);
  for (const dx of [1, half]) {
    L.rect(dx + 1, 3, half - 3, h - 6, mix(r.base, r.hi, 0.25));
    L.hline(dx + 1, 3, half - 3, r.deep);
    L.vline(dx + 1, 3, h - 6, r.deep);
  }
  L.set(half - 1, Math.floor(h / 2), GOLD);
  L.set(half + 1, Math.floor(h / 2), GOLD);
  L.rect(1, h - 1, 2, 1, r.deep);
  L.rect(w - 3, h - 1, 2, 1, r.deep);
  place(cv, L, x, y, { shadow: true });
}

/** Un bouquet dans son vase (5 × 7). */
export function vase(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.r.y.', 'rgryg', '.ggg.', '..g..', '.bBb.', '.bBb.', '.bbb.'], { r: '#e05252', y: GOLD, g: LEAF.h, b: '#7fc4ee', B: '#c9ecff' }), x, y, { soft: true });
}

/** Un pouf (12 × 6), capitonné. */
export function pouf(cv: Canvas, x: number, y: number, c: C) {
  const r = ramp(c);
  const L = layer(12, 6);
  panel(L, 0, 0, 12, 6, r, { round: 1, top: 1 });
  for (const bx of [3, 6, 9]) L.set(bx, 3, r.deep);
  place(cv, L, x, y, { shadow: true });
}

/** Une valise debout (9 × 10) : la poignée, deux sangles. */
export function suitcase(cv: Canvas, x: number, y: number, c: C) {
  const r = ramp(c);
  const L = layer(9, 10);
  L.rect(3, 0, 3, 1, DARK.base);
  L.set(3, 1, DARK.base);
  L.set(5, 1, DARK.base);
  panel(L, 0, 2, 9, 8, r, { round: 1 });
  L.vline(2, 3, 6, r.deep);
  L.vline(6, 3, 6, r.deep);
  place(cv, L, x, y, { shadow: true });
}

/** Un coffre à jouets (13 × 8), un ballon qui dépasse. */
export function toyChest(cv: Canvas, x: number, y: number, c: C) {
  const r = ramp(c);
  const L = layer(13, 8);
  panel(L, 0, 0, 13, 3, r, { top: 1 });
  panel(L, 0, 3, 13, 5, r);
  L.hline(0, 3, 13, r.deep);
  L.rect(6, 4, 1, 2, GOLD);
  place(cv, L, x, y, { shadow: true });
  place(cv, stamp(['.rw.', 'rwrr', '.rr.'], { r: '#e05252', w: '#ffffff' }), x + 3, y - 3, { soft: true });
}

/** Une malle (17 × 9) : le couvercle bombé, les ferrures, la serrure. */
export function trunk(cv: Canvas, x: number, y: number) {
  const L = layer(17, 9);
  panel(L, 0, 0, 17, 9, WALNUT, { round: 1, top: 1 });
  L.hline(1, 3, 15, WALNUT.deep);
  for (const bx of [3, 13]) L.vline(bx, 0, 9, BRASS);
  L.rect(7, 3, 3, 3, GOLD);
  L.set(8, 4, WALNUT.deep);
  place(cv, L, x, y, { shadow: true });
}

/** Un mannequin de couture (5 × 10). */
export function mannequin(cv: Canvas, x: number, y: number) {
  const rows = ['.pPp.', 'pPppq', 'pPppq', '.ppq.', '.ppq.', 'pPppq', '..m..', '..m..', '..m..', '.mmm.'];
  place(cv, stamp(rows, { P: '#f6e0cc', p: '#e9c9b0', q: '#c9a48c', m: STEEL.shade }), x, y, { shadow: true });
}

/** Un tonneau (10 × 10), cerclé de fer. */
export function barrel(cv: Canvas, x: number, y: number) {
  const L = layer(10, 10);
  panel(L, 0, 0, 10, 10, WALNUT, { round: 1, top: 1 });
  for (const sx of [3, 6]) L.vline(sx, 1, 9, WALNUT.shade);
  L.hline(0, 2, 10, STEEL.shade);
  L.hline(0, 7, 10, STEEL.shade);
  place(cv, L, x, y, { shadow: true });
}

/* ---------- Animaux ---------- */

/** Un panier pour dormir (14 × 5) : un bourrelet, un coussin. */
export function petBed(cv: Canvas, x: number, y: number, c: C = FABRIC.bleu) {
  const r = ramp(c);
  const rows = ['.AAAAAAAAAAAA.', 'AaCCCCCCCCCCab', 'AaaccccccccaAb', 'aaaaaaaaaaaabb', '.abbbbbbbbbbb.'];
  place(cv, stamp(rows, { A: r.hi, a: r.base, b: r.shade, C: CREAM.hi, c: CREAM.base }), x, y, { shadow: true });
}

/** Un bac à litière (15 × 6) : le rebord, les grains, et la petite pelle à côté. */
export function litterBox(cv: Canvas, x: number, y: number, c: C = '#6c8cd5') {
  const r = ramp(c);
  const L = layer(15, 6);
  panel(L, 0, 0, 15, 6, r, { round: 1 });
  L.rect(1, 0, 13, 2, '#eadbb8');
  for (const gx of [2, 5, 9, 12]) L.set(gx, 1, '#cdb98f');
  for (const gx of [4, 7, 11]) L.set(gx, 0, '#f6ecd2');
  L.hline(0, 2, 15, r.hi);
  place(cv, L, x, y, { shadow: true });
}

/* ---------- Atelier, sport ---------- */

/** Un tabouret (7 × 8). */
export function stool(cv: Canvas, x: number, y: number, r: Ramp = OAK) {
  const L = layer(7, 8);
  panel(L, 0, 0, 7, 2, r, { top: 1 });
  L.vline(1, 2, 6, r.base);
  L.vline(5, 2, 6, r.shade);
  L.hline(2, 5, 3, r.shade);
  place(cv, L, x, y, { shadow: true });
}

/** Une guitare posée contre le mur (5 × 14). */
export function guitar(cv: Canvas, x: number, y: number) {
  const rows = ['.mm..', '.nn..', '..n..', '..n..', '..n..', '..n..', '..n..', '.BBb.', 'BBbbb', 'Bbkbd', 'BBbbd', 'Bbbbd', 'Bbbdd', '.bdd.'];
  place(cv, stamp(rows, { m: STEEL.shade, n: WALNUT.base, B: '#f4c27a', b: '#e8a04a', d: '#b8722c', k: '#3b2a2a' }), x, y, { shadow: true });
}

/** Un ballon de gym (11 × 11). */
export function gymBall(cv: Canvas, x: number, y: number, c: C = '#c27ba0') {
  const r = ramp(c);
  const L = layer(11, 11);
  for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) {
    const d = i * i + j * j;
    if (d <= 27) L.set(5 + i, 5 + j, i + j < -4 ? r.hi : i + j > 4 ? r.shade : r.base);
  }
  place(cv, L, x, y, { shadow: true });
}

/** Les tons d'une couleur, pour teindre un meuble. */
export const rampOf = ramp;

/** Un établi (w × 13) : un plateau épais, deux pieds massifs, une tablette. */
export function workbench(cv: Canvas, x: number, y: number, w: number) {
  const L = layer(w, 13);
  panel(L, 0, 0, w, 3, OAK, { top: 1 });
  panel(L, 1, 3, 3, 10, WALNUT);
  panel(L, w - 4, 3, 3, 10, WALNUT);
  L.rect(4, 8, w - 8, 2, WALNUT.base);
  L.hline(4, 8, w - 8, WALNUT.hi);
  place(cv, L, x, y, { shadow: true });
}

/** Un petit lit d'enfant (18 × 20) : tête de lit blanche, oreiller, couette bleue à étoiles, et un ours. */
export function kidBed(cv: Canvas, x: number, y: number) {
  const q = ramp('#7fc4ee');
  const L = layer(18, 20);
  panel(L, 1, 0, 16, 10, WHITE, { round: 2 });
  L.rect(4, 3, 10, 4, mix(WHITE.base, WHITE.shade, 0.5));
  panel(L, 0, 8, 18, 10, WHITE);
  const P = layer(8, 4);
  panel(P, 0, 0, 8, 4, WHITE, { round: 1, top: 1 });
  place(L, P, 2, 6, { soft: true });
  L.rect(0, 10, 18, 1, WHITE.hi);
  for (let j = 11; j <= 17; j++)
    for (let i = 0; i < 18; i++) {
      const star = (i * 5 + j * 3) % 11 === 0;
      const front = j >= 15;
      L.set(i, j, star ? GOLD : j === 11 ? q.hi : front ? (j === 17 ? q.deep : q.shade) : q.base);
    }
  L.rect(1, 18, 2, 2, STEEL.shade);
  L.rect(15, 18, 2, 2, STEEL.shade);
  place(cv, L, x, y, { shadow: true });
  // L'ours, assis contre l'oreiller
  place(cv, stamp(['b.b', 'bbb', 'bBb', 'bbb'], { b: '#a8713f', B: '#e8d3a8' }), x + 12, y + 5, { soft: true });
}

/** Un chapeau de paille (6 × 3), son ruban. */
export function hat(cv: Canvas, x: number, y: number) {
  place(cv, stamp(['.YYYy.', '.rrrr.', 'YYYYyy'], { Y: '#f0d9a0', y: '#d6b877', r: '#b03a44' }), x, y, { soft: true });
}

/** Un haltère (5 × 3) : deux poids, la barre. */
export function dumbbell(cv: Canvas, x: number, y: number, c: C) {
  const r = ramp(c);
  place(cv, stamp(['A...A', 'ammma', 'b...b'], { A: r.hi, a: r.base, b: r.shade, m: STEEL.hi }), x, y, { soft: true });
}

export type { Ramp };
export { oval };

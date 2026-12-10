/*
 * Pixel art des chats, sans React : chaque chat est une grille de caractères
 * (un caractère = un pixel) et une palette. Le visage de base est le même pour tous,
 * le pelage ajoute ses motifs, l'humeur change les yeux et la bouche, l'accessoire se pose par-dessus.
 */
import type { Accessory, Coat } from '../engine/types';

export type Palette = Record<string, string>;
export type Mood = 'normal' | 'ok' | 'todo' | 'urgent' | 'sleep';

/* Légende : K contour, F pelage, D ombre, P et Q taches, W blanc du museau, I intérieur des oreilles,
   E œil, S reflet, N nez, M bouche, B joues, H moustaches */
const HEAD = [
  '...KK..............KK...',
  '..KFFK............KFFK..',
  '..KFIFK..........KFIFK..',
  '..KFIIFK........KFIIFK..',
  '..KFIIFFKKKKKKKKFFIIFK..',
  '..KFFFFFFFFFFFFFFFFFFK..',
  '..KFFFFFFFFFFFFFFFFFFK..',
  '..KFFFSEFFFFFFFFSEFFFK..',
  '..KFFFEEFFFFFFFFEEFFFK..',
  'HHKFBBFFFFFNNFFFFFBBFKHH',
  '..KFFFFFFFMFFMFFFFFFFK..',
  'HHKFFFFFFFFMMFFFFFFFFKHH',
  '..KFFFFFFFFFFFFFFFFFFK..',
  '...KFFFFFFFFFFFFFFFFK...',
  '....KKFFFFFFFFFFFFKK....',
  '......KKKKKKKKKKKK......',
];
const WIDTH = 24;

type Cells = [number, number][];
/** Ajoute le symétrique gauche-droite de chaque case. */
const mirror = (cells: Cells): Cells => {
  const out: Cells = [];
  for (const [r, c] of cells) {
    out.push([r, c]);
    if (WIDTH - 1 - c !== c) out.push([r, WIDTH - 1 - c]);
  }
  return out;
};
const span = (r: number, from: number, to: number): Cells => {
  const out: Cells = [];
  for (let c = from; c <= to; c++) out.push([r, c]);
  return out;
};

/* ---------- Motifs de pelage ---------- */

const STRIPES = mirror([[5, 9], [6, 9], [5, 11], [6, 11], [7, 11], [10, 3], [10, 4], [12, 3], [12, 4], [2, 3], [1, 3]]);
const MUZZLE = [...span(9, 9, 14), ...span(10, 8, 15), ...span(11, 6, 17), ...span(12, 5, 18), ...span(13, 6, 17), ...span(14, 8, 15)];
const BLAZE = [...span(5, 11, 12), ...span(6, 11, 12), ...span(7, 10, 13), ...span(8, 10, 13)];
const EARS_OUT = mirror([[1, 3], [1, 4], [2, 3], [2, 5], [3, 3], [3, 6], [4, 3], [4, 6], [4, 7]]);
const MASK = [...span(8, 9, 14), ...span(9, 8, 15), ...span(10, 9, 14), ...span(11, 10, 13)];
const PATCH_LEFT = [...span(4, 3, 7), ...span(5, 3, 9), ...span(6, 3, 8), ...span(7, 3, 5), [1, 3], [1, 4], [2, 3], [3, 3]] as Cells;
const PATCH_RIGHT = [...span(5, 15, 20), ...span(6, 16, 20), ...span(7, 18, 20), ...span(12, 15, 18), ...span(13, 16, 18), [1, 19], [1, 20], [2, 20], [3, 20], [4, 18], [4, 20]] as Cells;
const MOTTLE = [[5, 4], [5, 5], [5, 13], [5, 14], [6, 5], [6, 15], [6, 16], [6, 17], [7, 9], [7, 10], [10, 4], [10, 5], [10, 17], [12, 7], [12, 8], [12, 17], [13, 12], [13, 13], [4, 18], [3, 20], [2, 20], [1, 19]] as Cells;
const SOFT_MUZZLE = [...span(10, 9, 14), ...span(11, 9, 14), ...span(12, 10, 13)];

interface CoatDef {
  label: string;
  /** Couleur des barres et des textes de la personne, lisible sur le fond sombre. */
  ui: string;
  pal: Palette;
  layers: { cells: Cells; ch: string }[];
}

const pal = (F: string, D: string, extra: Palette = {}): Palette => ({ F, D, I: '#FFB6C1', E: '#1A1626', W: '#F7F3FF', ...extra });

export const COATS: Record<Coat, CoatDef> = {
  roux: { label: 'Roux tigré', ui: '#F2994A', pal: pal('#F2994A', '#C96F23', { P: '#C96F23' }), layers: [{ cells: STRIPES, ch: 'P' }, { cells: SOFT_MUZZLE, ch: 'W' }] },
  blanc: { label: 'Blanc', ui: '#F1ECFF', pal: pal('#F4F0FF', '#CFC6EA'), layers: [] },
  noir: { label: 'Noir', ui: '#FFD34D', pal: pal('#3A3550', '#2A2640', { E: '#FFD34D', I: '#8A6A86' }), layers: [] },
  gris: { label: 'Gris tigré', ui: '#B9B2D6', pal: pal('#A7A2C2', '#7C7799', { P: '#7C7799' }), layers: [{ cells: STRIPES, ch: 'P' }] },
  smoking: { label: 'Smoking', ui: '#8FE0A0', pal: pal('#3A3550', '#2A2640', { E: '#8FE0A0', I: '#8A6A86' }), layers: [{ cells: MUZZLE, ch: 'W' }, { cells: BLAZE, ch: 'W' }] },
  calico: { label: 'Calico', ui: '#F6A65B', pal: pal('#F4F0FF', '#CFC6EA', { P: '#F2994A', Q: '#3A3550' }), layers: [{ cells: PATCH_LEFT, ch: 'P' }, { cells: PATCH_RIGHT, ch: 'Q' }] },
  siamois: { label: 'Siamois', ui: '#8CC8FF', pal: pal('#F3E4CC', '#D9C3A0', { P: '#6B4A3A', E: '#4FA8FF', I: '#C98F86' }), layers: [{ cells: EARS_OUT, ch: 'P' }, { cells: MASK, ch: 'P' }] },
  ecaille: { label: 'Écaille', ui: '#E59A4F', pal: pal('#3A3550', '#2A2640', { P: '#D9822B', E: '#FFC857', I: '#8A6A86' }), layers: [{ cells: MOTTLE, ch: 'P' }] },
  bleu: { label: 'Bleu russe', ui: '#9DB5E0', pal: pal('#8FA3C8', '#6F83A8', { E: '#7FD38A' }), layers: [] },
  creme: { label: 'Crème', ui: '#F7D9A8', pal: pal('#F7D9A8', '#DDB57A', { P: '#E3B577' }), layers: [{ cells: STRIPES, ch: 'P' }] },
  brun: { label: 'Chocolat', ui: '#D09A6A', pal: pal('#9A6A45', '#74492C', { P: '#74492C', E: '#FFC857' }), layers: [{ cells: SOFT_MUZZLE, ch: 'P' }] },
};

export const COAT_IDS = Object.keys(COATS) as Coat[];

/* ---------- Humeurs ---------- */

interface MoodDef {
  /** Cases des yeux et de la bouche : [ligne, colonne, caractère], côté gauche seulement (la droite est symétrique). */
  eyes: [number, number, string][];
  mouth: [number, number, string][];
}
const SMILE: MoodDef['mouth'] = [[10, 10, 'M'], [11, 11, 'M']];
const MOODS: Record<Mood, MoodDef> = {
  normal: { eyes: [[7, 6, 'S'], [7, 7, 'E'], [8, 6, 'E'], [8, 7, 'E']], mouth: SMILE },
  ok: { eyes: [[7, 7, 'E'], [8, 6, 'E'], [8, 8, 'E']], mouth: SMILE },
  todo: { eyes: [[7, 6, 'S'], [7, 7, 'E'], [8, 6, 'E'], [8, 7, 'E']], mouth: [[11, 10, 'M'], [11, 11, 'M']] },
  urgent: { eyes: [[7, 6, 'M'], [7, 7, 'M'], [8, 6, 'E'], [8, 7, 'E']], mouth: [[10, 11, 'M'], [11, 10, 'M']] },
  sleep: { eyes: [[8, 5, 'M'], [8, 6, 'M'], [8, 7, 'M']], mouth: [[11, 11, 'M']] },
};

/* ---------- Accessoires ---------- */

interface AccDef {
  label: string;
  pal: Palette;
  /** Cases dessinées par-dessus le chat : [ligne, colonne, caractère]. */
  cells: [number, number, string][];
}
const cellsOf = (rows: Record<number, [number, string][]>): [number, number, string][] =>
  Object.entries(rows).flatMap(([r, list]) => list.map(([c, ch]) => [Number(r), c, ch] as [number, number, string]));
const run = (from: number, to: number, ch: string): [number, string][] => Array.from({ length: to - from + 1 }, (_, i) => [from + i, ch]);

export const ACCESSORIES: Record<Accessory, AccDef> = {
  aucun: { label: 'Aucun', pal: {}, cells: [] },
  noeud: {
    label: 'Nœud',
    pal: { a: '#FF6B9A', b: '#C93D6E' },
    cells: cellsOf({ 2: [[15, 'a'], [20, 'a']], 3: [[15, 'a'], [16, 'a'], [19, 'a'], [20, 'a']], 4: [[15, 'a'], [16, 'a'], [17, 'b'], [18, 'b'], [19, 'a'], [20, 'a']], 5: [[15, 'a'], [16, 'a'], [19, 'a'], [20, 'a']], 6: [[15, 'a'], [20, 'a']] }),
  },
  lunettes: {
    label: 'Lunettes',
    pal: { g: '#3FC1C9' },
    cells: cellsOf({
      6: [...run(5, 8, 'g'), ...run(15, 18, 'g')],
      7: [[3, 'g'], [4, 'g'], [5, 'g'], [8, 'g'], ...run(9, 14, 'g'), [15, 'g'], [18, 'g'], [19, 'g'], [20, 'g']],
      8: [[5, 'g'], [8, 'g'], [15, 'g'], [18, 'g']],
      9: [...run(6, 7, 'g'), ...run(16, 17, 'g')],
    }),
  },
  couronne: {
    label: 'Couronne',
    pal: { y: '#FFC857', o: '#C98A1B', j: '#FF6B9A' },
    cells: cellsOf({ 0: [[8, 'y'], [11, 'y'], [12, 'y'], [15, 'y']], 1: [[8, 'y'], [9, 'y'], [11, 'y'], [12, 'y'], [14, 'y'], [15, 'y']], 2: [...run(8, 10, 'y'), [11, 'j'], [12, 'j'], ...run(13, 15, 'y')], 3: run(8, 15, 'o') }),
  },
  fleur: {
    label: 'Fleur',
    pal: { p: '#FF5FA2', c: '#FFE066', l: '#6FD3A8' },
    cells: cellsOf({ 2: [[7, 'p'], [9, 'p']], 3: [[6, 'p'], [7, 'p'], [8, 'c'], [9, 'p'], [10, 'p']], 4: [[7, 'p'], [8, 'p'], [9, 'p']], 5: [[8, 'l']] }),
  },
  bonnet: {
    label: 'Bonnet de Noël',
    pal: { r: '#E5484D', s: '#B83237', w: '#F7F3FF' },
    cells: cellsOf({
      0: [...run(10, 14, 'r'), [19, 'w'], [20, 'w']],
      1: [...run(8, 15, 'r'), [16, 's'], [17, 's'], [18, 's'], [19, 'w'], [20, 'w']],
      2: [...run(7, 15, 'r'), [16, 's']],
      3: run(6, 16, 'r'),
      4: run(5, 18, 'w'),
    }),
  },
  foulard: {
    label: 'Foulard',
    pal: { r: '#FF6B6B', d: '#C94545' },
    cells: cellsOf({ 13: run(4, 19, 'r'), 14: [...run(5, 18, 'r')], 15: [...run(9, 14, 'd')] }),
  },
};

export const ACCESSORY_IDS = Object.keys(ACCESSORIES) as Accessory[];

const BASE: Palette = { K: '#0F0D1A', S: '#FFFFFF', N: '#FF8FA3', M: '#1A1626', B: '#FF9FB5', H: '#D9D3EE' };

/* Le chien : pas d'oreilles pointues ni de moustaches, des oreilles qui tombent et une truffe plus large. */
const DOG_TOP = [
  '........................',
  '........................',
  '........KKKKKKKK........',
  '.....KKKFFFFFFFFKKK.....',
  '...KKFFFFFFFFFFFFFFKK...',
];
const DOG_EAR: [number, number, string][] = [
  [3, 1, 'K'], [3, 2, 'K'], [3, 3, 'K'],
  [4, 0, 'K'], [4, 1, 'O'], [4, 2, 'O'], [4, 3, 'O'], [4, 4, 'K'],
  [5, 0, 'K'], [5, 1, 'O'], [5, 2, 'O'], [5, 3, 'O'], [5, 4, 'K'],
  [6, 0, 'K'], [6, 1, 'O'], [6, 2, 'O'], [6, 3, 'O'], [6, 4, 'K'],
  [7, 0, 'K'], [7, 1, 'O'], [7, 2, 'O'], [7, 3, 'O'], [7, 4, 'K'],
  [8, 0, 'K'], [8, 1, 'O'], [8, 2, 'O'], [8, 3, 'K'],
  [9, 1, 'K'], [9, 2, 'K'],
];

/** Grille et palette d'un chat (ou d'un chien). */
export function catArt(coat: Coat, mood: Mood = 'normal', acc: Accessory = 'aucun', species: 'chat' | 'chien' = 'chat', closed = false): { rows: string[]; pal: Palette } {
  const def = COATS[coat] ?? COATS.gris;
  const dog = species === 'chien';
  const g = HEAD.map((r, i) => (dog && i <= 4 ? DOG_TOP[i] : r).split('').map((ch) => (dog && ch === 'H' ? '.' : ch)));
  // Ombre douce sur le bas des joues, contre le contour
  for (let r = 11; r <= 14; r++) {
    for (let c = 1; c < WIDTH - 1; c++) {
      if (g[r][c] === 'F' && (g[r][c - 1] === 'K' || g[r][c + 1] === 'K')) g[r][c] = 'D';
    }
  }
  // Motifs du pelage, seulement sur le pelage
  for (const layer of def.layers) {
    for (const [r, c] of layer.cells) if (g[r]?.[c] === 'F' || g[r]?.[c] === 'D') g[r][c] = layer.ch;
  }
  // Humeur : on efface les yeux et la bouche de base, puis on dessine ceux de l'humeur
  const clearCh = new Set(['E', 'S', 'M']);
  for (let r = 7; r <= 11; r++) for (let c = 3; c <= 20; c++) if (clearCh.has(g[r][c])) g[r][c] = 'F';
  const m = MOODS[mood];
  // Yeux fermés (clignement) : on garde la bouche de l'humeur
  for (const [r, c, ch] of [...(closed ? MOODS.sleep.eyes : m.eyes), ...m.mouth]) {
    g[r][c] = ch;
    g[r][WIDTH - 1 - c] = ch; // côté droit symétrique
  }
  if (dog) {
    // Oreilles tombantes des deux côtés, truffe plus large
    for (const [r, c, ch] of DOG_EAR) {
      g[r][c] = ch;
      g[r][WIDTH - 1 - c] = ch;
    }
    g[9][10] = 'N';
    g[9][13] = 'N';
    g[10][11] = 'N';
    g[10][12] = 'N';
  }
  // Accessoire
  const a = ACCESSORIES[acc] ?? ACCESSORIES.aucun;
  for (const [r, c, ch] of a.cells) if (g[r] && c >= 0 && c < WIDTH) g[r][c] = ch;
  return { rows: g.map((r) => r.join('')), pal: { ...BASE, O: def.pal.D, ...(dog ? { N: ['noir', 'smoking', 'ecaille'].includes(coat) ? '#8A6A86' : '#2A2236' } : {}), ...def.pal, ...a.pal } };
}

/** Médaille : une tête de chat en or, suspendue à un ruban. */
export function medalArt(): { rows: string[]; pal: Palette } {
  const ribbon = [
    '.......RR......RR.......',
    '........RR....RR........',
    '.........RR..RR.........',
    '..........RRRR..........',
  ];
  const head = catArt('gris', 'ok').rows.map((r) => r.replace(/[PWD]/g, 'F').replace(/H/g, '.'));
  // Le ruban descend jusqu'au haut de la tête
  const rows = [...ribbon, ...head.map((r, i) => (i < 4 ? r.slice(0, 11) + 'RR' + r.slice(13) : r))];
  return {
    rows,
    pal: { R: '#7C6CF0', K: '#8A5A0A', F: '#FFC857', I: '#FFE9A8', E: '#8A5A0A', S: '#FFF4D6', N: '#C98A1B', M: '#8A5A0A', B: '#FFD98A' },
  };
}

export const coatUi = (coat: Coat): string => (COATS[coat] ?? COATS.gris).ui;

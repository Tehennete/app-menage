/*
 * L'appartement en pixel art : chaque pièce est une petite scène de 32 × 24 pixels,
 * meublée selon son nom (chambre, cuisine...) et plus ou moins poussiéreuse selon son état.
 */
import type { Level } from '../engine/types';
import type { Palette } from './catArt';

export const ROOM_W = 32;
export const ROOM_H = 24;
const WALL_H = 8; // lignes 0 à 7 : le mur ; ligne 8 : la plinthe ; ensuite le sol

export type RoomKind = 'chambre' | 'salon' | 'cuisine' | 'bain' | 'wc' | 'bureau' | 'cabinet' | 'terrasse' | 'entree' | 'rangement' | 'logement' | 'autre';

const KINDS: [RoomKind, RegExp][] = [
  ['wc', /\b(wc|toilettes?)\b/i],
  ['bain', /bain|douche|\bsdb\b/i],
  ['cuisine', /cuisine|kitchen/i],
  ['chambre', /chambre|dortoir|nursery/i],
  ['salon', /salon|séjour|sejour|living|salle à manger|salle a manger/i],
  ['cabinet', /cabinet|consultation|salle d'attente/i],
  ['bureau', /bureau|atelier|studio/i],
  ['terrasse', /terrasse|balcon|jardin|cour\b|véranda|veranda/i],
  ['entree', /entrée|entree|hall|couloir|palier/i],
  ['rangement', /buanderie|cellier|cave|garage|grenier|débarras|debarras|dressing|placard/i],
];

/** Le genre de pièce, deviné d'après son nom. */
export const roomKind = (name: string): RoomKind => KINDS.find(([, re]) => re.test(name))?.[0] ?? 'autre';

/** Les genres qu'on peut choisir pour une pièce. */
export const ROOM_KINDS: { id: RoomKind; label: string }[] = [
  { id: 'chambre', label: 'Chambre' },
  { id: 'salon', label: 'Salon' },
  { id: 'cuisine', label: 'Cuisine' },
  { id: 'bain', label: 'Salle de bains' },
  { id: 'wc', label: 'Toilettes' },
  { id: 'bureau', label: 'Bureau' },
  { id: 'cabinet', label: 'Cabinet' },
  { id: 'terrasse', label: 'Terrasse, balcon' },
  { id: 'entree', label: 'Entrée, couloir' },
  { id: 'rangement', label: 'Rangement, buanderie' },
  { id: 'autre', label: 'Autre' },
];

/** Le genre d'une pièce : celui choisi, sinon celui deviné d'après le nom. */
export const kindOf = (room: { name: string; kind?: string | null }): RoomKind =>
  room.kind && ROOM_KINDS.some((k) => k.id === room.kind) ? (room.kind as RoomKind) : roomKind(room.name);

/* ---------- Couleurs ---------- */

const BASE: Palette = {
  K: '#2a2236', // contours
  G: '#9fd8ff', g: '#e8f7ff', // vitre
  B: '#ff8fab', b: '#d9607e', P: '#fff4e0', // couverture, oreiller
  O: '#b7794a', o: '#7d4f30', // bois
  S: '#6c8cd5', s: '#4f69a8', // tissu bleu
  L: '#5cbf6a', l: '#3a8f4b', T: '#d9774a', // plante et pot
  M: '#c9ced6', m: '#8b93a1', // métal
  C: '#3a3f5c', c: '#7fd4ff', // écran
  E: '#f4f4f8', e: '#c8cbd6', A: '#7fc8ff', // émail, eau
  Z: '#c27ba0', z: '#9c5a80', // tapis
  Y: '#ffd76a', // lumière
  D: '#6f6982', d: '#9d96ad', X: '#5d5870', // poussière, toile
  N: '#ffd23f', h: '#ffffff', // soleil, nuage
  R: '#f1e3cf', // cadre de fenêtre
  V: '#e05252', v: '#ffb84d', U: '#8fd16a', // livres
};

const WALLS: Record<RoomKind, [string, string]> = {
  chambre: ['#b9a6d9', '#a593c7'],
  salon: ['#d9c3a0', '#c9b18c'],
  cuisine: ['#a8d8c0', '#93c6ad'],
  bain: ['#bfe0ec', '#a6cfdf'],
  wc: ['#bfe0ec', '#a6cfdf'],
  bureau: ['#b5c99a', '#a1b886'],
  cabinet: ['#e3d3b5', '#d3c09d'],
  terrasse: ['#9fd8ff', '#8ccbf5'],
  entree: ['#e8b8a0', '#d9a58b'],
  rangement: ['#a9b4c8', '#96a2b8'],
  logement: ['#e8b8a0', '#d9a58b'],
  autre: ['#a9b4c8', '#96a2b8'],
};

type FloorKind = 'bois' | 'carreaux' | 'lattes';
const FLOORS: Record<FloorKind, [string, string]> = {
  bois: ['#c98f5a', '#ad7646'],
  carreaux: ['#e9e4da', '#cdc4b4'],
  lattes: ['#b08968', '#94704f'],
};
const floorOf = (k: RoomKind): FloorKind => (k === 'cuisine' || k === 'bain' || k === 'wc' ? 'carreaux' : k === 'terrasse' ? 'lattes' : 'bois');

/* ---------- Meubles (lignes de pixels, « . » = transparent) ---------- */

const SPRITES = {
  window: ['KKKKKKKK', 'KRRRRRRK', 'KGgGRGGK', 'KGGgRgGK', 'KGGGRGGK', 'KRRRRRRK', 'KKKKKKKK'],
  bed: ['KKKK..........', 'KOOK..........', 'KOOKKKKKKKKKKK', 'KOOPPKBBBBBBBK', 'KOOPPKBBBBBBBK', 'KOOKKKbbbbbbbK', 'KOOOOOOOOOOOOK', 'Ko..........oK'],
  sofa: ['.KKKKKKKKKKK.', '.KSSSSSSSSSK.', 'KKSSSSSSSSSKK', 'KSKsssssssKSK', 'KSSSSSSSSSSSK', 'KKKKKKKKKKKKK', '.o.........o.'],
  plant: ['.L.L.', 'LlLlL', '.LLL.', '..l..', 'KKKKK', 'KTTTK', '.KTK.', '.KKK.'],
  counter: ['KKKKKKKKKKKKKKKK', 'KMMMMMMMMMMMMMMK', 'KOOOOOOKKmmmmmmK', 'KOoOOoOKKmKKKKmK', 'KOOOOOOKKmKCCKmK', 'KOoOOoOKKmKKKKmK', 'KOOOOOOKKmmmmmmK', 'KKKKKKKKKKKKKKKK'],
  fridge: ['KKKKKK', 'KEEEEK', 'KEEEeK', 'KmEEEK', 'KEEEEK', 'KKKKKK', 'KEEEEK', 'KmEEEK', 'KEEEEK', 'KEEEeK', 'KEEEEK', 'KKKKKK'],
  tub: ['mm............', 'Km............', 'KKKKKKKKKKKKKK', 'KEAAAAAAAAAAEK', 'KEEEEEEEEEEEEK', 'KEEEEEEEEEEEeK', '.KeEEEEEEEEeK.', '..KKKKKKKKKK..'],
  sink: ['KKKKKKK', 'KEAAAEK', 'KEEEEEK', '.KEEEK.', '..KeK..', '..KeK..', '..KeK..', '.KKKKK.'],
  mirror: ['KKKKK', 'KggGK', 'KgGGK', 'KGGGK', 'KKKKK'],
  toilet: ['KKKK..', 'KEEK..', 'KEEKKK', 'KEEEEK', 'KEEEeK', '.KEEK.', '.KEeK.', '.KKKK.'],
  desk: ['....KKKKKK....', '....KCCCcK....', '....KCcCCK....', '....KKKKKK....', '......KK......', 'KKKKKKKKKKKKKK', 'KOOOOOOOOOOOOK', 'KoK........KoK', 'KoK........KoK'],
  chair: ['.KKK.', '.KSK.', '.KSK.', 'KKKKK', 'KSSSK', 'KKKKK', '.K.K.'],
  armchair: ['.KKKKK.', 'KZZZZZK', 'KZzzzZK', 'KKZZZKK', 'KZZZZZK', 'KKKKKKK', '.o...o.'],
  table: ['KKKKKKKK', 'KOOOOOOK', 'KKKKKKKK', '.Ko..oK.', '.K....K.'],
  door: ['KKKKKKK', 'KOOOOOK', 'KOoooOK', 'KOOOOOK', 'KOoooOK', 'KOOOOOK', 'KOOOMOK', 'KOOOOOK', 'KOoooOK', 'KOOOOOK', 'KOOOOOK', 'KKKKKKK'],
  rug: ['zZZZZZZZZZZZz', 'ZzZzZzZzZzZzZ', 'zZZZZZZZZZZZz'],
  lamp: ['KYYK', 'KYYK', '.KK.', '.mm.', '.mm.', '.mm.', '.mm.', 'KmmK', 'KKKK'],
  shelf: ['KKKKKKKK', 'KVSUvZBK', 'KKKKKKKK', 'KUZBVSvK', 'KKKKKKKK', 'KOOOOOOK', 'KKKKKKKK'],
  boxes: ['KKKKK....', 'KOOOK....', 'KOoOKKKKK', 'KOOOKOOOK', 'KKKKKOoOK', '....KOOOK', '....KKKKK'],
  railing: ['KKKKKKKKKKKKKKKKKKKKKKKKKKKKKKKK', 'K..K..K..K..K..K..K..K..K..K..K.', 'K..K..K..K..K..K..K..K..K..K..K.'],
  sun: ['.N.N.', 'NNNNN', '.NNN.', 'NNNNN', '.N.N.'],
  cloud: ['..hhh...', '.hhhhhh.', 'hhhhhhhh'],
  coats: ['KKKKKKK', '..K.K..', '.SKBK..', '.SS.BB.', '.SS.BB.'],
};

// Poussière, toiles et petits désordres
const DIRT = {
  bunny: ['.dd.', 'dDDd', '.DD.'],
  speck: ['dD'],
  web: ['.XXXXX', 'X..X.X', '..X..X', '.X..XX', 'X...X.'],
  sock: ['.BB', '.BB', 'BBB'],
};

type Place = [keyof typeof SPRITES, number, number];

const LAYOUTS: Record<RoomKind, Place[]> = {
  chambre: [['window', 3, 0], ['rug', 3, 19], ['plant', 2, 11], ['lamp', 11, 10], ['bed', 16, 11]],
  salon: [['window', 4, 0], ['shelf', 22, 2], ['rug', 8, 19], ['sofa', 3, 12], ['plant', 26, 13]],
  cuisine: [['window', 2, 0], ['counter', 10, 3], ['fridge', 25, 1], ['table', 3, 17]],
  bain: [['mirror', 20, 1], ['tub', 1, 11], ['sink', 19, 6], ['plant', 27, 14]],
  wc: [['mirror', 4, 1], ['sink', 3, 6], ['toilet', 17, 9], ['plant', 26, 14]],
  bureau: [['window', 21, 0], ['desk', 3, 6], ['chair', 8, 16], ['plant', 25, 13]],
  cabinet: [['shelf', 3, 2], ['window', 20, 0], ['armchair', 3, 13], ['table', 12, 16], ['armchair', 19, 13], ['plant', 27, 11]],
  terrasse: [['sun', 4, 1], ['cloud', 18, 2], ['railing', 0, 6], ['plant', 2, 12], ['plant', 9, 15], ['table', 14, 15], ['plant', 26, 11]],
  entree: [['door', 3, 1], ['coats', 13, 2], ['rug', 12, 18], ['plant', 25, 12]],
  rangement: [['shelf', 3, 2], ['boxes', 16, 13], ['lamp', 27, 10]],
  logement: [['door', 3, 1], ['window', 13, 0], ['shelf', 23, 2], ['rug', 11, 18], ['plant', 3, 15]],
  autre: [['window', 3, 0], ['table', 12, 15], ['plant', 25, 12], ['rug', 9, 20]],
};

/** Petit générateur pseudo-aléatoire, pour que chaque pièce garde ses moutons de poussière au même endroit. */
const seeded = (seed: string) => {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
};

/** La scène d'une pièce, selon son genre et son état. */
export function roomArt(kind: RoomKind, level: Level | null, seed: string): { rows: string[]; pal: Palette } {
  const [wall, wallShade] = WALLS[kind];
  const fk = floorOf(kind);
  const [floor, floorShade] = FLOORS[fk];
  const g: string[][] = [];
  for (let y = 0; y < ROOM_H; y++) {
    const row: string[] = [];
    for (let x = 0; x < ROOM_W; x++) {
      if (y < WALL_H) {
        // Mur : rayures douces, ou carrelage dans les pièces d'eau
        const tiles = (kind === 'bain' || kind === 'wc') && (y % 3 === 2 || x % 4 === 3);
        row.push(tiles || (kind !== 'terrasse' && x % 6 === 5) ? 'w' : 'W');
      } else if (y === WALL_H) row.push('K');
      else if (fk === 'carreaux') row.push(((x >> 2) + ((y - WALL_H - 1) >> 2)) % 2 ? 'f' : 'F');
      else {
        // Lames de parquet décalées
        const band = Math.floor((y - WALL_H - 1) / 3);
        const joint = (x + band * 11) % 16 === 0;
        row.push((y - WALL_H - 1) % 3 === 2 || joint ? 'f' : 'F');
      }
    }
    g.push(row);
  }
  const put = (sprite: string[], x0: number, y0: number) => {
    sprite.forEach((line, dy) =>
      [...line].forEach((ch, dx) => {
        const x = x0 + dx;
        const y = y0 + dy;
        if (ch !== '.' && y >= 0 && y < ROOM_H && x >= 0 && x < ROOM_W) g[y][x] = ch;
      }),
    );
  };
  for (const [name, x, y] of LAYOUTS[kind]) put(SPRITES[name], x, y);

  // La poussière selon l'état : rien quand c'est propre, quelques grains, puis moutons et toiles
  const rand = seeded(seed + kind);
  const floorSpot = (w: number) => [1 + Math.floor(rand() * (ROOM_W - w - 2)), WALL_H + 9 + Math.floor(rand() * (ROOM_H - WALL_H - 12))] as const;
  if (level === 'todo') {
    for (let i = 0; i < 3; i++) put(DIRT.speck, ...floorSpot(2));
    put(DIRT.bunny, ...floorSpot(4));
  }
  if (level === 'urgent') {
    put(DIRT.web, ROOM_W - 6, 0);
    put(DIRT.web.map((l) => [...l].reverse().join('')), 0, 0);
    for (let i = 0; i < 3; i++) put(DIRT.bunny, ...floorSpot(4));
    for (let i = 0; i < 3; i++) put(DIRT.speck, ...floorSpot(2));
    put(DIRT.sock, ...floorSpot(3));
  }
  return { rows: g.map((r) => r.join('')), pal: { ...BASE, W: wall, w: wallShade, F: floor, f: floorShade } };
}

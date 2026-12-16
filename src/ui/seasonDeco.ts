/*
 * Les décors de saison posés sur les cadres : un dépôt (neige, vagues, sable, citrouilles, feuilles, herbe, pétales)
 * et de petits objets, différents d'un cadre à l'autre. Tout est dessiné par le code en pixels de 2 px, puis
 * rangé dans une feuille de style que la page reçoit seulement pendant la saison.
 *
 * Chaque carte et chaque ligne porte deux calques à cheval sur son bord du haut : le dépôt (::before) et les
 * objets (::after). Ce module choisit, pour chaque rang dans la liste, quel dépôt, quels objets et à quel endroit.
 */
import { SPRITES, type Sprite } from './seasonArt';
import type { DecoStyle, Season } from './season';

/** Un pixel d'art fait 2 px d'écran, comme les bordures. */
const U = 2;
/** La rangée de la grille qui tombe sur le trait du haut du cadre : il y a 8 rangées (16 px) au-dessus. */
export const LEDGE = 8;
/** Les objets sont posés un peu en avant du cadre : leur base couvre le trait et 2 px du cadre. */
const FLOOR = LEDGE + 1;
/** Rangées sous le trait, pour ce qui pend dans le cadre (glaçons, araignée). */
const INSIDE = 6;
export const ROWS = LEDGE + 1 + INSIDE;

type Grid = (string | null)[][];
const grid = (w: number): Grid => Array.from({ length: ROWS }, () => Array<string | null>(w).fill(null));
const put = (g: Grid, x: number, y: number, c: string) => {
  if (y >= 0 && y < ROWS && x >= 0 && x < g[0].length) g[y][x] = c;
};

/** L'image en SVG : un tracé par couleur, les pixels voisins d'une même rangée réunis. */
export function svg(g: Grid): string {
  const w = g[0].length;
  const by = new Map<string, string>();
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < w; ) {
      const c = g[y][x];
      if (!c) {
        x++;
        continue;
      }
      let x1 = x;
      while (x1 < w && g[y][x1] === c) x1++;
      by.set(c, (by.get(c) ?? '') + `M${x * U} ${y * U}h${(x1 - x) * U}v${U}h-${(x1 - x) * U}z`);
      x = x1;
    }
  }
  let paths = '';
  for (const [c, d] of by) paths += `<path fill='%23${c}' d='${d}'/>`;
  return `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='${w * U}' height='${ROWS * U}' shape-rendering='crispEdges'>${paths}</svg>")`;
}

/* ---------- Le hasard, toujours le même pour un thème et un style ---------- */

const hash = (str: string): number => {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};
type Rnd = () => number;
const prng = (seed: string): Rnd => {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const int = (rnd: Rnd, a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T,>(rnd: Rnd, list: T[]): T => list[Math.floor(rnd() * list.length)];
const shuffled = <T,>(rnd: Rnd, list: T[]): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/* ---------- Les profils : où le dépôt est épais, mince ou absent (0 à 1 par colonne) ---------- */

/** Une courbe douce qui se referme sur elle-même, pour un motif répété sans raccord ; `cover` dit la part couverte. */
function rolling(n: number, rnd: Rnd, cover: number): number[] {
  const waves = (freqs: number[]) => freqs.map((f) => ({ f, a: (0.6 + rnd() * 0.8) / Math.sqrt(f), p: rnd() * Math.PI * 2 }));
  const sample = (ws: { f: number; a: number; p: number }[]) => {
    const raw = Array.from({ length: n }, (_, x) => ws.reduce((sum, q) => sum + q.a * Math.sin((2 * Math.PI * q.f * x) / n + q.p), 0));
    const lo = Math.min(...raw);
    const hi = Math.max(...raw);
    return raw.map((v) => (v - lo) / (hi - lo || 1));
  };
  const shape = sample(waves([2, 3, 5, 8, 13]));
  const gaps = sample(waves([1, 2, 3]));
  const cut = [...gaps].sort((a, b) => a - b)[Math.min(n - 1, Math.floor((1 - cover) * n))];
  return shape.map((v, x) => {
    if (cover >= 1) return 0.45 + 0.55 * v;
    const edge = Math.min(1, Math.max(0, (gaps[x] - cut) / 0.1));
    return edge * (0.45 + 0.55 * v);
  });
}
/** Un tas qui s'appuie sur un coin et s'amincit. */
const drift = (n: number, rnd: Rnd, side: 'left' | 'right'): number[] => {
  const out = Array.from({ length: n }, (_, x) => Math.min(1, (x + 3) / 8) * Math.pow(1 - x / n, 0.75) * (0.86 + 0.14 * rnd()));
  return side === 'left' ? out : out.reverse();
};
/** Une petite bosse sous un objet. */
const bump = (n: number): number[] => Array.from({ length: n }, (_, x) => Math.pow(Math.sin((Math.PI * (x + 0.5)) / n), 0.6));

/* ---------- Les matières ----------
   `env` dit, colonne par colonne, où il y en a (0 à 1) ; `maxH` est la hauteur au-dessus du cadre, en rangées ;
   `inside` le nombre de rangées permises sous le trait (les lignes de tâches en laissent peu). */

type Lay = (g: Grid, env: number[], maxH: number, rnd: Rnd, inside: number) => void;
const stamp = (g: Grid, x: number, bottom: number, rows: string[], pal: Record<string, string>) =>
  rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && put(g, x + i, bottom - rows.length + 1 + j, pal[ch])));

/** La neige : une couche épaisse qui coiffe le bord, dont le dessous ondule et fait des glaçons ; mince, elle laisse voir le cadre. */
const snow: Lay = (g, env, maxH, rnd, inside) => {
  const [p1, p2] = [rnd() * 6.3, rnd() * 6.3];
  let wait = int(rnd, 4, 14);
  env.forEach((e, x) => {
    if (e < 0.04) return;
    const above = Math.max(1, Math.round(e * maxH));
    const sag = Math.round(0.5 + 0.8 * Math.sin(x * 0.5 + p1) + 0.6 * Math.sin(x * 0.19 + p2));
    const low = above < 2 ? LEDGE - 1 : LEDGE + Math.max(0, Math.min(inside >= 2 ? 2 : 1, sag));
    const top = LEDGE - above;
    for (let y = top; y <= low; y++) put(g, x, y, y === top ? 'ffffff' : y === low && low - top >= 2 ? 'c9d7f0' : y === low - 1 && low > LEDGE ? 'e3ebfa' : 'f1f6ff');
    // Un glaçon de temps en temps, là où la neige descend le plus
    if (inside >= 2 && low >= LEDGE + 1 && --wait <= 0) {
      const drip = int(rnd, 1, 3);
      for (let k = 1; k <= drip; k++) put(g, x, low + k, k === drip ? 'b9cbea' : 'dfe9fb');
      wait = int(rnd, 5, 18);
    }
  });
};

/** Le sable : une dune basse, avec des grains plus sombres, un bout de coquillage, quelques grains qui tombent. */
const sand: Lay = (g, env, maxH, rnd, inside) => {
  env.forEach((e, x) => {
    if (e < 0.04) return;
    // Des dunes : le sable monte franchement par endroits et reste bas ailleurs
    const above = Math.max(1, Math.round(e * e * maxH * 1.15));
    const low = above < 2 ? LEDGE - 1 : LEDGE + (inside >= 2 && above >= 3 ? 1 : 0);
    const top = LEDGE - above;
    for (let y = top; y <= low; y++) put(g, x, y, y === top ? 'fbeac0' : rnd() < 0.12 ? 'd9b97a' : y === low && low - top >= 2 ? 'e6c98c' : 'f2d9a0');
    if (above >= 2 && rnd() < 0.04) put(g, x, top, rnd() < 0.5 ? 'ffffff' : 'ffb7d0');
    if (inside >= 2 && above >= 2 && rnd() < 0.05) {
      put(g, x, low + 2, 'e6c98c');
      if (rnd() < 0.5) put(g, x, low + 4, 'd9b97a');
    }
  });
};

/** La mer : une bande d'eau à cheval sur le bord, et des vagues de tailles différentes, la crête en écume. */
const waves: Lay = (g, env, maxH, rnd, inside) => {
  const n = env.length;
  const low = LEDGE + (inside >= 2 ? 1 : 0);
  for (let x = 0; x < n; ) {
    const len = n - x < 18 ? n - x : int(rnd, 9, 14);
    const crest = rnd() < 0.22 ? 1 : int(rnd, 2, maxH);
    const rise = Math.max(2, Math.round(len * 0.6));
    for (let i = 0; i < len; i++) {
      const above = crest === 1 ? 1 : i < rise ? 1 + Math.round(((crest - 1) * i) / (rise - 1)) : i === rise ? Math.max(1, crest - 2) : 1;
      const top = LEDGE - above;
      for (let y = top; y <= low; y++) put(g, x + i, y, y === top && above >= 2 ? 'f2fbff' : y === low ? '2f86c4' : y === low - 1 ? '3b9bd8' : '4fb3e8');
      if (above === 1 && rnd() < 0.14) put(g, x + i, top, 'bfe3f7');
    }
    // La crête qui se recourbe
    if (crest >= 3 && rise < len) put(g, x + rise, LEDGE - crest + 1, 'f2fbff');
    x += len;
  }
};

/** Un carré de citrouilles : la tige court sur le bord, avec ses feuilles, ses vrilles et de jeunes citrouilles de toutes tailles. */
const PATCH_PAL = { o: 'ff8a2a', O: 'd96a14', p: 'ffb055', g: '5cbf6a', l: '5cbf6a', L: '3a8f4b', t: '7dd98a' };
const MINI_PUMPKINS = [
  ['.g.', 'poO', 'ooO'],
  ['.g..', 'pooO', 'oooO'],
  ['..g..', '.poO.', 'pooOO', 'ooooO'],
  ['..gg..', '.pooO.', 'pooooO', 'oooooO', '.oooO.'],
];
const VINE_BITS = [['.l', 'lL'], ['l.', 'Ll'], ['t..', '.t.', '..L'], ['.ll', 'lLL'], ['.l.', 'lLl', '.L.']];
const patch: Lay = (g, env, maxH, rnd) => {
  const n = env.length;
  env.forEach((e, x) => e >= 0.3 && put(g, x, LEDGE - 1, x % 5 === 2 ? '3a7a48' : '4a9a58'));
  for (let x = 1; x < n - 6; ) {
    if (env[x] < 0.3 || env[x + 5] < 0.3) {
      x++;
      continue;
    }
    if (rnd() < 0.45) {
      const shape = MINI_PUMPKINS[Math.min(int(rnd, 0, 3), Math.max(0, maxH - 2))];
      stamp(g, x, LEDGE, shape, PATCH_PAL);
      x += shape[0].length + int(rnd, 2, 7);
    } else {
      const bit = pick(rnd, VINE_BITS);
      stamp(g, x, LEDGE - 1, bit, PATCH_PAL);
      x += bit[0].length + int(rnd, 1, 5);
    }
  }
};

/** Un semis de petits dessins le long du bord, à intervalles irréguliers : chacun tire ses couleurs dans `pals`. */
interface Bit {
  rows: string[];
  /** Plus le poids est grand, plus il revient souvent. */
  weight: number;
}
const scatter = (bits: Bit[], pals: Record<string, string>[], gap: [number, number]): Lay => (g, env, maxH, rnd) => {
  const n = env.length;
  const pool = bits.filter((b) => b.rows.length <= maxH).flatMap((b) => Array<Bit>(b.weight).fill(b));
  for (let x = int(rnd, 0, gap[1]); x < n - 5; ) {
    if (env[x] < 0.25) {
      x++;
      continue;
    }
    const bit = pick(rnd, pool);
    stamp(g, x, LEDGE - (rnd() < 0.7 ? 0 : 1), bit.rows, pick(rnd, pals));
    x += bit.rows[0].length + int(rnd, gap[0], Math.round(gap[1] / (0.5 + env[x])));
  }
};

/** L'herbe : des brins de hauteurs inégales devant le bord, plus clairs à la pointe, et des fleurs. */
const grass: Lay = (g, env, maxH, rnd) => {
  env.forEach((e, x) => {
    if (e < 0.06 || rnd() < 0.12) return;
    const above = Math.max(1, Math.min(maxH, Math.round(e * maxH * (0.4 + rnd() * 0.8))));
    const top = LEDGE - above;
    for (let y = top; y <= LEDGE; y++) put(g, x, y, y === top ? '8fd98a' : y >= LEDGE - 1 ? '3f9e52' : '5cbf6a');
    if (rnd() < 0.07) {
      // Une fleur : un point de couleur, parfois une petite croix au cœur jaune
      const c = pick(rnd, ['ffffff', 'ffb7d0', 'ffd76a']);
      put(g, x, top - 1, c);
      if (rnd() < 0.5 && above < maxH) {
        put(g, x, top - 2, c);
        put(g, x - 1, top - 1, c);
        put(g, x + 1, top - 1, c);
        put(g, x, top - 1, c === 'ffd76a' ? 'ffffff' : 'ffd76a');
      }
    }
  });
};

const LEAVES: Bit[] = [
  { rows: ['.aa', 'aaA', 'A..'], weight: 4 },
  { rows: ['aa.', 'Aaa', '..A'], weight: 4 },
  { rows: ['.a', 'aA'], weight: 3 },
  { rows: ['a.', 'Aa'], weight: 3 },
  { rows: ['aa', '.A'], weight: 2 },
  { rows: ['a'], weight: 2 },
  { rows: ['.rr.', 'rrrr', '.cc.'], weight: 1 },
  { rows: ['bb', 'nn', 'nn'], weight: 1 },
];
const LEAF_PALS = [
  ['e8a04a', 'c9822b'],
  ['e2b93b', 'c99a22'],
  ['c9502e', '9c3a20'],
  ['d9702b', 'b85a1e'],
].map(([a, A]) => ({ a, A, r: 'e5484d', c: 'f3e6c8', b: '7a5230', n: 'd9a05a' }));
const HEARTS: Bit[] = [
  { rows: ['h.h', 'hhh', '.h.'], weight: 2 },
  { rows: ['hh.hh', 'hHhhh', '.hhh.', '..h..'], weight: 4 },
  { rows: ['p'], weight: 3 },
  { rows: ['pp'], weight: 2 },
  { rows: ['p.', '.p'], weight: 2 },
  { rows: ['.r.', 'rRr', '.g.', '.g.'], weight: 1 },
];
const HEART_PALS = [
  ['ff6b9a', 'ffb3c7'],
  ['ffb3c7', 'ffeaf1'],
  ['e5484d', 'ff8f96'],
].map(([h, H]) => ({ h, H, p: H, r: 'ff5a7a', R: 'c93a5c', g: '5cbf6a' }));

interface Material {
  lay: Lay;
  /** Hauteur au-dessus du cadre sur une carte, sur une ligne (en rangées). */
  card: number;
  row: number;
}
const MATERIAL: Record<Season, Material> = {
  noel: { lay: snow, card: 5, row: 3 },
  ete: { lay: sand, card: 4, row: 3 },
  halloween: { lay: patch, card: 5, row: 4 },
  automne: { lay: scatter(LEAVES, LEAF_PALS, [0, 5]), card: 3, row: 3 },
  printemps: { lay: grass, card: 4, row: 3 },
  valentin: { lay: scatter(HEARTS, HEART_PALS, [1, 7]), card: 4, row: 4 },
};
/** L'été a deux matières : la mer d'abord, le sable un cadre sur trois. */
const SEA = { card: 4, row: 3 };

/* ---------- Les objets ---------- */

const width = (sp: Sprite) => sp.rows[0].length;

/** L'objet sur sa grille : posé devant le bord (avec un petit tas à ses pieds), ou pendu dessous. */
export function spriteGrid(sp: Sprite, season: Season, foot: number, rnd: Rnd): Grid {
  const margin = sp.hang || sp.bare || foot <= 0 ? 0 : 2;
  const g = grid(width(sp) + margin * 2);
  const y0 = sp.hang ? LEDGE + 1 : FLOOR + 1 - sp.rows.length;
  // Le petit tas d'abord, l'objet devant : il dépasse de chaque côté sans rien cacher
  if (margin) MATERIAL[season].lay(g, bump(g[0].length), foot, rnd, 0);
  sp.rows.forEach((row, j) => [...row].forEach((ch, i) => ch !== '.' && put(g, margin + i, y0 + j, sp.pal[ch])));
  return g;
}

/* ---------- La composition d'un cadre ---------- */

export interface Comp {
  /** Le dépôt : une image, son décalage, répétée ou calée dans un coin. */
  dep: { img: string; x: string; repeat: boolean; tide?: boolean } | null;
  /** Les objets, avec leur position. */
  items: { img: string; pos: string }[];
}
const NONE: Comp = { dep: null, items: [] };

/** Combien de cadres différents avant de recommencer : des nombres premiers, pour que cartes et lignes ne se suivent pas. */
export const CARD_KINDS = 5;
export const ROW_KINDS = 7;
const TILE = 256;

interface Recipe {
  /** Part du bord couverte par le dépôt (0 : aucun), et hauteur en plus. */
  cover: [card: number, row: number];
  extra: number;
  /** Le dépôt n'est qu'un tas dans un coin. */
  corner?: boolean;
  /** Nombre d'objets par carte et par ligne, selon le rang. */
  cards: number[];
  rows: number[];
  /** Les rangs où le chat regarde par-dessus le cadre (il compte parmi les objets). */
  peekCards: number[];
  peekRows: number[];
  /** Hauteur du petit tas sous les objets. */
  foot: number;
}
const RECIPES: Record<DecoStyle, Recipe> = {
  paysage: { cover: [0.82, 0.55], extra: 0, cards: [2, 1, 2, 1, 2], rows: [0, 1, 0, 1, 0, 0, 1], peekCards: [1], peekRows: [5], foot: 1 },
  touches: { cover: [0, 0], extra: 0, cards: [2, 1, 2, 2, 1], rows: [1, 0, 1, 0, 0, 1, 0], peekCards: [1, 4], peekRows: [5], foot: 2 },
  cartes: { cover: [1, 0], extra: 1, cards: [3, 2, 3, 2, 3], rows: [0, 0, 0, 0, 0, 0, 0], peekCards: [1, 3], peekRows: [], foot: 1 },
  coins: { cover: [1, 1], extra: 1, corner: true, cards: [1, 1, 1, 1, 1], rows: [0, 0, 1, 0, 0, 1, 0], peekCards: [3], peekRows: [], foot: 1 },
};
/** Sur quelles lignes le tas de coin apparaît (style « coins ») : pas toutes, pour laisser respirer. */
const ROW_CORNERS = [true, false, true, true, false, true, false];

/** Toutes les compositions d'un thème dans un style : les images, et pour chaque rang de carte et de ligne ce qu'il porte. */
export function compose(season: Season, style: DecoStyle): { images: string[]; cards: Comp[]; rows: Comp[] } {
  const rnd = prng(`${season}/${style}`);
  const recipe = RECIPES[style];
  const mat = MATERIAL[season];
  const images: string[] = [];
  const image = (g: Grid): string => `var(--di${images.push(svg(g)) - 1})`;

  const all = SPRITES[season];
  const standing = all.filter((sp) => !sp.hang && !sp.water && !sp.peek);
  const peeks = all.filter((sp) => sp.peek);
  const afloat = all.filter((sp) => sp.water);
  const hangers = all.filter((sp) => sp.hang);
  const small = (sp: Sprite) => sp.rows.length <= 7 && width(sp) <= 10;
  const cache = new Map<string, { img: string; w: number }>();
  const drawn = (sp: Sprite, foot: number) => {
    const key = sp.id + '/' + foot;
    if (!cache.has(key)) {
      const g = spriteGrid(sp, season, foot, rnd);
      cache.set(key, { img: image(g), w: g[0].length * U });
    }
    return cache.get(key)!;
  };
  /** Une pioche qui fait le tour des objets avant d'en redonner un. */
  const deck = (pool: Sprite[]) => {
    let left: Sprite[] = [];
    return () => {
      if (!left.length) left = shuffled(rnd, pool);
      return left.pop();
    };
  };

  const build = (target: 'card' | 'row', counts: number[]): Comp[] => {
    const isCard = target === 'card';
    const cover = recipe.cover[isCard ? 0 : 1];
    const maxH = (isCard ? mat.card : mat.row) + (cover > 0 ? recipe.extra : 0);
    const inside = isCard ? 3 : 1;
    const draw = deck(isCard ? standing : standing.filter(small));
    const drawWater = deck(isCard ? afloat : afloat.filter(small));
    const drawHanger = deck(hangers);
    const drawPeek = deck(peeks);
    const peekAt = isCard ? recipe.peekCards : recipe.peekRows;
    // Les dépôts : un long motif dont chaque cadre montre un bout différent. L'été, c'est la mer, et du sable un cadre sur trois.
    const tiles: { img: string; water: boolean }[] = [];
    if (cover > 0 && !recipe.corner) {
      if (season === 'ete') {
        const sea = grid(TILE);
        waves(sea, rolling(TILE, rnd, 1), isCard ? SEA.card : SEA.row, rnd, inside);
        tiles.push({ img: image(sea), water: true });
      }
      const g = grid(TILE);
      mat.lay(g, rolling(TILE, rnd, cover), maxH, rnd, inside);
      tiles.push({ img: image(g), water: false });
    }
    return counts.map((count, k) => {
      const comp: Comp = { dep: null, items: [] };
      let water = false;
      let cornerSide: 'left' | 'right' | null = null;
      if (recipe.corner) {
        if (isCard || ROW_CORNERS[k]) {
          cornerSide = k % 2 ? 'right' : 'left';
          const g = grid(isCard ? int(rnd, 38, 52) : int(rnd, 22, 32));
          mat.lay(g, drift(g[0].length, rnd, cornerSide), maxH + (isCard ? 1 : 0), rnd, inside);
          comp.dep = { img: image(g), x: cornerSide === 'left' ? '0px' : '100%', repeat: false };
        }
      } else if (tiles.length) {
        // L'été : la mer, puis le sable ; sur les lignes, une sur trois reste sèche pour laisser respirer
        const turn = tiles.length > 1 ? k % 3 : 0;
        const tile = turn === 2 ? tiles[1] : turn === 1 && !isCard ? null : tiles[0];
        if (tile) {
          water = tile.water;
          comp.dep = { img: tile.img, x: `-${int(rnd, 0, TILE - 1) * U}px`, repeat: true, tide: water };
        }
      }
      // Les objets posés
      const n = recipe.corner && !cornerSide ? 0 : count;
      const picks: Sprite[] = [];
      for (let i = 0; i < n; i++) {
        const sp = i === 0 && peekAt.includes(k) ? drawPeek() : water ? drawWater() : draw();
        if (sp && !picks.includes(sp)) picks.push(sp);
      }
      if (rnd() < 0.5) picks.reverse();
      const foot = water ? 0 : recipe.foot;
      if (cornerSide) {
        // Sur le tas, près du coin
        picks.slice(0, 1).forEach((sp) => comp.items.push({ img: drawn(sp, foot).img, pos: `${cornerSide} ${int(rnd, 4, isCard ? 12 : 7) * U}px top 0` }));
      } else if (picks.length === 3) {
        // Une petite scène : deux objets côte à côte d'un côté, le troisième de l'autre
        const side = k % 2 ? 'right' : 'left';
        const other = side === 'left' ? 'right' : 'left';
        const [a, b, c] = picks.map((sp) => drawn(sp, foot));
        const start = int(rnd, 4, 12) * U;
        comp.items.push({ img: a.img, pos: `${side} ${start}px top 0` });
        comp.items.push({ img: b.img, pos: `${side} ${start + a.w + int(rnd, 0, 3) * U}px top 0` });
        comp.items.push({ img: c.img, pos: `${other} ${int(rnd, 5, 22) * U}px top 0` });
      } else if (picks.length === 2) {
        const zones = pick(rnd, [[[3, 30], [66, 96]], [[4, 26], [44, 62]], [[38, 56], [72, 97]]]);
        picks.forEach((sp, i) => comp.items.push({ img: drawn(sp, foot).img, pos: `${int(rnd, zones[i][0], zones[i][1])}% 0` }));
      } else if (picks.length === 1) {
        comp.items.push({ img: drawn(picks[0], foot).img, pos: `${int(rnd, 5, 95)}% 0` });
      }
      // Ce qui pend sous le bord des cartes (Halloween) : une araignée au bout de son fil, une chauve-souris
      if (isCard && hangers.length && (k === 0 || k === 2 || (k === 4 && style !== 'touches'))) {
        const sp = drawHanger();
        if (sp) comp.items.push({ img: drawn(sp, 0).img, pos: `${int(rnd, 22, 78)}% 0` });
      }
      return comp.dep || comp.items.length ? comp : NONE;
    });
  };

  const cards = build('card', recipe.cards);
  const rows = build('row', recipe.rows);
  return { images, cards, rows };
}

/* ---------- La feuille de style ---------- */

const vars = (c: Comp): string =>
  [
    `--d-dep:${c.dep ? c.dep.img : 'none'}`,
    `--d-depx:${c.dep ? c.dep.x : '0px'}`,
    `--d-depr:${c.dep && !c.dep.repeat ? 'no-repeat' : 'repeat-x'}`,
    `--d-tide:${c.dep?.tide ? 'deco-tide' : 'none'}`,
    `--d-img:${c.items.length ? c.items.map((i) => i.img).join(',') : 'none'}`,
    `--d-pos:${c.items.length ? c.items.map((i) => i.pos).join(',') : '0 0'}`,
  ].join(';');

/** La feuille de style du décor : les images, puis ce que porte chaque rang de carte et de ligne. */
export function decoCss(season: Season, style: DecoStyle): string {
  const { images, cards, rows } = compose(season, style);
  const scope = ':root[data-deco] .screen';
  const rules = [`:root[data-deco]{${images.map((u, i) => `--di${i}:${u}`).join(';')}}`, `${scope} :is(.card,.row){${vars(NONE)}}`];
  cards.forEach((c, k) => c !== NONE && rules.push(`${scope} .card:nth-child(${CARD_KINDS}n+${k + 1}){${vars(c)}}`));
  rows.forEach((c, k) => c !== NONE && rules.push(`${scope} .row:nth-child(${ROW_KINDS}n+${k + 1}){${vars(c)}}`));
  return rules.join('\n');
}

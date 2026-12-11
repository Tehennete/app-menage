/*
 * Les animaux animés de la page d'une pièce, à l'échelle du décor détaillé (1 pixel = 1 pixel de la pièce).
 * Chaque image est construite à partir de morceaux (corps, tête, queue, pattes) selon la pose :
 * marche en quatre temps, attente en balançant la queue, toilette, grattage, étirement,
 * miaulement, sieste qui respire, patte qui chasse un mouton de poussière, dos rond qui crache.
 */
import type { Coat } from '../engine/types';
import { COATS, type Palette } from './catArt';
import type { WordStyle } from './pixelWords';

export const PET_W = 28;
export const PET_H = 16;
const GROUND = 15;

type Grid = string[][];
const blank = (): Grid => Array.from({ length: PET_H }, () => Array<string>(PET_W).fill('.'));
const set = (g: Grid, x: number, y: number, c: string) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && y >= 0 && x < PET_W && y < PET_H) g[y][x] = c;
};
const ell = (g: Grid, cx: number, cy: number, rx: number, ry: number, c: string) => {
  for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
    for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) set(g, x, y, c);
};
const line = (g: Grid, x0: number, y0: number, x1: number, y1: number, c: string, thick = 1) => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = y0 + ((y1 - y0) * i) / n;
    set(g, x, y, c);
    if (thick > 1) set(g, x + 1, y, c);
  }
};
const path = (g: Grid, pts: [number, number][], c: string, thick = 1) => {
  for (let i = 1; i < pts.length; i++) line(g, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], c, thick);
};
const paste = (g: Grid, rows: string[], x: number, y: number, as?: Record<string, string>) =>
  rows.forEach((r, j) => [...r].forEach((c, i) => c !== '.' && set(g, x + i, y + j, as?.[c] ?? c)));

/* ---------- Têtes (de profil, vers la droite) ---------- */

type Face = 'ouvert' | 'ferme' | 'miaou' | 'crache' | 'lechouille';
const CAT_HEADS: Record<Face, string[]> = {
  ouvert: ['..F..F..', '..FFFFF.', '.FFFFFFF', '.FFFFEFF', '.FFFFFFN', '..FFFFF.'],
  ferme: ['..F..F..', '..FFFFF.', '.FFFFFFF', '.FFFDDFF', '.FFFFFFN', '..FFFFF.'],
  miaou: ['..F..F..', '..FFFFF.', '.FFFFFFF', '.FFFFEFF', '.FFFFFFN', '..FFFFMM', '...FFM..'],
  crache: ['........', '..DFFFD.', '.FFFFFFF', '.FFFDEFF', '.FFFFFFN', '..FFFMMM', '...FFMM.'],
  lechouille: ['..F..F..', '..FFFFF.', '.FFFFFFF', '.FFFDDFF', '.FFFFFFN', '..FFFFFT', '......T.'],
};
const DOG_HEADS: Record<Face, string[]> = {
  ouvert: ['........', '.DFFFF..', 'DDFFFFFF', 'DDFFFEFF', '.DFFFFFN', '..FFFFF.'],
  ferme: ['........', '.DFFFF..', 'DDFFFFFF', 'DDFFDDFF', '.DFFFFFN', '..FFFFF.'],
  miaou: ['........', '.DFFFF..', 'DDFFFFFF', 'DDFFFEFF', '.DFFFFFN', '..FFFFMM', '...FFM..'],
  crache: ['........', '.DFFFF..', 'DDFFFFFF', 'DDFFDEFF', '.DFFFFFN', '..FFMMMM', '...FMMM.'],
  lechouille: ['........', '.DFFFF..', 'DDFFFFFF', 'DDFFDDFF', '.DFFFFFN', '..FFFFFT', '......T.'],
};

/* ---------- Les poses ---------- */

export type Species = 'chat' | 'chien';

/** Une patte : de l'épaule au sol, avec son coussinet. */
const leg = (g: Grid, x: number, top: number, dx: number, lift: number, c: string) => {
  const bottom = GROUND - lift;
  line(g, x, top, x + dx, bottom, c);
  set(g, x + dx + 1, bottom, c);
};

const tailUp = (sway: number, base: [number, number], puff = false): [number, number][] =>
  puff
    ? [base, [base[0] - 1, base[1] - 2], [base[0] - 1, base[1] - 5], [base[0] - 1 + sway, base[1] - 8]]
    : [base, [base[0] - 1, base[1] - 1], [base[0] - 2, base[1] - 3], [base[0] - 2, base[1] - 5], [base[0] - 1 + sway, base[1] - 7], [base[0] + sway, base[1] - 7]];

/**
 * Construit une image. Le nom dit la pose et ses réglages :
 * « marche:0..3 », « attente:balancement:visage », « assis:queue », « toilette:0|1 », « gratte:0|1 »,
 * « etire:0..2 », « dodo:0|1 », « chasse:0..5 », « herisse:0..3 ».
 */
export function petFrame(name: string, species: Species): string[][] {
  const g = blank();
  const [pose, a = '0', b = 'ouvert'] = name.split(':');
  const k = Number(a) || 0;
  const heads = species === 'chien' ? DOG_HEADS : CAT_HEADS;
  const head = (face: Face, x: number, y: number) => paste(g, heads[face], x, y, { F: 'h' });
  const tail = (pts: [number, number][], thick = 1) => path(g, pts, 't', thick);

  const standing = (bob: number, legs: [number, number, number, number], lifts: [number, number, number, number], face: Face, sway: number, opts: { puff?: boolean; arch?: number; front?: [number, number] | null } = {}) => {
    const arch = opts.arch ?? 0;
    const top = 12 + bob - arch;
    // Pattes du fond, plus sombres
    leg(g, 7, top, legs[1], lifts[1], 'D');
    leg(g, 15, top, legs[3], lifts[3], 'D');
    tail(tailUp(sway, [4, 9 + bob - arch], opts.puff), opts.puff ? 2 : 1);
    ell(g, 11, 10 + bob - arch, 7, 3 + (arch ? 0.6 : 0), 'F');
    if (arch) ell(g, 10.5, 7.6 + bob - arch, 5.2, 3.4, 'F'); // le dos rond
    head(face, 15, 4 + bob - arch + (arch ? 1 : 0));
    leg(g, 5, top, legs[0], lifts[0], 'F');
    if (opts.front) {
      // Patte avant levée (chasse)
      line(g, 17, top, opts.front[0], opts.front[1], 'F');
      set(g, opts.front[0] + 1, opts.front[1], 'F');
    } else leg(g, 17, top, legs[2], lifts[2], 'F');
  };

  const sitting = (face: Face, tailTip: number, headDy = 0, frontPaw: [number, number] | null = null, hind: [number, number] | null = null) => {
    leg(g, 13, 10, 0, 0, 'D');
    // Queue enroulée au sol devant les pattes
    tail([[7, 14], [5, 14], [3, 14], [2, 13 - tailTip], [2, 12 - tailTip]]);
    ell(g, 9, 13, 4, 2.6, 'F');
    ell(g, 11, 10.5, 4.2, 4.2, 'F');
    ell(g, 13, 9.5, 2.4, 3, 'F');
    head(face, 12, 2 + headDy);
    if (hind) {
      line(g, 9, 13, hind[0], hind[1], 'F');
      set(g, hind[0] + 1, hind[1], 'F');
    } else {
      set(g, 8, GROUND, 'F');
      set(g, 9, GROUND, 'F');
      set(g, 10, GROUND, 'F');
    }
    if (frontPaw) {
      line(g, 15, 11, frontPaw[0], frontPaw[1], 'F');
      set(g, frontPaw[0] + 1, frontPaw[1], 'F');
    } else leg(g, 15, 10, 0, 0, 'F');
  };

  switch (pose) {
    case 'marche': {
      const dx: [number, number, number, number][] = [[-1, 1, 1, -1], [0, 0, 0, 0], [1, -1, -1, 1], [0, 0, 0, 0]];
      const lift: [number, number, number, number][] = [[0, 0, 0, 0], [1, 0, 0, 1], [0, 0, 0, 0], [0, 1, 1, 0]];
      standing(k % 2 ? -1 : 0, dx[k % 4], lift[k % 4], 'ouvert', [0, 1, 0, -1][k % 4]);
      break;
    }
    case 'attente':
      standing(0, [0, 0, 0, 0], [0, 0, 0, 0], b as Face, [-1, 0, 1, 0][k % 4]);
      break;
    case 'assis':
      sitting(b as Face, [0, 1, 2, 1][k % 4]);
      break;
    case 'toilette':
      sitting(k % 2 ? 'ferme' : 'lechouille', 0, 2 + (k % 2), k % 2 ? [17, 8] : [17, 7]);
      break;
    case 'gratte':
      sitting('ferme', 0, 0, null, k % 2 ? [12, 6] : [12, 7]);
      break;
    case 'etire': {
      if (k === 0) {
        standing(0, [0, 0, 0, 0], [0, 0, 0, 0], 'ouvert', 0);
        break;
      }
      const low = k === 1 ? 1 : 2;
      leg(g, 8, 10, 0, 0, 'D');
      line(g, 15, 13, 20 + low, GROUND, 'D');
      tail(tailUp(1, [4, 8]));
      ell(g, 8, 9, 4.2, 3, 'F');
      ell(g, 13, 10.5 + low * 0.6, 4.5, 2.4, 'F');
      head(k === 2 ? 'miaou' : 'ferme', 16, 6 + low);
      leg(g, 6, 10, 0, 0, 'F');
      line(g, 16, 13, 22 + low, GROUND, 'F');
      set(g, 23 + low, GROUND, 'F');
      break;
    }
    case 'dodo': {
      tail([[4, 15], [9, 15], [14, 15]], 1);
      ell(g, 12, 13, 8, 2.6 + (k % 2 ? 0.4 : 0), 'F');
      head('ferme', 15, 8 + (k % 2 ? 0 : 0.4));
      for (let x = 5; x < 15; x++) set(g, x, GROUND, 'D');
      break;
    }
    case 'chasse': {
      // Un mouton de poussière qui roule quand la patte le touche
      const hop = [0, 0, 0, 1, 2, 1][k % 6];
      paste(g, ['.uu.', 'uUUu', '.UU.'], 22 + hop, 13 - (k % 6 === 3 ? 1 : 0));
      const crouch = k % 6 === 1 ? 1 : 0;
      const paw: ([number, number] | null)[] = [null, null, [20, 9], [22, 13], [19, 12], null];
      standing(crouch, [0, 0, 0, 0], [0, 0, 0, 0], 'ouvert', k % 6 === 1 ? 1 : 0, { front: paw[k % 6] });
      break;
    }
    case 'herisse': {
      if (k === 0) {
        standing(0, [0, 0, 0, 0], [0, 0, 0, 0], 'ouvert', 0);
        break;
      }
      standing(0, [0, 0, 0, 0], [0, 0, 0, 0], k >= 2 ? 'crache' : 'ouvert', 0, { puff: true, arch: 2 });
      // Le poil se dresse sur le dos, en alternance
      for (let x = 5; x <= 15; x++) {
        let y = 0;
        while (y < PET_H && g[y][x] !== 'F') y++;
        if (y < PET_H && (x + k) % 2 === 0) set(g, x, y - 1, 'F');
      }
      break;
    }
    default:
      standing(0, [0, 0, 0, 0], [0, 0, 0, 0], 'ouvert', 0);
  }
  return g;
}

/* ---------- Pelage ---------- */

const hash = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;

/** Applique le motif du pelage puis le contour ; renvoie lignes et palette pour l'affichage. */
export function petArtHD(fur: Coat, name: string, species: Species): { rows: string[]; pal: Palette } {
  const g = petFrame(name, species);
  const def = COATS[fur] ?? COATS.gris;
  const p = def.pal;
  for (let y = 0; y < PET_H; y++)
    for (let x = 0; x < PET_W; x++) {
      const c = g[y][x];
      if (c !== 'F' && c !== 'h' && c !== 't') continue;
      const above = y > 0 ? g[y - 1][x] : '.';
      const below = y < PET_H - 1 ? g[y + 1][x] : '.';
      let out = 'F';
      switch (fur) {
        case 'roux':
        case 'gris':
        case 'creme':
          if (x % 3 === 0 && (above === '.' || (y > 1 && g[y - 2][x] === '.'))) out = 'P';
          break;
        case 'smoking':
          if ((below === '.' && x >= 12) || y === GROUND || (c === 'h' && x >= 19)) out = 'W';
          break;
        case 'calico': {
          const h = hash(x >> 2, y >> 2) % 6;
          out = h < 2 ? 'P' : h === 2 ? 'Q' : 'F';
          break;
        }
        case 'siamois':
          if (c === 'h' || c === 't' || y === GROUND) out = 'P';
          break;
        case 'ecaille':
          if (hash(x, y) % 4 === 0) out = 'P';
          break;
        case 'brun':
          if (c === 'h' && x >= 20) out = 'P';
          break;
        default:
      }
      g[y][x] = out;
    }
  // Contour automatique
  const rows = g.map((r) => r.join(''));
  const h = rows.length + 2;
  const w = rows[0].length + 2;
  const at = (y: number, x: number) => (y >= 1 && y <= rows.length && x >= 1 && x <= rows[0].length ? rows[y - 1][x - 1] : '.');
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    let l = '';
    for (let x = 0; x < w; x++) {
      const c = at(y, x);
      l += c !== '.' ? c : [at(y - 1, x), at(y + 1, x), at(y, x - 1), at(y, x + 1)].some((n) => n !== '.' && n !== 'T' && n !== 'u' && n !== 'U') ? 'K' : '.';
    }
    out.push(l);
  }
  return {
    rows: out,
    pal: {
      K: '#1d1828', F: p.F, D: p.D, P: p.P ?? p.D, Q: p.Q ?? p.D, W: '#F7F3FF', E: p.E ?? '#1A1626',
      N: species === 'chien' ? '#2a2236' : '#ff8fb0', M: '#7a2a3a', T: '#ff8fb0', u: '#9d96ad', U: '#6f6982',
    },
  };
}

/* ---------- Comportements ---------- */

export interface Behavior {
  name: string;
  frames: string[];
  /** Durée d'une image, en millisecondes. */
  ms: number;
  /** Déplacement à chaque image, en pixels de la pièce (vers l'avant). */
  move?: number;
  /** Le bruit qu'il fait, écrit en pixels au-dessus de sa tête. */
  sound?: { text: string; style: WordStyle; until?: number };
}

const rep = (frames: string[], n: number) => Array.from({ length: n }, () => frames).flat();

export function behaviors(species: Species): Record<string, Behavior> {
  const dog = species === 'chien';
  return {
    marche: { name: 'marche', frames: rep(['marche:0', 'marche:1', 'marche:2', 'marche:3'], 4), ms: 130, move: 1 },
    attente: { name: 'attente', frames: [...rep(['attente:0', 'attente:1', 'attente:2', 'attente:3'], 2), 'attente:1:ferme', 'attente:1', 'attente:2', 'attente:3'], ms: dog ? 120 : 230 },
    assis: { name: 'assis', frames: [...rep(['assis:0:ouvert', 'assis:1:ouvert', 'assis:2:ouvert', 'assis:1:ouvert'], 3), 'assis:0:ferme', 'assis:0:ouvert'], ms: 240 },
    toilette: { name: 'toilette', frames: rep(['toilette:0', 'toilette:1'], 6), ms: 200, sound: dog ? undefined : { text: 'prrr', style: 'ronron' } },
    gratte: { name: 'gratte', frames: rep(['gratte:0', 'gratte:1'], 8), ms: 80 },
    etire: { name: 'etire', frames: ['etire:0', 'etire:1', 'etire:2', 'etire:2', 'etire:2', 'etire:1', 'etire:0'], ms: 260 },
    miaou: { name: 'miaou', frames: ['attente:0', 'attente:0:miaou', 'attente:0:miaou', 'attente:0:miaou', 'attente:0', 'attente:0', 'attente:0'], ms: 260, sound: dog ? { text: 'ouaf !', style: 'ouaf' } : { text: 'miaou', style: 'miaou' } },
    dodo: { name: 'dodo', frames: rep(['dodo:0', 'dodo:1'], 6), ms: 750, sound: { text: 'zzZ', style: 'dodo' } },
    chasse: { name: 'chasse', frames: rep(['chasse:0', 'chasse:1', 'chasse:2', 'chasse:3', 'chasse:4', 'chasse:5'], 3), ms: 150, sound: { text: '!', style: 'surprise', until: 7 } },
    herisse: { name: 'herisse', frames: ['herisse:0', 'herisse:1', 'herisse:2', 'herisse:3', 'herisse:2', 'herisse:3', 'herisse:2', 'herisse:3', 'herisse:1'], ms: 170, move: -0.6, sound: dog ? { text: 'grrr', style: 'colere' } : { text: 'pfff !', style: 'colere' } },
  };
}

/** Ce que l'animal fait ensuite, selon l'état de la pièce (et l'heure : la nuit, il dort). */
export function nextBehavior(level: 'ok' | 'todo' | 'urgent' | null, rand: () => number, night: boolean): string {
  if (night || level === null) return rand() < 0.85 ? 'dodo' : 'etire';
  const table: Record<'ok' | 'todo' | 'urgent', [string, number][]> = {
    ok: [['marche', 4], ['attente', 2], ['assis', 2], ['toilette', 2], ['gratte', 1], ['etire', 1], ['miaou', 1], ['dodo', 2]],
    todo: [['chasse', 4], ['assis', 2], ['marche', 2], ['gratte', 1], ['attente', 1]],
    urgent: [['herisse', 4], ['marche', 2], ['attente', 1], ['miaou', 1]],
  };
  const list = table[level];
  let r = rand() * list.reduce((s, [, w]) => s + w, 0);
  for (const [n, w] of list) {
    r -= w;
    if (r < 0) return n;
  }
  return list[0][0];
}

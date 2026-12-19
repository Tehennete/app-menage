import { useEffect, useRef, useState } from 'react';
import { lineOf, ramp } from './roomCanvas';
import { ICONS, Pixels } from './sprites';
import { TAG_ICONS } from './tagIcons';

/*
 * Les icônes des onglets du bas, en petits objets de jeu (16 × 16) : grises à l'arrêt, jaunes sur l'onglet ouvert,
 * avec une courte animation quand on l'ouvre. Lettres d'une image : L l'objet, d ses détails dans l'ombre,
 * w un reflet blanc qui passe, e un effet autour (gouttes, étincelles, traits de vitesse), . le vide.
 */
export type NavTab = 'menage' | 'courses' | 'finances' | 'nous' | 'bilan';
type G = string[];
const W = 16;

/** Une icône de 12 × 12 posée au milieu d'une image de 16 × 16 (la marge accueille le contour et les effets). */
const pad = (rows: string[]): G => {
  const top = Math.floor((W - rows.length) / 2), left = Math.floor((W - rows[0].length) / 2);
  return Array.from({ length: W }, (_, y) => {
    const r = rows[y - top];
    return r ? '.'.repeat(left) + r.replace(/[^.d]/g, 'L') + '.'.repeat(W - left - r.length) : '.'.repeat(W);
  });
};
const at = (g: G, x: number, y: number) => (y >= 0 && y < W && x >= 0 && x < W ? g[y][x] : '.');
const isObj = (c: string) => c === 'L' || c === 'd' || c === 'w';
/** Déplace l'objet (les effets ne suivent pas). */
const shift = (g: G, dx: number, dy: number): G =>
  Array.from({ length: W }, (_, y) => Array.from({ length: W }, (_, x) => (isObj(at(g, x - dx, y - dy)) ? at(g, x - dx, y - dy) : '.')).join(''));
/** Étire ou resserre l'objet autour de son centre (sx, sy : 1 = taille normale). */
const scale = (g: G, sx: number, sy: number): G =>
  Array.from({ length: W }, (_, y) =>
    Array.from({ length: W }, (_, x) => {
      const c = at(g, Math.round(7.5 + (x - 7.5) / sx), Math.round(7.5 + (y - 7.5) / sy));
      return isObj(c) ? c : '.';
    }).join(''),
  );
/** Ajoute des pixels d'effet là où il n'y a rien. */
const fx = (g: G, pts: [number, number][]): G => {
  const m = g.map((r) => r.split(''));
  for (const [x, y] of pts) if (m[y]?.[x] === '.') m[y][x] = 'e';
  return m.map((r) => r.join(''));
};
/** Un reflet en diagonale qui traverse l'objet. */
const glint = (g: G, d: number): G => g.map((r, y) => r.split('').map((c, x) => (isObj(c) && (x + y === d || x + y === d + 1) ? 'w' : c)).join(''));
const star = (x: number, y: number, big = false): [number, number][] => (big ? [[x, y], [x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] : [[x, y]]);

/* Ménage : un vaporisateur qui pschitte */
const SPRAY: G = [
    '................',
    '.....LLLLLLL....',
    '...LLLLLLLLL....',
    '...LL..LLLL.L...',
    '.......LLLL..L..',
    '.......LLLL.....',
    '......LLLLLL....',
    '.....LddddddL...',
    '.....LddddddL...',
    '.....LLLLLLLL...',
    '.....LLddLLLL...',
    '.....LLLLLLLL...',
    '.....LddddddL...',
    '.....LddddddL...',
    '.....LLLLLLLL...',
    '................',
  ];
const SPRAY_PRESSED: G = [
    '................',
    '.....LLLLLLL....',
    '...LLLLLLLLL....',
    '...LL..LLLLL....',
    '.......LLLL.L...',
    '.......LLLL.....',
    '......LLLLLL....',
    '.....LddddddL...',
    '.....LddddddL...',
    '.....LLLLLLLL...',
    '.....LLddLLLL...',
    '.....LLLLLLLL...',
    '.....LddddddL...',
    '.....LddddddL...',
    '.....LLLLLLLL...',
    '................',
  ];
const menage: G[] = [
  SPRAY,
  SPRAY_PRESSED,
  fx(SPRAY_PRESSED, [[1, 2], [2, 1], [1, 3], [0, 2]]),
  fx(SPRAY, [[0, 1], [0, 3], [1, 2], [0, 4], [1, 0]]),
  fx(SPRAY, [[0, 0], [0, 5], [0, 2]]),
  SPRAY,
];

/* Courses : le caddie file vers la droite, des traits de vitesse derrière lui, et revient */
const CART = pad(TAG_ICONS.cart);
const courses: G[] = [
  CART,
  fx(shift(CART, 1, 0), [[0, 5], [0, 8]]),
  fx(shift(CART, 1, -1), [[0, 4], [1, 4], [0, 7], [1, 7], [0, 10]]),
  fx(shift(CART, 1, 0), [[0, 5], [0, 8], [1, 11]]),
  shift(CART, 1, 0),
  CART,
];

/* Finances : la pièce fait un tour sur elle-même, puis brille */
const COIN = pad(TAG_ICONS.coin);
const finances: G[] = [COIN, scale(COIN, 0.6, 1), scale(COIN, 0.2, 1), scale(COIN, 0.6, 1), fx(glint(COIN, 9), star(14, 2, true)), fx(glint(COIN, 14), star(1, 13) .concat(star(14, 2))), COIN];

/* Foyer : le cœur bat deux fois */
const HEART = pad(ICONS.us);
const nous: G[] = [HEART, scale(HEART, 1.2, 1.2), HEART, fx(scale(HEART, 1.15, 1.15), star(14, 1).concat(star(1, 2))), HEART];

/* Bilan : la coupe saute, retombe, et un reflet la traverse */
const CUP = pad(ICONS.bilan);
const bilan: G[] = [CUP, shift(CUP, 0, -1), fx(shift(CUP, 0, -1), star(1, 3, true)), glint(CUP, 8), fx(glint(CUP, 13), star(14, 2, true)), fx(glint(CUP, 18), star(14, 2)), CUP];

export const NAV_FRAMES: Record<NavTab, G[]> = { menage, courses, finances, nous, bilan };

/** Le contour, le reflet et l'ombre d'une image : h reflet, b base, s ombre, o contour, w éclat, e effet. */
export function shadeFrame(g: G): G {
  return g.map((r, y) =>
    r
      .split('')
      .map((c, x) => {
        if (c === 'w') return 'w';
        if (c === 'L' || c === 'd') {
          if (c === 'd') return 's';
          if (!isObj(at(g, x, y - 1)) || !isObj(at(g, x - 1, y))) return 'h';
          if (!isObj(at(g, x, y + 1)) || !isObj(at(g, x + 1, y))) return 's';
          return 'b';
        }
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => isObj(at(g, x + dx, y + dy)))) return 'o';
        return c === 'e' ? 'e' : '.';
      })
      .join(''),
  );
}

export const NAV_GREY = '#a9b3c4';
export const NAV_YELLOW = '#ffd34d';
const STEP = 95;

/** L'icône d'un onglet : grise, ou jaune quand il est ouvert ; en s'ouvrant, elle joue son animation une fois. */
export function NavIcon({ tab, on, size = 30 }: { tab: NavTab; on: boolean; size?: number }) {
  const frames = NAV_FRAMES[tab];
  const [frame, setFrame] = useState(0);
  const was = useRef(on);
  useEffect(() => {
    const opened = on && !was.current;
    was.current = on;
    if (!opened || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setFrame(0);
      return;
    }
    let i = 0;
    setFrame(0);
    const t = window.setInterval(() => {
      i++;
      if (i >= frames.length) {
        window.clearInterval(t);
        setFrame(0);
        return;
      }
      setFrame(i);
    }, STEP);
    return () => window.clearInterval(t);
  }, [on, frames.length]);
  const color = on ? NAV_YELLOW : NAV_GREY;
  return (
    <Pixels
      id={`nav-${tab}-${frame}-${color}`}
      make={() => {
        const r = ramp(color);
        return { rows: shadeFrame(frames[frame]), pal: { h: r.hi, b: r.base, s: r.shade, o: lineOf(color), w: '#fffbe8', e: '#fff6dc' } };
      }}
      width={size}
    />
  );
}

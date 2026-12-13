import { type ReactNode, useEffect, useState } from 'react';

/* Le petit signe « réglages » posé sur le chat de l'en-tête, à la même taille de pixel que lui. */

export type HeadBadge = 'bulle' | 'engrenage';
const KEY = 'menage.headbadge';
const EVENT = 'menage-headbadge';

export function loadHeadBadge(): HeadBadge {
  try {
    return localStorage.getItem(KEY) === 'engrenage' ? 'engrenage' : 'bulle';
  } catch {
    return 'bulle';
  }
}

export function saveHeadBadge(b: HeadBadge) {
  try {
    localStorage.setItem(KEY, b);
  } catch {
    /* stockage indisponible : le choix vaut pour cette session */
  }
  window.dispatchEvent(new Event(EVENT));
}

/** Le choix de cet appareil, mis à jour partout dès qu'il change. */
export function useHeadBadge(): HeadBadge {
  const [b, setB] = useState(loadHeadBadge);
  useEffect(() => {
    const on = () => setB(loadHeadBadge());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return b;
}

type Pal = Record<string, string>;
const K = '#0f0d1a';

/** Ajoute un contour d'un pixel autour du dessin, comme sur les chats. */
function outline(rows: string[]): string[] {
  const h = rows.length + 2;
  const w = rows[0].length + 2;
  const g = Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => rows[y - 1]?.[x - 1] ?? '.'));
  return g.map((r, y) =>
    r.map((c, x) => {
      if (c !== '.') return c;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((g[y + dy]?.[x + dx] ?? '.') !== '.') return 'K';
      return '.';
    }).join(''),
  );
}

const shade = (rows: string[], test: (x: number, y: number) => boolean) => rows.map((r, y) => [...r].map((c, x) => (c === 'L' && test(x, y) ? 'O' : c)).join(''));

function Px({ rows, pal, u, x, y }: { rows: string[]; pal: Pal; u: number; x: number; y: number }) {
  const rects: ReactNode[] = [];
  rows.forEach((r, j) => {
    let i = 0;
    while (i < r.length) {
      const c = r[i];
      let k = i;
      while (k < r.length && r[k] === c) k++;
      if (c !== '.') rects.push(<rect key={i + '-' + j} x={i} y={j} width={k - i} height={1.02} fill={pal[c]} />);
      i = k;
    }
  });
  return (
    <svg className="headbadge" style={{ left: x * u, top: y * u }} width={rows[0].length * u} height={rows.length * u} viewBox={`0 0 ${rows[0].length} ${rows.length}`} shapeRendering="crispEdges" aria-hidden="true">
      {rects}
    </svg>
  );
}

const GEAR8 = ['...LL...', '.L.LL.L.', '..LLLL..', 'LLL..LLL', 'LLL..LLL', '..LLLL..', '.L.LL.L.', '...LL...'];
const GEAR5 = ['..L..', '.LLL.', 'LL.LL', '.LLL.', '..L..'];
const BUBBLE = ['..WWWWWWW..', '.WWWWWWWWW.', 'WWWWWWWWWWW', 'WWWWWWWWWWW', 'WWWWWWWWWWW', '.WWWWWWWWW.', '..WWWWWWW..'];
const GOLD_GEAR = shade(outline(GEAR8), (x, y) => x + y > 10);
const BUBBLE_ROWS = outline(BUBBLE);
const DOT_ROWS = outline(['WW', 'WW']);

/** `size` : la largeur du chat (24 pixels de dessin). */
export function HeadBadgeArt({ badge, size }: { badge: HeadBadge; size: number }) {
  const u = size / 24;
  if (badge === 'engrenage') return <Px rows={GOLD_GEAR} pal={{ L: '#ffc857', O: '#f2994a', K }} u={u} x={16} y={7} />;
  return (
    <>
      <Px rows={DOT_ROWS} pal={{ W: '#f3eeff', K }} u={u} x={21} y={-1} />
      <Px rows={BUBBLE_ROWS} pal={{ W: '#f3eeff', K }} u={u} x={20} y={-11} />
      <Px rows={GEAR5} pal={{ L: '#5b5578' }} u={u} x={24} y={-9} />
    </>
  );
}

import { type CSSProperties, useState } from 'react';
import type { Accessory, Coat, Level, Species } from '../engine/types';
import { type Mood, type Palette, catArt, coatUi, medalArt } from './catArt';
import { TAG_ICONS, itemRows } from './tagIcons';
import { lineOf, ramp } from './roomCanvas';

export type { Mood } from './catArt';
export { ACCESSORIES, ACCESSORY_IDS, COATS, COAT_IDS, coatLabel } from './catArt';

/* Pixel art rendu en SVG net à toutes les tailles. */

interface Rect { x: number; y: number; w: number; fill: string; op?: number }

function toRects(rows: string[], pal: Palette): Rect[] {
  const out: Rect[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const c = row[x];
      if (c === '.') { x++; continue; }
      let x2 = x;
      while (x2 < row.length && row[x2] === c) x2++;
      // « d » sans couleur à elle : la couleur du texte en demi-teinte (les icônes)
      out.push(pal[c] ? { x, y, w: x2 - x, fill: pal[c] } : c === 'd' ? { x, y, w: x2 - x, fill: 'currentColor', op: 0.45 } : { x, y, w: x2 - x, fill: 'currentColor' });
      x = x2;
    }
  });
  return out;
}

const cache = new Map<string, { rects: Rect[]; w: number; h: number }>();
function art(key: string, make: () => { rows: string[]; pal: Palette }) {
  let a = cache.get(key);
  if (!a) {
    const { rows, pal } = make();
    a = { rects: toRects(rows, pal), w: rows[0].length, h: rows.length };
    cache.set(key, a);
  }
  return a;
}

/** Une image en pixels, mise en cache par identifiant. */
export function Pixels({ id, make, width, label }: { id: string; make: () => { rows: string[]; pal: Palette }; width: number; label?: string }) {
  const a = art(id, make);
  return (
    <svg
      className="px-art"
      viewBox={`0 0 ${a.w} ${a.h}`}
      width={width}
      height={Math.round((width * a.h) / a.w)}
      shapeRendering="crispEdges"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {a.rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} fillOpacity={r.op} />
      ))}
    </svg>
  );
}

/* ---------- Chats ---------- */

export type Fur = Coat;

/** Couleur d'une personne dans l'interface (barres, prénoms), tirée de son chat. */
export const furColor = (fur: Coat): string => coatUi(fur);

interface CatProps { fur: Coat; acc?: Accessory; mood?: Mood; size?: number; label?: string; species?: Species; closed?: boolean }

export function Cat({ fur, acc = 'aucun', mood = 'normal', size = 24, label, species = 'chat', closed = false }: CatProps) {
  return <Pixels id={`${species}-${fur}-${mood}-${acc}${closed ? '-closed' : ''}`} make={() => catArt(fur, mood, acc, species, closed)} width={size} label={label} />;
}

let blinkSeed = 0;
/** Un chat qui cligne des yeux de temps en temps (chacun à son rythme). */
export function BlinkCat(props: CatProps) {
  const [delay] = useState(() => ((blinkSeed++ * 1.7) % 5) + 0.5);
  if (props.mood === 'sleep') return <Cat {...props} />;
  return (
    <span className="blinker" style={{ '--blink-delay': `${delay}s` } as CSSProperties}>
      <Cat {...props} />
      <span className="blink-lid" aria-hidden="true"><Cat {...props} label={undefined} closed /></span>
    </span>
  );
}

export const moodOf = (level: Level | null): Mood => level ?? 'ok';

export function Medal({ size = 44, label }: { size?: number; label?: string }) {
  return <Pixels id="medal" make={medalArt} width={size} label={label} />;
}

/* ---------- Icônes d'une couleur, qui prennent la couleur du texte ---------- */

export const ICONS = {
  paw: ['...TT.TT...', '...TT.TT...', 'TT.......TT', 'TT..TTT..TT', '...TTTTT...', '..TTTTTTT..', '..TTTTTTT..', '...TTTTT...'],
  today: ['.....LL.....', '.....LL.....', '.L........L.', '...LLLLLL...', '...LLLLLL...', 'LL.LLLLLL.LL', 'LL.LLLLLL.LL', '...LLLLLL...', '...LLLLLL...', '.L........L.', '.....LL.....', '.....LL.....'],
  rooms: ['.....LL.....', '....LLLL....', '...LLLLLL...', '..LLLLLLLL..', '.LLLLLLLLLL.', 'LLLLLLLLLLLL', '.LLLLLLLLLL.', '.LLLLLLLLLL.', '.LLLL..LLLL.', '.LLLL..LLLL.', '.LLLL..LLLL.', '.LLLL..LLLL.'],
  week: ['..LL....LL..', 'LLLLLLLLLLLL', 'LLLLLLLLLLLL', 'L..........L', 'L.LL.LL.LL.L', 'L.LL.LL.LL.L', 'L..........L', 'L.LL.LL.LL.L', 'L.LL.LL.LL.L', 'L..........L', 'LLLLLLLLLLLL', '............'],
  bilan: ['..LLLLLLLL..', 'LLLLLLLLLLLL', 'L.LLLLLLLL.L', 'L.LLLLLLLL.L', '.LLLLLLLLLL.', '..LLLLLLLL..', '...LLLLLL...', '....LLLL....', '.....LL.....', '.....LL.....', '...LLLLLL...', '..LLLLLLLL..'],
  gear: ['....LLLL....', '.LL.LLLL.LL.', '.LLLLLLLLLL.', '..LLLLLLLL..', 'LLLL....LLLL', 'LLL......LLL', 'LLL......LLL', 'LLLL....LLLL', '..LLLLLLLL..', '.LLLLLLLLLL.', '.LL.LLLL.LL.', '....LLLL....'],
  check: ['.........C', '........CC', '.......CC.', 'C.....CC..', 'CC...CC...', '.CC.CC....', '..CCC.....', '...C......'],
  heart: ['.HH.HH.', 'HHHHHHH', 'HHHHHHH', '.HHHHH.', '..HHH..', '...H...'],
  moon: ['....LLLL....', '..LLLL......', '.LLLL.......', '.LLL........', 'LLLL........', 'LLLL........', 'LLLL........', 'LLLLL.......', '.LLLLL....L.', '.LLLLLLLLLL.', '..LLLLLLLL..', '....LLLL....'],
  us: ['............', '.LLL...LLL..', 'LLLLL.LLLLL.', 'LLLLLLLLLLL.', 'LLLLLLLLLLL.', 'LLLLLLLLLLL.', '.LLLLLLLLL..', '..LLLLLLL...', '...LLLLL....', '....LLL.....', '.....L......', '............'],
  back: ['....L.....', '...LL.....', '..LLL.....', '.LLLLLLLLL', 'LLLLLLLLLL', 'LLLLLLLLLL', '.LLLLLLLLL', '..LLL.....', '...LL.....', '....L.....'],
  // Un chronomètre : le temps d'une tâche
  chrono: ['...LLL...', '....L...L', '..LLLLLL.', '.L.....L.', 'L.....L.L', 'L....L..L', 'L...L...L', 'L.......L', '.L.....L.', '..LLLLL..'],
  // Une cloche (un rappel prévu) et une flèche coudée (ce qui vient ensuite)
  bell: ['....L....', '...LLL...', '..LLLLL..', '..LLLLL..', '..LLLLL..', '.LLLLLLL.', '.LLLLLLL.', 'LLLLLLLLL', '.........', '...LLL...'],
  then: ['LL.......', 'LL.......', 'LL....L..', 'LL.....L.', 'LLLLLLLLL', 'LLLLLLLLL', '.......L.', '......L..'],
  close: ['LL......LL', 'LLL....LLL', '.LLL..LLL.', '..LLLLLL..', '...LLLL...', '...LLLL...', '..LLLLLL..', '.LLL..LLL.', 'LLL....LLL', 'LL......LL'],
};

export type IconName = keyof typeof ICONS | 'cart' | 'coin' | 'broom' | 'house' | 'loop';

export function Icon({ name, size = 24, label }: { name: IconName; size?: number; label?: string }) {
  const rows = (ICONS as Record<string, string[]>)[name] ?? TAG_ICONS[name] ?? TAG_ICONS.dots;
  return <Pixels id={`icon-${name}`} make={() => ({ rows, pal: {} })} width={size} label={label} />;
}

/** Une icône en petit objet de jeu, d'une couleur donnée (les onglets du bas). */
export function ItemIcon({ name, color, size = 26, label }: { name: IconName; color: string; size?: number; label?: string }) {
  const make = () => {
    const r = ramp(color);
    const rows = (ICONS as Record<string, string[]>)[name] ?? TAG_ICONS[name] ?? TAG_ICONS.dots;
    return { rows: itemRows(rows), pal: { h: r.hi, b: r.base, s: r.shade, o: lineOf(color) } };
  };
  return <Pixels id={`item-${name}-${color}`} make={make} width={size} label={label} />;
}

/** L'icône d'une étiquette : un petit objet en pixels de sa couleur (éclairé, cerné), ou sa petite image. */
export function TagIcon({ icon, color, size = 20, label }: { icon: string; color: string; size?: number; label?: string }) {
  if (icon.startsWith('data:')) return <img className="tag-img" src={icon} alt={label ?? ''} width={size} height={size} style={{ borderColor: color }} />;
  const make = () => {
    const r = ramp(color);
    return { rows: itemRows(TAG_ICONS[icon] ?? TAG_ICONS.dots), pal: { h: r.hi, b: r.base, s: r.shade, o: lineOf(color) } };
  };
  return (
    <span className="tag-icon" style={{ color, width: size, height: size }}>
      <Pixels id={`tag-${icon}-${color}`} make={make} width={size} label={label} />
    </span>
  );
}

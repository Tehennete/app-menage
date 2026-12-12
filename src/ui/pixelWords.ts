/*
 * Les onomatopées des animaux, écrites en pixel art : une petite police dessinée à la main,
 * lettres pleines avec un contour sombre, une ombre en bas de chaque trait, sans bulle.
 */
import type { Palette } from './catArt';

/** Chaque lettre sur 8 lignes : 0-1 hampes, 2-5 corps de la lettre, 6-7 jambages. */
const G: Record<string, string[]> = {
  m: ['.....', '.....', '####.', '#.#.#', '#.#.#', '#.#.#', '.....', '.....'],
  i: ['.', '#', '.', '#', '#', '#', '.', '.'],
  a: ['....', '....', '.###', '#..#', '#..#', '.###', '....', '....'],
  o: ['....', '....', '.##.', '#..#', '#..#', '.##.', '....', '....'],
  u: ['....', '....', '#..#', '#..#', '#..#', '.###', '....', '....'],
  p: ['....', '....', '###.', '#..#', '#..#', '###.', '#...', '#...'],
  f: ['.##', '#..', '###', '#..', '#..', '#..', '...', '...'],
  r: ['...', '...', '#.#', '##.', '#..', '#..', '...', '...'],
  g: ['....', '....', '.###', '#..#', '#..#', '.###', '...#', '###.'],
  z: ['....', '....', '####', '..#.', '.#..', '####', '....', '....'],
  Z: ['.....', '#####', '...#.', '..#..', '.#...', '#####', '.....', '.....'],
  h: ['#...', '#...', '###.', '#..#', '#..#', '#..#', '....', '....'],
  s: ['....', '....', '.###', '##..', '..##', '###.', '....', '....'],
  '!': ['#', '#', '#', '#', '.', '#', '.', '.'],
  '?': ['.##.', '#..#', '..#.', '.#..', '....', '.#..', '....', '....'],
  ' ': ['..', '..', '..', '..', '..', '..', '..', '..'],
  '♥': ['.....', '.....', '.#.#.', '#####', '#####', '.###.', '..#..', '.....'],
};

export type WordStyle = 'miaou' | 'ronron' | 'dodo' | 'colere' | 'surprise' | 'ouaf' | 'tendresse';

const STYLES: Record<WordStyle, { fill: string; shade: string; light: string; ink: string }> = {
  miaou: { fill: '#ffffff', shade: '#ffc2d6', light: '#ffffff', ink: '#2a2236' },
  ronron: { fill: '#ffd0e0', shade: '#ff9fbf', light: '#fff0f5', ink: '#2a2236' },
  dodo: { fill: '#cfeaff', shade: '#8fbfe8', light: '#ffffff', ink: '#1f2a4a' },
  colere: { fill: '#ff6b6b', shade: '#c93c3c', light: '#ffb3b3', ink: '#2a1020' },
  surprise: { fill: '#ffd76a', shade: '#e0a531', light: '#fff3c4', ink: '#2a2236' },
  ouaf: { fill: '#ffd76a', shade: '#e0a531', light: '#fff3c4', ink: '#2a2236' },
  tendresse: { fill: '#ff8fb0', shade: '#e0507a', light: '#ffd0e0', ink: '#2a1020' },
};

/** Une lettre seule, avec son contour (une case autour, diagonales comprises) : pour l'animer lettre par lettre. */
export function glyphArt(ch: string, style: WordStyle): { rows: string[]; pal: Palette } {
  const g = G[ch] ?? G['?'];
  const w = g[0].length + 2;
  const h = g.length + 2;
  const on = (x: number, y: number) => g[y - 1]?.[x - 1] === '#';
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    let line = '';
    for (let x = 0; x < w; x++) {
      if (on(x, y)) {
        // Le haut de chaque trait est éclairé, le bas dans l'ombre
        line += !on(x, y + 1) ? 'S' : !on(x, y - 1) ? 'L' : 'F';
      } else {
        let near = false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy)) near = true;
        line += near ? 'K' : '.';
      }
    }
    rows.push(line);
  }
  const s = STYLES[style];
  return { rows, pal: { F: s.fill, S: s.shade, L: s.light, K: s.ink } };
}

/** La largeur d'une lettre, en pixels de police (sans le contour). */
export const glyphWidth = (ch: string) => (G[ch] ?? G['?'])[0].length;
export const GLYPH_H = 8;

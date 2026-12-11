/*
 * Les animaux en pied, à l'échelle des pièces de l'appartement (1 pixel = 1 pixel de la pièce).
 * Les silhouettes sont dessinées en aplats ; le contour est ajouté automatiquement autour.
 * Légende : F pelage, D ombre, E œil, N nez.
 */
import type { Accessory, Coat, Level } from '../engine/types';
import { COATS, type Palette } from './catArt';

export type Pose = 'marche' | 'marche2' | 'assis' | 'assis2' | 'dodo' | 'herisse';

const POSES: Record<Pose, string[]> = {
  // De profil, tourné vers la droite : pattes écartées puis rassemblées
  marche: [
    'F..........F.F',
    'F.........FFFF',
    '.F.......FFFEF',
    '..FFFFFFFFFFFN',
    '..FFFFFFFFFFF.',
    '..D.D.....D.D.',
  ],
  marche2: [
    'F..........F.F',
    'F.........FFFF',
    '.F.......FFFEF',
    '..FFFFFFFFFFFN',
    '..FFFFFFFFFFF.',
    '...DD.....DD..',
  ],
  // Assis de face, la queue enroulée devant ; puis la queue qui bat
  assis: [
    '...F...F',
    '...FFFFF',
    '...FEFEF',
    '...FFNFF',
    '....FFF.',
    '...FFFFF',
    '...FFFFF',
    'F..FFFFF',
    'FFFFDFDF',
  ],
  assis2: [
    '...F...F',
    '...FFFFF',
    '...FEFEF',
    '...FFNFF',
    '....FFF.',
    '...FFFFF',
    'F..FFFFF',
    'F..FFFFF',
    '.FFFDFDF',
  ],
  // Roulé en boule, les yeux fermés
  dodo: [
    '.......F.F.',
    '...FFFFFFFF',
    '..FFFFFFDDF',
    '.FFFFFFFFFF',
    'DDDDDDDDDD.',
  ],
  // Le dos rond, le poil hérissé, la queue dressée
  herisse: [
    'F....F.F.F.....',
    'F...FFFFFFF.F.F',
    'F..FFFFFFFFFFFF',
    'F.FFFFFFFFFFFEF',
    '.FFF......FFFFN',
    '.FF........FF..',
    '.FF........FF..',
    '.DD........DD..',
  ],
};

/** Contour automatique : chaque case vide qui touche (en croix) une case pleine devient un trait. */
function outline(rows: string[]): string[] {
  const h = rows.length + 2;
  const w = rows[0].length + 2;
  const at = (y: number, x: number) => (y >= 1 && y <= rows.length && x >= 1 && x <= rows[0].length ? rows[y - 1][x - 1] : '.');
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    let line = '';
    for (let x = 0; x < w; x++) {
      const c = at(y, x);
      if (c !== '.') line += c;
      else line += [at(y - 1, x), at(y + 1, x), at(y, x - 1), at(y, x + 1)].some((n) => n !== '.') ? 'K' : '.';
    }
    out.push(line);
  }
  return out;
}

/** Version chien : pas d'oreilles pointues, une oreille qui tombe sur le côté de la tête. */
function asDog(rows: string[]): string[] {
  const g = rows.map((r) => [...r]);
  // Les pointes d'oreilles (rangée du haut, au-dessus de la tête) disparaissent
  const head = g.findIndex((r) => r.includes('E'));
  for (let y = 0; y < Math.max(1, head - 1); y++) for (let x = 0; x < g[y].length; x++) if (g[y][x] !== '.' && (g[y + 1]?.[x] === 'I' || g[y + 1]?.[x] === 'F') && x > g[y].length / 2 - 2) g[y][x] = '.';
  // Une oreille tombante, plus foncée, sur le côté de la tête
  const ear = g[head]?.findIndex((c, x) => c === 'F' && x > 1 && g[head][x - 1] === 'F' && g[head][x + 1] === 'E');
  if (head > 0 && ear && ear > 0) {
    g[head][ear - 1] = 'D';
    g[head - 1][ear - 1] = 'D';
  }
  return g.map((r) => r.join(''));
}

/** Le dessin d'un animal dans une pose, avec les couleurs de son pelage. */
export function petArt(fur: Coat, pose: Pose, species: 'chat' | 'chien' = 'chat', _acc: Accessory = 'aucun'): { rows: string[]; pal: Palette } {
  const def = COATS[fur] ?? COATS.gris;
  const base = POSES[pose];
  const rows = outline(species === 'chien' ? asDog(base) : base);
  return {
    rows,
    pal: { K: '#1d1828', F: def.pal.F, D: def.pal.D, E: def.pal.E ?? '#1A1626', N: species === 'chien' ? '#2a2236' : '#ff8fb0' },
  };
}

export const poseSize = (pose: Pose): { w: number; h: number } => ({ w: POSES[pose][0].length + 2, h: POSES[pose].length + 2 });

/** L'attitude d'un animal selon l'état de la pièce. */
export function attitude(level: Level | null, nap: boolean): 'balade' | 'sieste' | 'regarde' | 'herisse' {
  if (level === 'urgent') return 'herisse';
  if (level === 'todo') return 'regarde';
  if (level === 'ok') return nap ? 'sieste' : 'balade';
  return 'sieste';
}

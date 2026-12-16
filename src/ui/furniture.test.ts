import { describe, expect, it } from 'vitest';
import { Canvas, FABRIC, layer, lineOf, lumOf, panel, place, ramp } from './roomCanvas';
import * as F from './furniture';
import { ROOM_KINDS } from './roomKinds';
import { HD_H, HD_W, perchesOf, roomArtHD } from './roomHD';

const FLOOR = '#c98f5a';
/** Une toile couverte de parquet, et ce qu'un dessin y a changé. */
const blank = () => {
  const cv = new Canvas(64, 48);
  cv.rect(0, 0, 64, 48, FLOOR);
  return cv;
};
const changed = (cv: Canvas) => {
  const pts: [number, number][] = [];
  for (let y = 0; y < cv.h; y++) for (let x = 0; x < cv.w; x++) if (cv.get(x, y) !== FLOOR) pts.push([x, y]);
  return pts;
};
const box = (pts: [number, number][]) => ({ x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), y0: Math.min(...pts.map((p) => p[1])), y1: Math.max(...pts.map((p) => p[1])) });

describe('la toile des pièces', () => {
  it('les tons d’une matière vont du reflet au creux, et le trait est plus sombre que tout', () => {
    for (const base of [...Object.values(FABRIC), '#cf9a62', '#8a5a38', '#f3f0ea', '#aeb6c5', '#4a4f6c']) {
      const r = ramp(base);
      const lums = [r.hi, r.base, r.shade, r.deep, lineOf(r.deep)].map(lumOf);
      expect([base, lums.every((l, i) => i === 0 || l < lums[i - 1])]).toEqual([base, true]);
      // Le trait d'un meuble se détache du parquet comme du mur
      expect([base, lumOf(lineOf(base)) < 90]).toEqual([base, true]);
    }
  });

  it('un calque posé est cerné d’un trait de sa propre teinte, et projette une ombre', () => {
    const cv = blank();
    const L = layer(4, 3);
    panel(L, 0, 0, 4, 3, ramp('#6c8cd5'));
    place(cv, L, 10, 10, { shadow: true });
    // Le dessin lui-même
    expect(cv.get(11, 11)).toBe('#6c8cd5');
    // Le trait tout autour (pas dans les coins : le contour est arrondi)
    for (const [x, y] of [[9, 10], [14, 11], [10, 9], [13, 13]]) expect([x, y, lumOf(cv.get(x, y)!) < 80]).toEqual([x, y, true]);
    expect(cv.get(9, 9)).toBe(FLOOR);
    expect(cv.get(14, 13)).toBe(FLOOR);
    // Un trait bleu sombre, pas du noir
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(cv.get(9, 10)!.slice(i, i + 2), 16));
    expect(b).toBeGreaterThan(r);
    expect(b).toBeGreaterThan(g);
    // L'ombre : le parquet assombri sous le meuble
    expect(lumOf(cv.get(11, 14)!)).toBeLessThan(lumOf(FLOOR));
    // Un détail posé sur un meuble est cerné plus doucement
    const soft = blank();
    place(soft, L, 10, 10, { soft: true });
    expect(lumOf(soft.get(9, 10)!)).toBeGreaterThan(lumOf(cv.get(9, 10)!));
  });
});

describe('les meubles', () => {
  // Chaque meuble, où on le pose, et la place qu'il prend (contour et ombre compris)
  const pieces: [string, (cv: Canvas) => void, { x0: number; y0: number; x1: number; y1: number }][] = [
    ['lit', (cv) => F.bed(cv, 20, 10), { x0: 18, y0: 9, x1: 47, y1: 39 }],
    ['table de chevet', (cv) => F.nightstand(cv, 20, 20), { x0: 19, y0: 13, x1: 29, y1: 32 }],
    ['canapé', (cv) => F.sofa(cv, 10, 10, FABRIC.bleu), { x0: 9, y0: 9, x1: 42, y1: 30 }],
    ['fauteuil', (cv) => F.armchair(cv, 10, 10, FABRIC.violet), { x0: 9, y0: 9, x1: 26, y1: 26 }],
    ['table basse', (cv) => F.coffeeTable(cv, 10, 20), { x0: 9, y0: 17, x1: 28, y1: 29 }],
    ['arbre à chat', (cv) => F.catTree(cv, 10, 10), { x0: 9, y0: 9, x1: 24, y1: 33 }],
    ['frigo', (cv) => F.fridge(cv, 10, 5), { x0: 9, y0: 4, x1: 23, y1: 36 }],
    ['table', (cv) => F.table(cv, 10, 20, 20), { x0: 9, y0: 19, x1: 30, y1: 32 }],
    ['chaise', (cv) => F.chairSide(cv, 10, 20), { x0: 9, y0: 19, x1: 16, y1: 33 }],
    ['baignoire', (cv) => F.bathtub(cv, 10, 20), { x0: 9, y0: 16, x1: 40, y1: 34 }],
    ['lavabo', (cv) => F.sink(cv, 10, 10), { x0: 9, y0: 9, x1: 23, y1: 30 }],
    ['toilettes', (cv) => F.toilet(cv, 10, 10), { x0: 9, y0: 9, x1: 24, y1: 34 }],
    ['bureau', (cv) => F.desk(cv, 10, 20), { x0: 9, y0: 19, x1: 44, y1: 38 }],
    ['chaise de bureau', (cv) => F.officeChair(cv, 10, 10, FABRIC.bleu), { x0: 9, y0: 9, x1: 22, y1: 28 }],
    ['écran', (cv) => F.monitor(cv, 10, 10), { x0: 9, y0: 9, x1: 28, y1: 25 }],
    ['lave-linge', (cv) => F.washer(cv, 10, 10, '#7fc8ff'), { x0: 9, y0: 9, x1: 26, y1: 32 }],
    ['bac à litière', (cv) => F.litterBox(cv, 10, 20), { x0: 9, y0: 19, x1: 25, y1: 28 }],
    ['petite plante', (cv) => F.plant(cv, 10, 10, false, 0), { x0: 8, y0: 9, x1: 18, y1: 24 }],
    ['grande plante', (cv) => F.plant(cv, 10, 10, true, 1), { x0: 7, y0: 9, x1: 19, y1: 30 }],
  ];

  it('chaque meuble tient dans sa place, avec assez de pixels pour qu’on le reconnaisse', () => {
    for (const [name, draw, room] of pieces) {
      const cv = blank();
      draw(cv);
      const pts = changed(cv);
      const b = box(pts);
      expect([name, b.x0 >= room.x0, b.y0 >= room.y0, b.x1 <= room.x1, b.y1 <= room.y1, b]).toEqual([name, true, true, true, true, b]);
      expect([name, pts.length > 40]).toEqual([name, true]);
      // Un trait sombre cerne le meuble : parmi ce qui a changé, une part est très sombre
      const darkLine = pts.filter(([x, y]) => lumOf(cv.get(x, y)!) < 80).length;
      expect([name, darkLine >= 12]).toEqual([name, true]);
    }
  });

  it('un meuble se teint : le canapé, le lit et les plantes changent de couleur sans changer de forme', () => {
    const shape = (draw: (cv: Canvas) => void) => {
      const cv = blank();
      draw(cv);
      return JSON.stringify(changed(cv));
    };
    expect(shape((cv) => F.sofa(cv, 10, 10, FABRIC.bleu))).toBe(shape((cv) => F.sofa(cv, 10, 10, FABRIC.vert)));
    expect(shape((cv) => F.bed(cv, 20, 10, FABRIC.rose))).toBe(shape((cv) => F.bed(cv, 20, 10, '#8fd1a0')));
    // Cinq petites plantes et trois grandes, toutes différentes
    const kinds = (big: boolean, n: number) => new Set(Array.from({ length: n }, (_, k) => shape((cv) => F.plant(cv, 10, 10, big, k)))).size;
    expect(kinds(false, 5)).toBe(5);
    expect(kinds(true, 3)).toBe(3);
  });

  it('dans chaque pièce, les perchoirs tombent sur un meuble : pas sur le parquet nu ni en l’air', () => {
    for (const k of ROOM_KINDS) {
      const a = roomArtHD(k.id, 'ok', 'essai');
      const px: string[][] = Array.from({ length: HD_H }, () => Array<string>(HD_W).fill(''));
      for (const r of a.rects) for (let i = 0; i < r.w; i++) px[r.y][r.x + i] = r.fill;
      for (const p of perchesOf(k.id)) {
        // Sous les pattes, le long du perchoir, il y a autre chose qu'une seule couleur unie
        const under = new Set<string>();
        for (let x = p.x0; x <= p.x1; x++) for (const dy of [0, 1, 2]) if (px[p.y + dy]) under.add(px[p.y + dy][x]);
        expect([k.id, p.y, under.size >= 2]).toEqual([k.id, p.y, true]);
      }
    }
  });
});

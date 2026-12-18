import { describe, expect, it } from 'vitest';
import { TAG_ICONS, itemRows } from './tagIcons';

describe('icônes des étiquettes en objets', () => {
  it('chaque icône fait 12 × 12, et son objet 14 × 14, entièrement cerné', () => {
    for (const [name, rows] of Object.entries(TAG_ICONS)) {
      expect([name, rows.length, rows.every((r) => r.length === 12)]).toEqual([name, 12, true]);
      const g = itemRows(rows);
      expect(g.length).toBe(14);
      expect(g.every((r) => r.length === 14)).toBe(true);
      // Aucun pixel coloré ne touche le vide : le contour fait tout le tour
      for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
        if (!'hbs'.includes(g[y][x])) continue;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) expect(g[y + dy]?.[x + dx] ?? '.').not.toBe('.');
      }
    }
  });
  it('la lumière vient d\'en haut à gauche', () => {
    const g = itemRows(['LLL'.padEnd(12, '.'), 'LLL'.padEnd(12, '.'), 'LLL'.padEnd(12, '.'), ...Array(9).fill('.'.repeat(12))]);
    expect(g[1].slice(0, 5)).toBe('ohhho');
    expect(g[2].slice(0, 5)).toBe('ohbso');
    expect(g[3].slice(0, 5)).toBe('ohsso');
  });
});

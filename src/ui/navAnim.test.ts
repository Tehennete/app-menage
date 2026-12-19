import { describe, expect, it } from 'vitest';
import { NAV_FRAMES, shadeFrame } from './navAnim';

describe('icônes animées des onglets', () => {
  it('chaque image fait 16 × 16, commence et finit au repos, et l\'objet reste dans le cadre avec son contour', () => {
    for (const [tab, frames] of Object.entries(NAV_FRAMES)) {
      expect(frames.length).toBeGreaterThanOrEqual(4);
      expect(frames[frames.length - 1]).toEqual(frames[0]);
      for (const f of frames) {
        expect([tab, f.length, f.every((r) => r.length === 16)]).toEqual([tab, 16, true]);
        const s = shadeFrame(f);
        // un pixel de l'objet ne touche jamais le bord (le contour doit tenir)
        for (let y = 0; y < 16; y++) for (const x of [0, 15]) expect('hbsw'.includes(s[y][x])).toBe(false);
        for (const x of Array.from({ length: 16 }, (_, i) => i)) for (const y of [0, 15]) expect('hbsw'.includes(s[y][x])).toBe(false);
      }
    }
  });
  it('chaque animation bouge vraiment', () => {
    for (const frames of Object.values(NAV_FRAMES)) expect(new Set(frames.map((f) => f.join(''))).size).toBeGreaterThan(2);
  });
});

import { describe, expect, it } from 'vitest';
import { COATS } from './catArt';
import { PET_H, PET_W, behaviors, nextBehavior, petArtHD } from './catMotion';

describe('animaux animés', () => {
  it('chaque image de chaque comportement se dessine, à la bonne taille et avec des couleurs connues', () => {
    for (const species of ['chat', 'chien'] as const)
      for (const b of Object.values(behaviors(species)))
        for (const f of b.frames)
          for (const fur of Object.keys(COATS)) {
            const { rows, pal } = petArtHD(fur as never, f, species);
            expect(rows).toHaveLength(PET_H + 2);
            for (const r of rows) {
              expect(r).toHaveLength(PET_W + 2);
              for (const c of r) if (c !== '.') expect(pal[c], `${f} ${fur} ${c}`).toBeTruthy();
            }
          }
  });

  it("l'humeur suit la pièce : chasse aux moutons quand c'est sale, dos rond quand c'est urgent, sieste la nuit", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const count = (level: 'ok' | 'todo' | 'urgent' | null, night = false) => {
      const c: Record<string, number> = {};
      for (let i = 0; i < 2000; i++) {
        const b = nextBehavior(level, rand, night);
        c[b] = (c[b] ?? 0) + 1;
      }
      return c;
    };
    expect(count('todo').chasse).toBeGreaterThan(500);
    expect(count('urgent').herisse).toBeGreaterThan(700);
    expect(count('ok').herisse).toBeUndefined();
    expect(count('ok', true).dodo).toBeGreaterThan(1500);
    expect(Object.keys(behaviors('chat'))).toEqual(expect.arrayContaining(Object.keys(count('ok'))));
  });
});

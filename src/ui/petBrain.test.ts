import { describe, expect, it } from 'vitest';
import { Brain } from './petBrain';
import { perchesOf } from './roomHD';
import { smallPet } from './petSmall';

const run = (species: 'chat' | 'chien', level: 'ok' | 'todo' | 'urgent' | null, kind: 'salon' | 'cuisine' | 'bain', seconds: number, seed = 3) => {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const b = new Brain(species, { perches: perchesOf(kind), level, night: false, others: () => [] }, rand, { x: 30, y: 44 });
  const seen = new Set<string>();
  let maxUp = 0;
  for (let t = 0; t < seconds * 1000; t += 50) {
    b.tick(50);
    const v = b.view();
    expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
    expect(v.x).toBeGreaterThanOrEqual(0);
    expect(v.x).toBeLessThanOrEqual(64);
    expect(v.y).toBeGreaterThanOrEqual(0);
    expect(v.y).toBeLessThanOrEqual(48);
    seen.add(v.name);
    if (v.up) maxUp++;
    // Chaque image se dessine
    expect(smallPet('roux', v.name, v.k, species).length).toBe(18);
  }
  return { seen, maxUp, b };
};

describe('le cerveau des animaux', () => {
  it('un chat vit sa vie : marche, s’assoit, saute sur les meubles', () => {
    const { seen, maxUp } = run('chat', 'ok', 'salon', 240);
    for (const n of ['marche', 'assis', 'bond', 'atterrit']) expect(seen.has(n), n).toBe(true);
    expect(maxUp).toBeGreaterThan(0);
  });
  it('pièce à faire : il chasse les moutons de poussière', () => {
    expect(run('chat', 'todo', 'cuisine', 120).seen.has('guette')).toBe(true);
  });
  it('pièce urgente : dos rond', () => {
    expect(run('chat', 'urgent', 'bain', 120).seen.has('herisse')).toBe(true);
  });
  it('sans tâche : il dort', () => {
    expect(run('chat', null, 'salon', 60).seen.has('dodo')).toBe(true);
  });
  it('un chien renifle et ne monte pas sur la table', () => {
    const { seen, b } = run('chien', 'ok', 'cuisine', 240);
    expect(seen.has('renifle')).toBe(true);
    expect(b.perch).toBeNull();
  });
  it('on le touche : il réagit', () => {
    let s = 9;
    const b = new Brain('chat', { perches: [], level: 'ok', night: false, others: () => [] }, () => ((s = (s * 16807) % 2147483647) / 2147483647), { x: 30, y: 44 });
    b.tick(100);
    b.touch();
    const names = new Set<string>();
    for (let t = 0; t < 4000; t += 50) {
      b.tick(50);
      names.add(b.view().name);
    }
    expect(names.has('dos') || names.has('petrit')).toBe(true);
  });
});

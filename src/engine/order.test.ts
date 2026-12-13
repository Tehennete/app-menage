import { describe, expect, it } from 'vitest';
import { ensureCatalog, moveSection } from './catalog';
import { finishOneOffChrono, seedState, startOneOffChrono } from './actions';

describe('ordre du catalogue', () => {
  it('monte et descend une section parmi ses voisines seulement', () => {
    const s = ensureCatalog(seedState('2026-12-13'));
    const tops = (x: typeof s) => x.catSections.filter((c) => c.parent === null).sort((a, b) => a.order - b.order).map((c) => c.id);
    const before = tops(s);
    const moved = moveSection(s, before[1], -1);
    expect(tops(moved).slice(0, 2)).toEqual([before[1], before[0]]);
    expect(moveSection(s, before[0], -1)).toBe(s);
    const sub = s.catSections.filter((c) => c.parent === before[0]).sort((a, b) => a.order - b.order);
    const m2 = moveSection(s, sub[0].id, 1);
    const after = m2.catSections.filter((c) => c.parent === before[0]).sort((a, b) => a.order - b.order).map((c) => c.id);
    expect(after.slice(0, 2)).toEqual([sub[1].id, sub[0].id]);
    expect(tops(m2)).toEqual(before);
  });
});

describe('chrono des tâches ponctuelles', () => {
  it('enregistre la tâche avec la durée mesurée', () => {
    let s = seedState('2026-12-13');
    const p = s.people[0].id;
    s = startOneOffChrono(s, { name: 'Ranger la cave', roomId: null, hardness: 4 }, 1_000_000);
    expect(s.chrono).toMatchObject({ taskId: null, oneOff: { name: 'Ranger la cave', hardness: 4 } });
    s = finishOneOffChrono(s, [p], '2026-12-13', 1_000_000 + 47 * 60_000);
    expect(s.chrono).toBeNull();
    const e = s.log[s.log.length - 1];
    expect(e).toMatchObject({ oneOff: true, minutes: 47, by: [p], date: '2026-12-13' });
  });
});

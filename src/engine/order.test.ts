import { describe, expect, it } from 'vitest';
import { ensureCatalog, moveSection } from './catalog';
import { checkTask, finishOneOffChrono, seedState, startChrono, startOneOffChrono, stopChrono } from './actions';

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

describe('chronos', () => {
  it('enregistre la tâche ponctuelle avec la durée mesurée', () => {
    let s = seedState('2026-12-13');
    const p = s.people[0].id;
    s = startOneOffChrono(s, { name: 'Ranger la cave', roomId: null, hardness: 4 }, 1_000_000, 'c1');
    expect(s.chronos[0]).toMatchObject({ id: 'c1', taskId: null, oneOff: { name: 'Ranger la cave', hardness: 4 } });
    s = finishOneOffChrono(s, 'c1', [p], '2026-12-13', 1_000_000 + 47 * 60_000);
    expect(s.chronos).toEqual([]);
    const e = s.log[s.log.length - 1];
    expect(e).toMatchObject({ oneOff: true, minutes: 47, by: [p], date: '2026-12-13' });
  });

  it('plusieurs chronos tournent en même temps, chacun s\'arrête seul', () => {
    let s = seedState('2026-12-13');
    const [t1, t2] = s.tasks;
    s = startChrono(s, t1.id, 1000, 'a');
    s = startChrono(s, t1.id, 2000, 'dup'); // une tâche n'a qu'un chrono
    s = startChrono(s, t2.id, 3000, 'b');
    s = startOneOffChrono(s, { name: 'Cave', roomId: null, hardness: 3 }, 4000, 'c');
    expect(s.chronos.map((c) => c.id)).toEqual(['a', 'b', 'c']);
    s = checkTask(s, t1.id, [s.people[0].id], '2026-12-13', 5000, 10);
    expect(s.chronos.map((c) => c.id)).toEqual(['b', 'c']);
    s = stopChrono(s, 'c');
    expect(s.chronos.map((c) => c.id)).toEqual(['b']);
  });
});

describe("ordre des articles", () => {
  it('alphabétique par défaut, personnalisé avec les flèches', async () => {
    const { ensureCatalog, moveCatItem, setItemSort, sortCatItems, updateCatalogItem } = await import('./catalog');
    const { seedState } = await import('./actions');
    let s = ensureCatalog(seedState('2026-12-13'));
    const sec = s.catItems[0].section;
    const names = (x: typeof s) => sortCatItems(x, x.catItems.filter((i) => i.section === sec)).map((i) => i.name);
    const az = names(s);
    expect(az).toEqual([...az].sort((a, b) => a.localeCompare(b, 'fr')));
    s = setItemSort(s, 'custom');
    expect(names(s)).toEqual(az);
    const last = s.catItems.find((i) => i.name === az[az.length - 1])!;
    for (let k = 0; k < az.length; k++) s = moveCatItem(s, last.id, -1);
    expect(names(s)[0]).toBe(last.name);
    expect(names(setItemSort(s, 'alpha'))).toEqual(az);
    // Changé de rayon puis revenu : il repart à la fin
    const other = s.catItems.find((i) => i.section !== sec)!.section;
    s = updateCatalogItem(updateCatalogItem(s, last.id, { section: other }), last.id, { section: sec });
    expect(names(s)[az.length - 1]).toBe(last.name);
  });
});

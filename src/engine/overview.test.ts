import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import { addFromCatalog, ensureCatalog, findItem } from './catalog';
import { ensureTags, saveExpense } from './finance';
import { courseStats, monthsBetween, moneyStats, periodStart, usStats } from './overview';
import { addNote, addWish, setWishDone, toggleBought, toggleHeart, toggleLike } from './together';

const at = (d: string, h = 10) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`).getTime();

describe('bilan global', () => {
  it('découpe les périodes en mois entiers', () => {
    expect(periodStart('2026-12-11', 1)).toBe('2026-12-01');
    expect(periodStart('2026-12-11', 3)).toBe('2026-10-01');
    expect(periodStart('2026-03-11', 12)).toBe('2025-04-01');
    expect(monthsBetween('2026-10-01', '2026-12-11')).toEqual(['2026-10', '2026-11', '2026-12']);
  });

  it('compte les courses, les dépenses et la vie à plusieurs', () => {
    let s = ensureTags(ensureCatalog(seedState('2026-11-01')));
    const lait = findItem(s, 'lait')!.id;
    const pain = findItem(s, 'pain')!.id;
    for (const [d, who] of [['2026-11-03', 'p1'], ['2026-11-10', 'p2'], ['2026-12-02', 'p1']] as const) {
      s = addFromCatalog(s, lait, who, at(d, 9));
      s = addFromCatalog(s, pain, who, at(d, 9) + 1);
      for (const x of s.shop.filter((y) => !y.doneAt)) s = toggleBought(s, x.id, who, at(d));
    }
    const c = courseStats(s, '2026-11-01', '2026-11-30');
    expect(c).toMatchObject({ bought: 4, trips: 2, byPerson: { p1: 2, p2: 2 } });
    expect(c.topItems.map((x) => [x.label, x.count])).toEqual([['Lait', 2], ['Pain', 2]]);
    expect(c.bySection.map((x) => x.label)).toEqual(['Alimentation']);

    s = saveExpense(s, { kind: 'depense', name: 'Courses', date: '2026-11-03', amount: 4000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: 'tag-courses', split: { mode: 'egal', people: ['p1', 'p2'] } }, 'p1', 1);
    s = saveExpense(s, { kind: 'depense', name: 'Ciné', date: '2026-12-01', amount: 2000, currency: 'EUR', rate: 1, paidBy: 'p2', tag: 'tag-sorties', split: { mode: 'egal', people: ['p1', 'p2'] } }, 'p2', 2);
    s = saveExpense(s, { kind: 'remboursement', name: '', date: '2026-12-02', amount: 1000, currency: 'EUR', rate: 1, paidBy: 'p2', tag: null, split: { mode: 'egal', people: ['p1'] } }, 'p2', 3);
    const m = moneyStats(s, '2026-10-01', '2026-12-11');
    expect(m.total).toBe(6000);
    expect(m.months).toEqual([{ month: '2026-10', total: 0 }, { month: '2026-11', total: 4000 }, { month: '2026-12', total: 2000 }]);
    expect(m.byTag.map((t) => t.tag)).toEqual(['tag-courses', 'tag-sorties']);
    expect(m.byPerson).toEqual({ p1: { paid: 4000, share: 3000 }, p2: { paid: 2000, share: 3000 } });

    s = addWish(s, 'Expo', 'p1', at('2026-11-05'));
    s = addWish(s, 'Resto libanais', 'p2', at('2026-11-06'));
    s = toggleLike(s, s.wishes[1].id, 'p1');
    s = setWishDone(s, s.wishes[0].id, true, at('2026-11-20'));
    s = addNote(s, 'p1', 'p2', 'Coucou', at('2026-11-07'));
    s = toggleHeart(s, s.notes[0].id, 'p2');
    const u = usStats(s, '2026-11-01', '2026-11-30');
    expect(u).toMatchObject({ wishesAdded: 2, notesBy: { p1: 1 }, heartsTo: { p1: 1 } });
    expect(u.wishesDone).toEqual([{ text: 'Expo', date: '2026-11-20' }]);
    expect(u.waiting).toEqual([{ text: 'Resto libanais', likes: 2 }]);
  });
});

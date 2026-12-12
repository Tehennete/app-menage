import { describe, expect, it } from 'vitest';
import { checkTask, seedState } from './actions';
import { ensureTags, saveExpense } from './finance';
import { saveHealth } from './health';
import { monthBounds, monthSummary, shiftMonth, summaryText } from './summary';

describe('résumé du mois', () => {
  it('bornes et navigation', () => {
    expect(monthBounds('2026-02')).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });

  it('rassemble ménage, dépenses et animaux, et se partage en texte', () => {
    let s = seedState('2026-11-02');
    const [a, b] = s.people.map((p) => p.id);
    s = checkTask(s, s.tasks[0].id, [a], '2026-11-03', Date.parse('2026-11-03T10:00:00'), 20);
    s = saveExpense(ensureTags(s), { kind: 'depense', name: 'Courses', date: '2026-11-04', amount: 6000, currency: 'EUR', rate: 1, paidBy: a, tag: 'tag-courses', split: { mode: 'egal', people: [a, b ?? a] } }, a, 1);
    s = { ...s, animals: [{ id: 'm', name: 'Mimi', species: 'chat', fur: 'roux' }], health: [] };
    s = saveHealth(s, { animal: 'm', kind: 'poids', date: '2026-10-01', grams: 4000 }, a, 1);
    s = saveHealth(s, { animal: 'm', kind: 'poids', date: '2026-11-20', grams: 4200 }, a, 2);
    s = saveHealth(s, { animal: 'm', kind: 'sortie', date: '2026-11-21', minutes: 30 }, a, 3);
    const m = monthSummary(s, '2026-11');
    expect(m.chores.tasks).toBe(1);
    expect(m.money.total).toBe(6000);
    expect(m.animals[0]).toMatchObject({ weight: { grams: 4200, delta: 200 }, outings: 1, outingMinutes: 30 });
    const text = summaryText(s, m);
    expect(text).toContain('novembre 2026');
    expect(text).toContain('Mimi : 4,2 kg (+200 g), 1 sortie (30 min).');
    expect(monthSummary(s, '2026-08').empty).toBe(true);
  });
});

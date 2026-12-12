import { describe, expect, it } from 'vitest';
import { addMonths, dueText, formatWeight, outingsWeek, parseWeight, reminders, saveHealth, usualNext, weightTrend } from './health';
import { balances } from './finance';
import type { AppState } from './types';

const base = (): AppState =>
  ({
    people: [{ id: 'h', name: 'Hugo' }, { id: 'j', name: 'Jennifer' }],
    animals: [{ id: 'mimi', name: 'Mimi', species: 'chat', fur: 'roux' }],
    health: [],
    expenses: [],
    tags: [],
    finance: { currency: 'EUR' },
  }) as unknown as AppState;

describe('carnet de santé', () => {
  it('lit et écrit les poids', () => {
    expect(parseWeight('4,2')).toBe(4200);
    expect(parseWeight('850 g')).toBe(850);
    expect(parseWeight('850')).toBe(850);
    expect(parseWeight('12.5 kg')).toBe(12500);
    expect(parseWeight('abc')).toBeNull();
    expect(formatWeight(4200)).toBe('4,2 kg');
    expect(formatWeight(850)).toBe('850 g');
  });

  it('suit l’évolution du poids', () => {
    let s = base();
    s = saveHealth(s, { animal: 'mimi', kind: 'poids', date: '2026-10-01', grams: 4100 }, 'h', 1);
    s = saveHealth(s, { animal: 'mimi', kind: 'poids', date: '2026-12-01', grams: 4350 }, 'h', 2);
    expect(weightTrend(s, 'mimi')).toEqual({ last: 4350, delta: 250, date: '2026-12-01' });
  });

  it('les rappels : le plus récent du même vaccin remplace le précédent', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(usualNext('vaccin', 'Typhus et coryza', 'chat', '2026-03-10')).toBe('2027-03-10');
    expect(usualNext('soin', 'Vermifuge', 'chat', '2026-12-01')).toBe('2027-03-01');
    let s = base();
    s = saveHealth(s, { animal: 'mimi', kind: 'vaccin', date: '2025-12-10', name: 'Typhus et coryza', next: '2026-12-10' }, 'h', 1);
    s = saveHealth(s, { animal: 'mimi', kind: 'soin', date: '2026-11-01', name: 'Vermifuge', next: '2027-02-01' }, 'h', 2);
    let r = reminders(s, '2026-12-12');
    expect(r.map((x) => [x.entry.name, x.days, x.level])).toEqual([['Typhus et coryza', -2, 'urgent'], ['Vermifuge', 51, 'plus-tard']]);
    expect(dueText(-2)).toBe('en retard de 2 jours');
    s = saveHealth(s, { animal: 'mimi', kind: 'vaccin', date: '2026-12-12', name: 'typhus et Coryza', next: '2027-12-12' }, 'h', 3);
    r = reminders(s, '2026-12-12');
    expect(r[0].entry.name).toBe('Vermifuge');
    expect(r).toHaveLength(2);
  });

  it('une visite avec un coût peut aller dans les finances', () => {
    const s = saveHealth(base(), { animal: 'mimi', kind: 'veto', date: '2026-12-12', name: 'Contrôle', cost: 6500 }, 'h', 1, undefined, { expenseBy: 'h' });
    expect(s.expenses).toHaveLength(1);
    expect(s.expenses[0]).toMatchObject({ name: 'Véto Mimi · Contrôle', amount: 6500, tag: 'tag-animaux', paidBy: 'h' });
    expect(s.health[0].expense).toBe(s.expenses[0].id);
    expect(balances(s).j).toBe(-3250);
    // Modifier le coût met la même dépense à jour
    const s2 = saveHealth(s, { ...s.health[0], cost: 7000 }, 'h', 2, s.health[0].id, { expenseBy: 'h' });
    expect(s2.expenses).toHaveLength(1);
    expect(s2.expenses[0].amount).toBe(7000);
  });

  it('compte les sorties de la semaine', () => {
    let s = base();
    for (const [d, m] of [['2026-12-12', 30], ['2026-12-08', 20], ['2026-12-01', 60]] as const) s = saveHealth(s, { animal: 'mimi', kind: 'sortie', date: d, minutes: m }, 'h', 1);
    expect(outingsWeek(s, 'mimi', '2026-12-12')).toEqual({ count: 2, minutes: 50 });
  });
});

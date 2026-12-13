import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import { balances, saveExpense } from './finance';
import { equalRemaining, materializeRecurring, netIncome, nextOccurrence, occurrence, periodShare, proportional, ruleApplies, saveRecurring, setIncome, setRule, setTax, sharesIn, windowOf } from './share';
import type { AppState, Expense } from './types';

const base = (): AppState => {
  const s = seedState('2026-12-13');
  return { ...s, expenses: [], incomes: [], taxes: [], recurring: [], finance: { currency: 'EUR' } };
};
const spend = (s: AppState, amount: number, date: string, mode: 'foyer' | 'egal' = 'foyer', paidBy = 'p1', tag: string | null = 'tag-logement') =>
  saveExpense(s, { kind: 'depense', name: 'x', date, amount, currency: 'EUR', rate: 1, paidBy, tag, split: { mode, people: ['p1', 'p2'] } }, 'p1', 1);

describe('répartition selon les revenus', () => {
  it('même reste et prorata', () => {
    expect(equalRemaining([300000, 200000], 150000)).toEqual([125000, 25000]);
    expect(equalRemaining([500000, 100000], 150000)).toEqual([150000, 0]); // l'autre ne paie rien, sans paie négative
    expect(proportional([300000, 200000], 150000)).toEqual([90000, 60000]);
  });

  it('périodes', () => {
    expect(windowOf('mois', '2026-12')).toEqual(['2026-12']);
    expect(windowOf('glissant', '2026-01')).toEqual(['2025-11', '2025-12', '2026-01']);
    expect(windowOf('trimestre', '2026-05')).toEqual(['2026-04', '2026-05', '2026-06']);
  });

  it('revenus manquants remplacés par la moyenne, impôt réparti sur l’année', () => {
    let s = base();
    s = setIncome(s, 'p1', '2026-10', 300000, 1);
    s = setIncome(s, 'p1', '2026-12', 100000, 1);
    expect(netIncome(s, 'p1', ['2026-10', '2026-11', '2026-12'])).toBe(600000);
    s = setTax(s, 'p1', '2026', 120000, 1);
    expect(netIncome(s, 'p1', ['2026-12'])).toBe(90000);
    expect(netIncome(s, 'p2', ['2026-12'])).toBeNull();
  });

  it("l'exemple : 3 000 / 2 000 €, 1 500 € de dépenses communes", () => {
    let s = setRule(base(), { mode: 'revenus', period: 'mois', blend: 0 });
    s = setIncome(setIncome(s, 'p1', '2026-12', 300000, 1), 'p2', '2026-12', 200000, 1);
    s = spend(s, 100000, '2026-12-01');
    s = spend(s, 50000, '2026-12-05', 'foyer', 'p2');
    const at = (blend: number) => periodShare(setRule(s, { blend }), '2026-12');
    expect(at(0).pays).toEqual({ p1: 90000, p2: 60000 });
    expect(at(100).pays).toEqual({ p1: 125000, p2: 25000 });
    expect(at(100).keeps).toEqual({ p1: 175000, p2: 175000 });
    expect(at(50).pays).toEqual({ p1: 107500, p2: 42500 });
    // chaque dépense de la période suit la même part
    const s2 = setRule(s, { blend: 100 });
    expect(sharesIn(s2, s2.expenses[0])).toEqual({ p1: 83333, p2: 16667 });
    // soldes : Hugo a avancé 1 000, doit 1 250 ; Jennifer a avancé 500, doit 250
    expect(balances(s2)).toMatchObject({ p1: -25000, p2: 25000 });
  });

  it('sans revenus saisis : 50/50 en attendant ; les autres divisions ne bougent pas', () => {
    let s = setRule(base(), { mode: 'revenus', period: 'glissant' });
    s = setIncome(s, 'p1', '2026-12', 300000, 1);
    s = spend(s, 1000, '2026-12-01');
    s = spend(s, 1000, '2026-12-02', 'egal');
    const p = periodShare(s, '2026-12');
    expect(p.missing).toEqual(['p2']);
    expect(sharesIn(s, s.expenses[0])).toEqual({ p1: 500, p2: 500 });
    expect(sharesIn(s, s.expenses[1])).toEqual({ p1: 500, p2: 500 });
  });

  it('pourcentage fixe et étiquettes concernées', () => {
    let s = setRule(base(), { mode: 'fixe', fixed: { p1: 6500, p2: 3500 }, tags: ['tag-logement'] });
    s = spend(s, 1000, '2026-12-01');
    expect(sharesIn(s, s.expenses[0])).toEqual({ p1: 650, p2: 350 });
    expect(ruleApplies(s, 'tag-logement')).toBe(true);
    expect(ruleApplies(s, 'tag-resto')).toBe(false);
    expect(ruleApplies(setRule(s, { mode: 'egal' }), 'tag-logement')).toBe(false);
  });
});

describe('dépenses récurrentes', () => {
  it('échéances le même jour, ramenées au dernier jour du mois', () => {
    expect(occurrence({ start: '2026-01-31', every: 'mois' }, 1)).toBe('2026-02-28');
    expect(occurrence({ start: '2026-01-31', every: 'trimestre' }, 1)).toBe('2026-04-30');
    expect(occurrence({ start: '2026-03-05', every: 'annee' }, 2)).toBe('2028-03-05');
  });

  it("s'ajoutent une fois chacune, même lancées deux fois ; une échéance supprimée ne revient pas", () => {
    let s = saveRecurring(base(), { name: 'Loyer', amount: 90000, tag: 'tag-logement', paidBy: 'p1', split: { mode: 'foyer', people: ['p1', 'p2'] }, every: 'mois', start: '2026-10-05' }, 1, 'r1');
    s = materializeRecurring(s, '2026-12-13', 2);
    expect(s.expenses.map((e: Expense) => e.date)).toEqual(['2026-10-05', '2026-11-05', '2026-12-05']);
    expect(s.expenses[0]).toMatchObject({ id: 'rec-r1-2026-10-05', recurring: 'r1', amount: 90000, split: { mode: 'foyer' } });
    expect(materializeRecurring(s, '2026-12-13', 3)).toBe(s);
    s = { ...s, expenses: s.expenses.slice(1) };
    s = materializeRecurring(s, '2027-01-05', 4);
    expect(s.expenses.map((e: Expense) => e.date)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
    expect(nextOccurrence(s.recurring[0])).toBe('2027-02-05');
  });

  it('en pause ou terminée : rien de nouveau', () => {
    let s = saveRecurring(base(), { name: 'Netflix', amount: 1399, tag: null, paidBy: 'p2', split: { mode: 'egal', people: ['p1', 'p2'] }, every: 'mois', start: '2026-12-01', end: '2026-12-31' }, 1, 'n');
    s = materializeRecurring(s, '2027-03-01', 2);
    expect(s.expenses).toHaveLength(1);
    s = saveRecurring(s, { name: 'Box', amount: 3000, tag: null, paidBy: 'p1', split: { mode: 'egal', people: ['p1'] }, every: 'mois', start: '2026-12-01', paused: true }, 3, 'b');
    expect(materializeRecurring(s, '2027-03-01', 4).expenses).toHaveLength(1);
  });
});

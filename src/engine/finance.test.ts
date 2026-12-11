import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import {
  apportion, balances, pairDebts, personTotals, deleteTag, ensureTags, evenValues, formatMoney, homeAmount, monthByTag, parseMoney, recordTransfer, redistribute,
  saveExpense, settle, sharesOf, splitGap,
} from './finance';
import type { AppState, Expense } from './types';

const base = (): AppState => {
  const s = seedState('2026-12-07');
  return ensureTags({ ...s, people: [...s.people, { id: 'p3', name: 'Coloc', fur: 'noir' }] });
};
const all = ['p1', 'p2', 'p3'];
const exp = (over: Partial<Expense>): Expense => ({
  id: 'x', kind: 'depense', name: 'X', date: '2026-12-07', amount: 1000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null,
  split: { mode: 'egal', people: all }, by: null, at: 1, ...over,
});

describe('finances', () => {
  it('lit et écrit les montants, devise par devise', () => {
    expect(parseMoney('12,5', 'EUR')).toBe(1250);
    expect(parseMoney('1 200', 'JPY')).toBe(1200);
    expect(parseMoney('abc', 'EUR')).toBeNull();
    expect(formatMoney(1250, 'EUR').replace(/\s/g, ' ')).toBe('12,50 €');
    expect(apportion(1000, [1, 1, 1])).toEqual([334, 333, 333]);
  });

  it('divise égal, en pourcentage ou en montants, sans perdre de centime', () => {
    expect(sharesOf(exp({}))).toEqual({ p1: 334, p2: 333, p3: 333 });
    expect(sharesOf(exp({ split: { mode: 'pourcent', people: ['p1', 'p2'], values: { p1: 7000, p2: 3000 } } }))).toEqual({ p1: 700, p2: 300 });
    expect(sharesOf(exp({ split: { mode: 'montant', people: ['p1', 'p2'], values: { p1: 250, p2: 750 } } }))).toEqual({ p1: 250, p2: 750 });
  });

  it('quand on change une part, les autres se mettent à jour', () => {
    let v = evenValues(all, 10000);
    expect(v).toEqual({ p1: 3334, p2: 3333, p3: 3333 });
    v = redistribute(all, v, 10000, [], 'p1', 5000); // Hugo 50 %, les deux autres se partagent le reste
    expect(v).toEqual({ p1: 5000, p2: 2500, p3: 2500 });
    v = redistribute(all, v, 10000, ['p1'], 'p2', 4000); // Hugo déjà réglé : seul le dernier bouge
    expect(v).toEqual({ p1: 5000, p2: 4000, p3: 1000 });
    expect(splitGap({ mode: 'pourcent', people: all, values: v }, 0)).toBe(0);
    const m = redistribute(['p1', 'p2'], evenValues(['p1', 'p2'], 4590), 4590, [], 'p2', 1000);
    expect(m).toEqual({ p1: 3590, p2: 1000 });
  });

  it('calcule les soldes, en devise étrangère aussi, et qui rembourse qui', () => {
    let s = base();
    // Hugo paie 90 € de courses pour tous, Jennifer 30 € de resto pour elle et Hugo
    s = saveExpense(s, { kind: 'depense', name: 'Courses', date: '2026-12-01', amount: 9000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: 'tag-courses', split: { mode: 'egal', people: all } }, 'p1', 1);
    s = saveExpense(s, { kind: 'depense', name: 'Resto', date: '2026-12-02', amount: 3000, currency: 'EUR', rate: 1, paidBy: 'p2', tag: 'tag-resto', split: { mode: 'egal', people: ['p1', 'p2'] } }, 'p2', 2);
    // Le coloc paie 20 $ (à 0,90 €) pour lui seul : ça ne change rien aux comptes
    s = saveExpense(s, { kind: 'depense', name: 'Livre', date: '2026-12-03', amount: 2000, currency: 'USD', rate: 0.9, paidBy: 'p3', tag: null, split: { mode: 'egal', people: ['p3'] } }, 'p3', 3);
    expect(homeAmount(s.expenses[2], 'EUR')).toBe(1800);
    let b = balances(s);
    expect(b).toEqual({ p1: 4500, p2: -1500, p3: -3000 });
    // Entre chaque paire : Jennifer doit 30 à Hugo, Hugo lui doit 15 pour le resto, donc 15 net ; Sam doit 30 à Hugo
    expect(pairDebts(s)).toEqual([{ from: 'p3', to: 'p1', amount: 3000 }, { from: 'p2', to: 'p1', amount: 1500 }]);
    expect(personTotals(s)).toMatchObject({ p1: { paid: 9000, share: 4500 }, p2: { paid: 3000, share: 4500 }, p3: { paid: 1800, share: 4800 } });
    const plan = settle(b);
    expect(plan).toEqual([{ from: 'p3', to: 'p1', amount: 3000 }, { from: 'p2', to: 'p1', amount: 1500 }]);
    for (const t of plan) s = recordTransfer(s, t, '2026-12-05', null, 9);
    b = balances(s);
    expect(Object.values(b).every((x) => x === 0)).toBe(true);
    expect(pairDebts(s)).toEqual([]);
    expect(monthByTag(s, '2026-12')).toEqual([{ tag: 'tag-courses', total: 9000 }, { tag: 'tag-resto', total: 3000 }, { tag: null, total: 1800 }]);
    s = deleteTag(s, 'tag-resto');
    expect(s.expenses[1].tag).toBeNull();
  });

  it('remet une division incomplète à l’échelle à l’enregistrement', () => {
    const s = saveExpense(base(), { kind: 'depense', name: '', date: '2026-12-01', amount: 1000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null, split: { mode: 'montant', people: ['p1', 'p2'], values: { p1: 300, p2: 300 } } }, null, 1);
    expect(s.expenses[0].split.values).toEqual({ p1: 500, p2: 500 });
    expect(s.expenses[0].name).toBe('Dépense');
  });
});

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedState } from './actions';
import { balances, saveExpense } from './finance';
import {
  compareGoals, confirmIncome, equalRemaining, gapOf, incomesDue, lastReminder, materializeRecurring, migrateRule, netIncome, nextOccurrence, nextReminder, occurrence,
  periodShare, proportional, reminderDay, reminderLabel, ruleApplies, ruleOf, saveRecurring, setIncome, setRule, setTax, sharesIn, targetGap, windowOf,
} from './share';
import type { AppState, Expense, IncomeReminder } from './types';

// Une règle vaut à partir du mois où on la change : les exemples se passent en décembre 2026
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-15T12:00:00'));
});
afterAll(() => {
  vi.useRealTimers();
});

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

  it('un mois non saisi reprend les derniers revenus saisis, impôt réparti sur l’année', () => {
    let s = base();
    s = setIncome(s, 'p1', '2026-10', 300000, 1);
    s = setIncome(s, 'p1', '2026-12', 100000, 1);
    // Novembre n'est pas saisi : il reprend octobre
    expect(netIncome(s, 'p1', ['2026-10', '2026-11', '2026-12'])).toBe(700000);
    // Avant la toute première saisie : la moyenne des mois connus
    expect(netIncome(s, 'p1', ['2026-09', '2026-10'])).toBe(600000);
    // Une mise à jour tous les trois mois suffit : janvier et février reprennent décembre
    expect(netIncome(s, 'p1', ['2027-02'])).toBe(100000);
    // Six mois glissants : septembre (avant toute saisie) prend la moyenne des cinq autres
    expect(netIncome(s, 'p1', windowOf('glissant6', '2027-02'))).toBe(((300000 * 2 + 100000 * 3) / 5) * 6);
    s = setTax(s, 'p1', '2026', 120000, 1);
    expect(netIncome(s, 'p1', ['2026-12'])).toBe(90000);
    expect(netIncome(s, 'p2', ['2026-12'])).toBeNull();
  });

  it("l'exemple : 3 000 / 2 000 €, 1 500 € de dépenses communes", () => {
    // L'ancien curseur (avant l'objectif réglable) : toujours compris pour les foyers pas encore mis à jour
    let s = setRule(base(), { mode: 'revenus', period: 'mois', blend: 0, goal: undefined });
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

describe('objectif : celui qui gagne le plus garde X % de plus', () => {
  const round = (a: number[]) => a.map(Math.round);
  it('vise l’écart demandé entre ce qu’il reste à chacun', () => {
    // 3 000 / 2 000 €, 1 500 € de dépenses : il reste 3 500 € à partager en 1,10 + 1
    expect(round(targetGap([300000, 200000], 150000, 10))).toEqual([116667, 33333]);
    // 0 % : le même reste ; l’écart des revenus (+50 %) : le prorata
    expect(round(targetGap([300000, 200000], 150000, 0))).toEqual(equalRemaining([300000, 200000], 150000));
    expect(round(targetGap([300000, 200000], 150000, 50))).toEqual(proportional([300000, 200000], 150000));
    // L’ordre des personnes ne compte pas
    expect(round(targetGap([200000, 300000], 150000, 10))).toEqual([33333, 116667]);
  });

  it('personne ne paie moins que rien, et tout reste payé', () => {
    // Peu de dépenses : même en payant tout, celui qui gagne plus garde plus que +10 %
    expect(targetGap([300000, 200000], 50000, 10)).toEqual([50000, 0]);
    // Trois personnes : celle du milieu est entre les deux
    const pay = targetGap([400000, 300000, 200000], 300000, 20);
    expect(Math.round(pay.reduce((a, b) => a + b, 0))).toBe(300000);
    const keep = [400000, 300000, 200000].map((v, i) => v - pay[i]);
    expect(keep[0] / keep[2]).toBeCloseTo(1.2, 6);
    expect(keep[1] / keep[2]).toBeCloseTo(1.1, 6);
    // Plus de dépenses que de revenus : au prorata
    expect(targetGap([300000, 200000], 600000, 10)).toEqual(proportional([300000, 200000], 600000));
    // Mêmes revenus : parts égales
    expect(targetGap([200000, 200000], 100000, 25)).toEqual([50000, 50000]);
  });

  it('s’applique aux dépenses « Foyer » et se lit dans la carte', () => {
    let s = setRule(base(), { mode: 'revenus', period: 'mois', goal: 'ecart', gap: 10 });
    s = setIncome(setIncome(s, 'p1', '2026-12', 300000, 1), 'p2', '2026-12', 200000, 1);
    s = spend(s, 150000, '2026-12-01');
    const share = periodShare(s, '2026-12');
    expect(share.pays).toEqual({ p1: 116667, p2: 33333 });
    expect(gapOf(share)).toMatchObject({ high: 'p1', low: 'p2' });
    expect(gapOf(share)!.pct).toBeCloseTo(10, 2);
    expect(sharesIn(s, s.expenses[0])).toEqual({ p1: 116667, p2: 33333 });
    // Changer l’objectif change les parts (le cache suit)
    expect(periodShare(setRule(s, { goal: 'reste' }), '2026-12').pays).toEqual({ p1: 125000, p2: 25000 });
    expect(periodShare(setRule(s, { goal: 'prorata' }), '2026-12').pays).toEqual({ p1: 90000, p2: 60000 });
  });

  it('compare les options sur les mêmes chiffres', () => {
    let s = setRule(base(), { mode: 'revenus', period: 'mois', goal: 'ecart', gap: 10 });
    expect(compareGoals(s, '2026-12')).toBeNull(); // revenus à saisir
    s = setIncome(setIncome(s, 'p1', '2026-12', 300000, 1), 'p2', '2026-12', 200000, 1);
    // Pas encore de dépense : un exemple à 1 000 €
    expect(compareGoals(s, '2026-12')).toMatchObject({ amount: 100000, reference: 'exemple' });
    s = spend(s, 150000, '2026-12-01');
    const c = compareGoals(s, '2026-12')!;
    expect(c).toMatchObject({ amount: 150000, reference: 'foyer' });
    expect(c.options.map((o) => [o.id, o.pays.p1, o.pays.p2, o.current, o.result === null ? null : Math.round(o.result)])).toEqual([
      ['egal', 75000, 75000, false, 80],
      ['prorata', 90000, 60000, false, 50],
      ['ecart', 116667, 33333, true, 10],
      ['reste', 125000, 25000, false, 0],
    ]);
  });

  it('l’ancien curseur devient un écart choisi, sans changer les parts du moment', () => {
    let s = setRule(base(), { mode: 'revenus', period: 'mois', blend: 50, goal: undefined });
    s = setIncome(setIncome(s, 'p1', '2026-12', 300000, 1), 'p2', '2026-12', 200000, 1);
    s = spend(s, 150000, '2026-12-01');
    const before = periodShare(s, '2026-12').pays; // 1 075 / 425 €
    const m = migrateRule(s, '2026-12-15');
    expect(ruleOf(m)).toMatchObject({ goal: 'ecart', gap: 22 });
    const after = periodShare(m, '2026-12').pays;
    expect(Math.abs(after.p1 - before.p1)).toBeLessThan(600); // à l’arrondi du pourcentage près
    expect(migrateRule(m, '2026-12-15')).toBe(m);
    expect(ruleOf(migrateRule(setRule(base(), { mode: 'revenus', blend: 0, goal: undefined }), '2026-12-15')).goal).toBe('prorata');
    expect(ruleOf(migrateRule(setRule(base(), { mode: 'revenus', blend: 100, goal: undefined }), '2026-12-15')).goal).toBe('reste');
    expect(migrateRule(base(), '2026-12-15').finance.rule).toBeUndefined();
  });
});

describe('rappel pour mettre à jour les revenus', () => {
  const r = (patch: Partial<IncomeReminder>): IncomeReminder => ({ every: 1, kind: 'date', day: 1, nth: 1, weekday: 0, start: '2026-12', ...patch });
  it('une date du mois, ou un jour de la semaine', () => {
    expect(reminderDay(r({ day: 5 }), '2027-01')).toBe('2027-01-05');
    expect(reminderDay(r({ day: 31 }), '2027-02')).toBe('2027-02-28'); // dernier jour du mois
    expect(reminderDay(r({ kind: 'jour', nth: 1, weekday: 0 }), '2027-01')).toBe('2027-01-04'); // premier lundi
    expect(reminderDay(r({ kind: 'jour', nth: -1, weekday: 0 }), '2026-12')).toBe('2026-12-28'); // dernier lundi
    expect(reminderDay(r({ kind: 'jour', nth: 2, weekday: 4 }), '2027-01')).toBe('2027-01-08'); // 2e vendredi
    expect(reminderDay(r({ kind: 'jour', nth: -1, weekday: 6 }), '2027-01')).toBe('2027-01-31'); // dernier dimanche
    expect(reminderLabel(r({ every: 3, kind: 'jour', nth: 1, weekday: 0 }))).toBe('tous les 3 mois, le premier lundi du mois');
    expect(reminderLabel(r({ day: 31 }))).toBe('chaque mois, le dernier jour du mois');
  });

  it('tous les mois ou tous les trois mois, à partir du mois choisi', () => {
    const q = r({ every: 3, kind: 'jour', nth: 1, weekday: 0, start: '2027-01' }); // janvier, avril, juillet, octobre
    expect(lastReminder(q, '2026-12-20')).toBeNull();
    expect(nextReminder(q, '2026-12-20')).toBe('2027-01-04');
    expect(lastReminder(q, '2027-01-04')).toBe('2027-01-04');
    expect(nextReminder(q, '2027-01-04')).toBe('2027-01-04');
    expect(lastReminder(q, '2027-03-30')).toBe('2027-01-04');
    expect(nextReminder(q, '2027-01-05')).toBe('2027-04-05');
    expect(lastReminder(q, '2027-04-05')).toBe('2027-04-05');
    const monthly = r({ day: 15, start: '2026-12' });
    expect(lastReminder(monthly, '2027-01-10')).toBe('2026-12-15');
    expect(nextReminder(monthly, '2027-01-10')).toBe('2027-01-15');
    const yearly = r({ every: 12, day: 2, start: '2026-03' });
    expect(lastReminder(yearly, '2027-02-01')).toBe('2026-03-02');
    expect(nextReminder(yearly, '2027-02-01')).toBe('2027-03-02');
  });

  it('dit qui doit mettre à jour, jusqu’à ce que ce soit fait', () => {
    const at = (d: string) => Date.parse(d + 'T00:00:00Z');
    let s = setRule(base(), { mode: 'revenus', goal: 'reste', reminder: r({ day: 10, start: '2026-12' }) });
    s = setIncome(setIncome(s, 'p1', '2026-11', 300000, at('2026-11-12')), 'p2', '2026-11', 200000, at('2026-11-12'));
    expect(incomesDue(s, '2026-12-09', at)).toBeNull(); // pas encore le jour
    expect(incomesDue(s, '2026-12-13', at)).toEqual({ date: '2026-12-10', people: ['p1', 'p2'] });
    // Hugo saisit ses revenus de novembre, connus en décembre
    s = setIncome(s, 'p1', '2026-11', 280000, at('2026-12-13') + 5000);
    expect(incomesDue(s, '2026-12-13', at)).toEqual({ date: '2026-12-10', people: ['p2'] });
    // Jennifer : rien n’a changé
    s = confirmIncome(s, 'p2', '2026-12', at('2026-12-14'));
    expect(s.incomes.find((x) => x.id === 'p2:2026-12')!.amount).toBe(200000);
    expect(incomesDue(s, '2026-12-14', at)).toBeNull();
    expect(incomesDue(s, '2027-01-10', at)).toEqual({ date: '2027-01-10', people: ['p1', 'p2'] });
    // Pas de rappel en 50/50
    expect(incomesDue(setRule(s, { mode: 'egal' }), '2027-01-10', at)).toBeNull();
  });
});

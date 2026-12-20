/*
 * Vérification de toutes les options du partage des dépenses : à 2, 3 et 4 personnes, avec des revenus variés
 * (égaux, très inégaux, nuls, plus petits que les dépenses), chaque objectif et chaque période.
 */
import { describe, expect, it } from 'vitest';
import { emptyState, removePerson } from './actions';
import { apportion, balances, saveExpense, settle } from './finance';
import { equalRemaining, materializeRecurring, proportional, saveRecurring, setIncome, setRule, shareWith, sharesIn, targetGap } from './share';
import type { AppState, ShareRule } from './types';

// Petit générateur pseudo-aléatoire, pour des cas reproductibles
const rng = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

function household(n: number): AppState {
  const s = emptyState('2026-01-05');
  const people = ['Hugo', 'Jennifer', 'Chloé', 'Dan'].slice(0, n).map((name, i) => ({ ...s.people[0], id: 'p' + (i + 1), name, left: false }));
  return { ...s, people, expenses: [], incomes: [], taxes: [] };
}

describe('les trois calculs selon les revenus', () => {
  const cases: { inc: number[]; total: number }[] = [];
  const r = rng(7);
  for (let k = 0; k < 400; k++) {
    const n = 2 + (k % 3);
    const inc = Array.from({ length: n }, () => (r() < 0.12 ? 0 : Math.round(50_000 + r() * 600_000)));
    const total = Math.round(r() < 0.15 ? sum(inc) * (1 + r()) : 10_000 + r() * 300_000);
    cases.push({ inc, total });
  }
  cases.push({ inc: [300_000, 300_000], total: 100_000 }, { inc: [500_000, 100_000], total: 150_000 }, { inc: [0, 0, 0], total: 90_000 });

  it('chacun paie le total, jamais moins que rien', () => {
    for (const { inc, total } of cases) {
      for (const pay of [proportional(inc, total), equalRemaining(inc, total), targetGap(inc, total, 0), targetGap(inc, total, 10), targetGap(inc, total, 50)]) {
        expect(Math.abs(sum(pay) - total)).toBeLessThan(0.5);
        expect(pay.every((v) => v >= -1e-6)).toBe(true);
      }
    }
  });

  it('prorata : la même part des revenus pour chacun', () => {
    for (const { inc, total } of cases) {
      if (sum(inc) <= 0) continue;
      const pay = proportional(inc, total);
      inc.forEach((v, i) => v > 0 && expect(pay[i] / v).toBeCloseTo(total / sum(inc), 6));
    }
  });

  it('même reste : il reste la même somme à tous ceux qui paient, et personne ne garde plus en payant rien', () => {
    for (const { inc, total } of cases) {
      if (total > sum(inc)) continue;
      const pay = equalRemaining(inc, total);
      const keep = inc.map((v, i) => v - pay[i]);
      const payers = keep.filter((_, i) => pay[i] > 1e-6);
      for (const k of payers) expect(k).toBeCloseTo(payers[0], 4);
      // Celui qui ne paie rien garde moins que les autres
      keep.forEach((k, i) => pay[i] <= 1e-6 && payers.length && expect(k).toBeLessThanOrEqual(payers[0] + 1e-6));
    }
  });

  it('écart choisi : celui qui gagne le plus garde exactement X % de plus, quand c\'est possible', () => {
    for (const { inc, total } of cases) {
      const hi = Math.max(...inc), lo = Math.min(...inc);
      if (hi === lo || lo <= 0 || total >= sum(inc)) continue;
      for (const gap of [0, 10, 25]) {
        const pay = targetGap(inc, total, gap);
        const iHi = inc.indexOf(hi), iLo = inc.indexOf(lo);
        const keepHi = hi - pay[iHi], keepLo = lo - pay[iLo];
        // Possible si personne n'a dû être exempté. Sinon quelqu'un ne paie rien : le plus petit revenu quand
        // l'écart des revenus dépasse déjà l'écart visé, le plus grand quand ils sont trop proches pour l'atteindre
        if (pay.every((v) => v > 1e-6)) expect(keepHi / keepLo - 1).toBeCloseTo(gap / 100, 6);
        else expect(pay[iLo] < 1e-6 || pay[iHi] < 1e-6).toBe(true);
        // Plus on gagne, plus on garde
        const order = inc.map((v, i) => [v, inc[i] - pay[i]]).sort((a, b) => a[0] - b[0]);
        for (let j = 1; j < order.length; j++) expect(order[j][1]).toBeGreaterThanOrEqual(order[j - 1][1] - 1e-6);
      }
    }
  });
});

describe('la règle du foyer, mois par mois', () => {
  const months = ['2026-01', '2026-02', '2026-03'];
  const rules: Partial<ShareRule>[] = [
    { mode: 'egal' },
    { mode: 'fixe', fixed: { p1: 7000, p2: 3000, p3: 0, p4: 0 } },
    { mode: 'fixe', fixed: {} },
    ...(['prorata', 'reste', 'ecart'] as const).flatMap((goal) => (['mois', 'trimestre', 'glissant', 'glissant6', 'glissant12'] as const).map((period) => ({ mode: 'revenus' as const, goal, gap: 15, period }))),
  ];
  for (const n of [2, 3, 4]) {
    it(`${n} personnes : les parts font 100 %, les dépenses « Foyer » se partagent au centime près`, () => {
      let s = household(n);
      s = setIncome(s, 'p1', '2026-01', 420_000, 1);
      s = setIncome(s, 'p2', '2026-01', 180_000, 1);
      if (n > 2) s = setIncome(s, 'p3', '2026-02', 260_000, 1);
      if (n > 3) s = setIncome(s, 'p4', '2026-01', 0, 1);
      const ids = s.people.map((p) => p.id);
      for (const m of months) {
        s = saveExpense(s, { kind: 'depense', name: 'Loyer', date: m + '-03', amount: 120_001, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null, split: { mode: 'foyer', people: ids } }, 'p1', 1);
        s = saveExpense(s, { kind: 'depense', name: 'Courses', date: m + '-10', amount: 23_457, currency: 'EUR', rate: 1, paidBy: 'p2', tag: null, split: { mode: 'foyer', people: ids.slice(0, 2) } }, 'p2', 2);
      }
      for (const rule of rules) {
        const st = setRule(s, rule);
        for (const m of months) {
          const sh = shareWith(st, { ...st.finance.rule!, ...rule } as ShareRule, m);
          expect(sum(Object.values(sh.weights))).toBeCloseTo(1, 9);
          expect(Object.values(sh.weights).every((w) => w >= 0)).toBe(true);
        }
        for (const e of st.expenses) expect(sum(Object.values(sharesIn(st, e)))).toBe(e.amount);
        const bal = balances(st);
        expect(sum(Object.values(bal))).toBe(0);
        // Les virements proposés remettent tout à zéro
        const after = { ...bal };
        for (const t of settle(bal)) { after[t.from] += t.amount; after[t.to] -= t.amount; }
        expect(Object.values(after).every((v) => v === 0)).toBe(true);
      }
    });
  }

  it('revenus manquants : parts égales en attendant, et la personne est signalée', () => {
    let s = setRule(household(3), { mode: 'revenus', goal: 'prorata', period: 'mois' });
    s = setIncome(s, 'p1', '2026-01', 300_000, 1);
    const sh = shareWith(s, s.finance.rule!, '2026-01');
    expect(sh.missing.sort()).toEqual(['p2', 'p3']);
    expect(Object.values(sh.weights).every((w) => Math.abs(w - 1 / 3) < 1e-9)).toBe(true);
  });
});

describe('toutes les façons de diviser une dépense', () => {
  it('égal, pourcentage, montants, devise étrangère, remboursement : les soldes font toujours zéro', () => {
    const r = rng(3);
    for (const n of [2, 3, 4]) {
      let s = household(n);
      const ids = s.people.map((p) => p.id);
      for (let k = 0; k < 60; k++) {
        const amount = 1 + Math.round(r() * 50_000);
        const who = ids.filter(() => r() < 0.7);
        const people = who.length ? who : [ids[0]];
        const mode = (['egal', 'pourcent', 'montant', 'foyer'] as const)[k % 4];
        const values = mode === 'pourcent' ? Object.fromEntries(people.map((p, i) => [p, apportion(10000, people.map(() => 1))[i]])) : mode === 'montant' ? Object.fromEntries(people.map((p, i) => [p, apportion(amount, people.map(() => 1 + r()))[i]])) : undefined;
        const foreign = k % 7 === 0;
        const kind = k % 9 === 0 ? 'remboursement' : 'depense';
        s = saveExpense(s, { kind, name: 'x', date: '2026-02-1' + (k % 9), amount, currency: foreign ? 'JPY' : 'EUR', rate: foreign ? 0.0062 : 1, paidBy: ids[k % n], tag: null, split: kind === 'remboursement' ? { mode: 'egal', people: [ids[(k + 1) % n]] } : { mode, people, values } }, ids[0], k);
      }
      expect(sum(Object.values(balances(s)))).toBe(0);
    }
  });
});

describe('ce que la vérification a trouvé', () => {
  it('changer de règle ne réécrit pas les mois passés', () => {
    let s = household(2);
    s = setIncome(s, 'p1', '2026-01', 400_000, 1);
    s = setIncome(s, 'p2', '2026-01', 200_000, 1);
    s = setRule(s, { mode: 'revenus', goal: 'prorata', period: 'mois' });
    s = saveExpense(s, { kind: 'depense', name: 'Loyer', date: '2026-01-03', amount: 90_000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null, split: { mode: 'foyer', people: ['p1', 'p2'] } }, 'p1', 1);
    const before = sharesIn(s, s.expenses[0]);
    expect(before).toEqual({ p1: 60_000, p2: 30_000 });
    // En mars, on passe au « même reste » : le loyer de janvier garde son partage
    let after = setRule(s, { goal: 'reste' }, '2026-03');
    expect(sharesIn(after, after.expenses[0])).toEqual(before);
    // Une dépense de mars suit la nouvelle règle (au même reste, Hugo paie tout ici)
    after = saveExpense(after, { kind: 'depense', name: 'Loyer', date: '2026-03-03', amount: 90_000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null, split: { mode: 'foyer', people: ['p1', 'p2'] } }, 'p1', 2);
    expect(sharesIn(after, after.expenses[1])).toEqual({ p1: 90_000, p2: 0 });
    // Plusieurs réglages le même mois : les mois passés restent sur la règle d'avant le premier
    const twice = setRule(setRule(after, { goal: 'ecart', gap: 20 }, '2026-03'), { goal: 'prorata' }, '2026-03');
    expect(sharesIn(twice, twice.expenses[0])).toEqual(before);
    expect(twice.finance.ruleHistory).toHaveLength(1);
    // Un réglage sans effet sur le partage (étiquettes, masquage) ne fige rien
    expect(setRule(s, { hidden: true }, '2026-03').finance.ruleHistory).toBeUndefined();
  });

  it('sur plusieurs mois, les premiers mois du foyer ne comptent pas des revenus sans dépenses en face', () => {
    let s = household(2);
    s = setIncome(s, 'p1', '2026-10', 320_000, 1);
    s = setIncome(s, 'p2', '2026-10', 190_000, 1);
    s = saveExpense(s, { kind: 'depense', name: 'Loyer', date: '2026-10-03', amount: 152_050, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null, split: { mode: 'foyer', people: ['p1', 'p2'] } }, 'p1', 1);
    const rule = { mode: 'revenus', goal: 'ecart', gap: 10, blend: 50, tags: null } as const;
    // Octobre est le premier mois : sur « les 3 derniers mois », c'est comme sur le mois seul
    const month = shareWith(s, { ...rule, period: 'mois' }, '2026-10');
    const rolling = shareWith(s, { ...rule, period: 'glissant' }, '2026-10');
    expect(rolling.months).toEqual(['2026-10']);
    expect(rolling.weights).toEqual(month.weights);
    // Hugo ne paie pas tout : l'écart de 10 % se tient sur un mois de revenus et un mois de dépenses
    expect(rolling.weights.p1).toBeLessThan(0.95);
  });

  it('quelqu\'un qui quitte le foyer garde sa part des dépenses « Foyer » d\'avant son départ', () => {
    let s = household(3);
    s = setRule(s, { mode: 'egal' });
    s = saveExpense(s, { kind: 'depense', name: 'Loyer', date: '2026-01-03', amount: 90_000, currency: 'EUR', rate: 1, paidBy: 'p1', tag: null, split: { mode: 'foyer', people: ['p1', 'p2', 'p3'] } }, 'p1', 1);
    const gone = { ...s, people: s.people.map((p) => (p.id === 'p3' ? { ...p, left: true } : p)) };
    expect(sharesIn(gone, gone.expenses[0])).toEqual({ p1: 30_000, p2: 30_000, p3: 30_000 });
  });

  it('après un départ, les dépenses récurrentes ne comptent plus la personne partie', () => {
    let s = setRule(household(3), { mode: 'egal' });
    s = saveRecurring(s, { name: 'Internet', amount: 3_000, tag: null, paidBy: 'p1', split: { mode: 'egal', people: ['p1', 'p2', 'p3'] }, every: 'mois', start: '2026-01-05' }, 1);
    s = saveRecurring(s, { name: 'Électricité', amount: 6_000, tag: null, paidBy: 'p3', split: { mode: 'egal', people: ['p1', 'p2', 'p3'] }, every: 'mois', start: '2026-01-05' }, 1);
    s = materializeRecurring(s, '2026-01-20', 2);
    s = removePerson(s, 'p3', 3);
    s = materializeRecurring(s, '2026-02-20', 4);
    const feb = s.expenses.filter((e) => e.date.startsWith('2026-02'));
    // Internet continue, sans Chloé ; l'électricité qu'elle payait attend qu'on choisisse qui paie
    expect(feb.map((e) => [e.name, e.split.people])).toEqual([['Internet', ['p1', 'p2']]]);
    expect(s.recurring.find((r) => r.name === 'Électricité')!.paused).toBe(true);
    // Sa part de janvier reste la sienne
    expect(sharesIn(s, s.expenses.find((e) => e.name === 'Internet' && e.date.startsWith('2026-01'))!)).toEqual({ p1: 1_000, p2: 1_000, p3: 1_000 });
  });
});

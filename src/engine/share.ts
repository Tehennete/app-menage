/*
 * Répartition des dépenses communes : 50/50, un pourcentage fixe, ou selon les revenus de chacun.
 *
 * Selon les revenus, deux façons de voir, mélangées par un curseur (`blend`) :
 *  - au prorata : chacun paie la même part de ses revenus ;
 *  - même reste : après les dépenses communes, il reste la même somme à chacun.
 * Le calcul se fait sur une période (le mois, le trimestre ou les 3 derniers mois) : chaque dépense
 * « selon la règle du foyer » prend la répartition de la période de son mois.
 */
import type { AppState, Expense, ISODate, PersonId, RecurringExpense, ShareRule, SharePeriod, Split, TaxYear, Income } from './types';
import { apportion, homeAmount, homeShares } from './finance';
import { uid } from './actions';

export const DEFAULT_RULE: ShareRule = { mode: 'egal', blend: 50, period: 'glissant', tags: null };
export const ruleOf = (state: AppState): ShareRule => state.finance.rule ?? DEFAULT_RULE;
export const setRule = (state: AppState, patch: Partial<ShareRule>): AppState => ({
  ...state,
  finance: { ...state.finance, rule: { ...ruleOf(state), ...patch } },
});

/** La règle s'applique-t-elle d'office à une nouvelle dépense de cette étiquette ? */
export function ruleApplies(state: AppState, tag: string | null): boolean {
  const r = ruleOf(state);
  if (r.mode === 'egal') return false;
  return r.tags === null || (tag !== null && r.tags.includes(tag));
}

/* ---------- Mois et périodes ---------- */

export const monthOf = (d: ISODate): string => d.slice(0, 7);
export const shiftMonth = (m: string, n: number): string => {
  const [y, mo] = m.split('-').map(Number);
  const t = y * 12 + (mo - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

/** Les mois sur lesquels se calcule la répartition du mois `m`. */
export function windowOf(period: SharePeriod, m: string): string[] {
  if (period === 'mois') return [m];
  if (period === 'glissant') return [shiftMonth(m, -2), shiftMonth(m, -1), m];
  const mo = Number(m.slice(5, 7));
  const first = shiftMonth(m, -((mo - 1) % 3));
  return [first, shiftMonth(first, 1), shiftMonth(first, 2)];
}

/* ---------- Revenus ---------- */

export const incomeOf = (state: AppState, person: PersonId, month: string): Income | undefined =>
  (state.incomes ?? []).find((x) => x.person === person && x.month === month);
export const taxOf = (state: AppState, person: PersonId, year: string): TaxYear | undefined =>
  (state.taxes ?? []).find((x) => x.person === person && x.year === year);

/** Revenus nets d'un mois (null pour l'effacer). */
export function setIncome(state: AppState, person: PersonId, month: string, amount: number | null, now: number): AppState {
  const id = `${person}:${month}`;
  const rest = (state.incomes ?? []).filter((x) => x.id !== id);
  return { ...state, incomes: amount === null || amount < 0 ? rest : [...rest, { id, person, month, amount: Math.round(amount), at: now }] };
}

/** Impôt d'une année (null pour l'effacer) : il est retiré des revenus, un douzième par mois. */
export function setTax(state: AppState, person: PersonId, year: string, amount: number | null, now: number): AppState {
  const id = `${person}:${year}`;
  const rest = (state.taxes ?? []).filter((x) => x.id !== id);
  return { ...state, taxes: amount === null || amount <= 0 ? rest : [...rest, { id, person, year, amount: Math.round(amount), at: now }] };
}

/**
 * Revenus d'une personne sur des mois, impôt déduit. Les mois non saisis sont remplacés par la moyenne
 * des mois saisis ; aucun mois saisi : null (on ne sait pas).
 */
export function netIncome(state: AppState, person: PersonId, months: string[]): number | null {
  const known = months.map((m) => incomeOf(state, person, m)).filter((x): x is Income => !!x);
  if (!known.length) return null;
  const avg = known.reduce((a, x) => a + x.amount, 0) / known.length;
  const tax = months.reduce((a, m) => a + (taxOf(state, person, m.slice(0, 4))?.amount ?? 0) / 12, 0);
  return Math.round(avg * months.length - tax);
}

/* ---------- Le calcul ---------- */

/**
 * « Même reste » : ce que chacun paie pour qu'il reste la même somme à tous, sans que personne
 * ne paie moins que rien (celui qui gagne bien moins ne paie alors rien, les autres se partagent le reste).
 */
export function equalRemaining(incomes: number[], total: number): number[] {
  const n = incomes.length;
  if (!n) return [];
  const order = incomes.map((v, i) => [v, i] as const).sort((a, b) => b[0] - a[0]);
  let pay: number[] = incomes.map(() => 0);
  let sum = 0;
  for (let k = 1; k <= n; k++) {
    sum += order[k - 1][0];
    const rest = (sum - total) / k; // ce qui reste à chacun des k qui paient
    const next = k < n ? order[k][0] : -Infinity;
    if (rest >= next) {
      pay = incomes.map(() => 0);
      for (let j = 0; j < k; j++) pay[order[j][1]] = order[j][0] - rest;
      return pay;
    }
  }
  return pay;
}

/** Au prorata des revenus. */
export const proportional = (incomes: number[], total: number): number[] => {
  const sum = incomes.reduce((a, b) => a + Math.max(0, b), 0);
  return incomes.map((v) => (sum > 0 ? (total * Math.max(0, v)) / sum : total / incomes.length));
};

export interface PeriodShare {
  months: string[];
  /** Part de chacun (somme 1). */
  weights: Record<PersonId, number>;
  /** Faute de revenus saisis pour quelqu'un : 50/50 en attendant. */
  missing: PersonId[];
  /** Pour « Voir le calcul » : revenus, dépenses suivant la règle, ce que chacun paie et garde. */
  incomes: Record<PersonId, number>;
  total: number;
  pays: Record<PersonId, number>;
  keeps: Record<PersonId, number>;
}

const isRuled = (e: Expense) => e.kind === 'depense' && e.split.mode === 'foyer';
const activeIds = (state: AppState): PersonId[] => state.people.filter((p) => !p.left).map((p) => p.id);

const memo = new WeakMap<AppState, Map<string, PeriodShare>>();

/** La répartition du foyer pour le mois `m` (selon la règle et la période choisies). */
export function periodShare(state: AppState, m: string): PeriodShare {
  const rule = ruleOf(state);
  const key = `${rule.mode}|${rule.period}|${rule.blend}|${m}`;
  let cache = memo.get(state);
  if (!cache) memo.set(state, (cache = new Map()));
  const hit = cache.get(key);
  if (hit) return hit;

  const ids = activeIds(state);
  const months = rule.mode === 'revenus' ? windowOf(rule.period, m) : [m];
  const home = state.finance.currency;
  const total = state.expenses.filter((e) => isRuled(e) && months.includes(monthOf(e.date))).reduce((a, e) => a + homeAmount(e, home), 0);
  const even = Object.fromEntries(ids.map((p) => [p, 1 / Math.max(1, ids.length)]));
  let weights: Record<PersonId, number> = even;
  const incomes: Record<PersonId, number> = {};
  const missing: PersonId[] = [];

  if (rule.mode === 'fixe') {
    const sum = ids.reduce((a, p) => a + Math.max(0, rule.fixed?.[p] ?? 0), 0);
    if (sum > 0) weights = Object.fromEntries(ids.map((p) => [p, Math.max(0, rule.fixed?.[p] ?? 0) / sum]));
  } else if (rule.mode === 'revenus') {
    for (const p of ids) {
      const v = netIncome(state, p, months);
      if (v === null) missing.push(p);
      else incomes[p] = v;
    }
    if (!missing.length && ids.length) {
      const inc = ids.map((p) => incomes[p]);
      // Le calcul se fait sur le total de la période ; sans dépense encore, sur une dépense de référence
      const base = total > 0 ? total : 100_000;
      const t = Math.max(0, Math.min(100, rule.blend)) / 100;
      const prop = proportional(inc, base);
      const eq = equalRemaining(inc, base);
      const pay = ids.map((_, i) => (1 - t) * prop[i] + t * eq[i]);
      const sum = pay.reduce((a, b) => a + b, 0);
      if (sum > 0) weights = Object.fromEntries(ids.map((p, i) => [p, pay[i] / sum]));
    }
  }

  const pays = Object.fromEntries(ids.map((p) => [p, Math.round(total * (weights[p] ?? 0))]));
  const keeps = Object.fromEntries(ids.filter((p) => p in incomes).map((p) => [p, incomes[p] - pays[p]]));
  const out: PeriodShare = { months, weights, missing, incomes, total, pays, keeps };
  cache.set(key, out);
  return out;
}

/**
 * La part de chacun d'une dépense, dans la devise du foyer : selon la règle du foyer pour une dépense
 * qui la suit, sinon selon sa propre division.
 */
export function sharesIn(state: AppState, e: Expense): Record<PersonId, number> {
  const home = state.finance.currency;
  if (e.split.mode !== 'foyer' || e.kind !== 'depense') return homeShares(e, home);
  const people = e.split.people;
  if (!people.length) return {};
  const w = periodShare(state, monthOf(e.date)).weights;
  const ws = people.map((p) => w[p] ?? 0);
  const parts = apportion(homeAmount(e, home), ws.some((x) => x > 0) ? ws : people.map(() => 1));
  return Object.fromEntries(people.map((p, i) => [p, parts[i]]));
}

/* ---------- Dépenses récurrentes ---------- */

const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();

/** L'échéance numéro `k` (0 = la première) : même jour du mois, ramené au dernier jour si besoin. */
export function occurrence(r: Pick<RecurringExpense, 'start' | 'every'>, k: number): ISODate {
  const [y, m, d] = r.start.split('-').map(Number);
  const step = r.every === 'mois' ? 1 : r.every === 'trimestre' ? 3 : 12;
  const t = y * 12 + (m - 1) + k * step;
  const yy = Math.floor(t / 12);
  const mm = (t % 12) + 1;
  return `${yy}-${pad(mm)}-${pad(Math.min(d, lastDay(yy, mm)))}`;
}

/** La prochaine échéance pas encore ajoutée (null : terminée). */
export function nextOccurrence(r: RecurringExpense): ISODate | null {
  for (let k = 0; k < 2000; k++) {
    const d = occurrence(r, k);
    if (r.end && d > r.end) return null;
    if (!r.upTo || d > r.upTo) return d;
  }
  return null;
}

export const recurringExpenseId = (r: RecurringExpense, date: ISODate) => `rec-${r.id}-${date}`;

/**
 * Ajoute aux dépenses les échéances arrivées (une fois chacune, même si deux appareils le font en même
 * temps : l'identifiant de chaque échéance est fixe). Une échéance supprimée à la main ne revient pas.
 */
export function materializeRecurring(state: AppState, today: ISODate, now: number): AppState {
  const list = state.recurring ?? [];
  if (!list.length) return state;
  const have = new Set(state.expenses.map((e) => e.id));
  const added: Expense[] = [];
  let changed = false;
  const recurring = list.map((r) => {
    if (r.paused) return r;
    let upTo = r.upTo ?? null;
    for (let d = nextOccurrence(r); d && d <= today; d = nextOccurrence({ ...r, upTo })) {
      const id = recurringExpenseId(r, d);
      if (!have.has(id)) {
        added.push({
          id, kind: 'depense', name: r.name, date: d, amount: r.amount, currency: state.finance.currency, rate: 1,
          paidBy: r.paidBy, tag: r.tag, split: r.split, by: null, at: now, recurring: r.id,
        });
        have.add(id);
      }
      upTo = d;
    }
    if (upTo === (r.upTo ?? null)) return r;
    changed = true;
    return { ...r, upTo };
  });
  return changed ? { ...state, recurring, expenses: [...state.expenses, ...added] } : state;
}

export interface RecurringInput {
  name: string;
  amount: number;
  tag: string | null;
  paidBy: PersonId;
  split: Split;
  every: RecurringExpense['every'];
  start: ISODate;
  end?: ISODate | null;
  paused?: boolean;
}

export function saveRecurring(state: AppState, input: RecurringInput, now: number, id?: string): AppState {
  const old = id ? (state.recurring ?? []).find((r) => r.id === id) : undefined;
  // Date de départ changée : on repart de la nouvelle (les échéances déjà ajoutées restent)
  const upTo = old && old.start === input.start && old.every === input.every ? old.upTo ?? null : old?.upTo && old.upTo >= input.start ? old.upTo : null;
  const r: RecurringExpense = {
    ...input,
    name: input.name.trim() || 'Dépense récurrente',
    amount: Math.max(0, Math.round(input.amount)),
    id: id ?? uid(),
    upTo,
    at: old?.at ?? now,
  };
  return { ...state, recurring: old ? state.recurring.map((x) => (x.id === r.id ? r : x)) : [...(state.recurring ?? []), r] };
}

/** Supprime la dépense récurrente ; celles déjà ajoutées restent dans les dépenses. */
export const deleteRecurring = (state: AppState, id: string): AppState => ({ ...state, recurring: (state.recurring ?? []).filter((r) => r.id !== id) });

/** Montant moyen par mois d'une dépense récurrente (pour le total des charges fixes). */
export const monthlyAmount = (r: RecurringExpense): number => Math.round(r.amount / (r.every === 'mois' ? 1 : r.every === 'trimestre' ? 3 : 12));

export const everyLabel = (e: RecurringExpense['every']) => (e === 'mois' ? 'chaque mois' : e === 'trimestre' ? 'chaque trimestre' : 'chaque année');


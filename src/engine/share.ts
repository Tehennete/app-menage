/*
 * Répartition des dépenses communes : 50/50, un pourcentage fixe, ou selon les revenus de chacun.
 *
 * Selon les revenus, trois objectifs (`goal`) :
 *  - au prorata : chacun paie la même part de ses revenus ;
 *  - même reste : après les dépenses communes, il reste la même somme à chacun ;
 *  - un écart choisi : celui qui gagne le plus garde X % de plus que celui qui gagne le moins.
 * Le calcul se fait sur une période (le mois, le trimestre ou les derniers mois) : chaque dépense
 * « selon la règle du foyer » prend la répartition de la période de son mois.
 */
import type { AppState, Expense, ISODate, IncomeReminder, PersonId, RecurringExpense, ShareGoal, ShareRule, SharePeriod, Split, TaxYear, Income } from './types';
import { apportion, homeAmount, homeShares } from './finance';
import { uid } from './actions';
import { todayISO } from './dates';

export const DEFAULT_RULE: ShareRule = { mode: 'egal', blend: 50, goal: 'ecart', gap: 10, period: 'glissant', tags: null };
export const ruleOf = (state: AppState): ShareRule => state.finance.rule ?? DEFAULT_RULE;

/** Ce qui change le partage d'une règle (les étiquettes, le rappel ou le masquage n'y touchent pas). */
const WEIGHT_KEYS = ['mode', 'fixed', 'goal', 'gap', 'blend', 'period'] as const;

/**
 * Change la règle du foyer à partir du mois `month` (ce mois-ci par défaut). Les mois d'avant gardent la
 * règle qu'ils avaient : leurs dépenses « Foyer », et donc les soldes, ne bougent pas.
 */
export function setRule(state: AppState, patch: Partial<ShareRule>, month: string = todayISO().slice(0, 7)): AppState {
  const old = ruleOf(state);
  const rule = { ...old, ...patch };
  const changed = WEIGHT_KEYS.some((k) => JSON.stringify(old[k] ?? null) !== JSON.stringify(rule[k] ?? null));
  let history = state.finance.ruleHistory ?? [];
  const until = shiftMonth(month, -1);
  // On fige l'ancienne règle pour les mois passés qui ont des dépenses « Foyer », une fois par mois de changement
  const past = state.expenses.some((e) => isRuled(e) && monthOf(e.date) <= until);
  if (changed && past && !history.some((h) => h.until >= until)) history = [...history, { until, rule: old }];
  return { ...state, finance: { ...state.finance, rule, ...(history.length ? { ruleHistory: history } : {}) } };
}

/** La règle qui valait pour le mois `m`. */
export function ruleAt(state: AppState, m: string): ShareRule {
  const h = [...(state.finance.ruleHistory ?? [])].sort((a, b) => (a.until < b.until ? -1 : 1)).find((x) => m <= x.until);
  return h ? h.rule : ruleOf(state);
}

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
  const rolling = period === 'glissant' ? 3 : period === 'glissant6' ? 6 : period === 'glissant12' ? 12 : 0;
  if (rolling) return Array.from({ length: rolling }, (_, k) => shiftMonth(m, k - rolling + 1));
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

/** Les revenus d'un mois : ceux saisis pour ce mois, sinon les derniers saisis avant (ils valent jusqu'à la mise à jour suivante). */
export function incomeAt(state: AppState, person: PersonId, month: string): number | null {
  let best: Income | null = null;
  for (const x of state.incomes ?? []) {
    if (x.person !== person || x.month > month) continue;
    if (!best || x.month > best.month) best = x;
  }
  return best ? best.amount : null;
}

/**
 * Revenus d'une personne sur des mois, impôt déduit. Un mois non saisi reprend les derniers revenus saisis
 * avant lui ; les mois d'avant la toute première saisie prennent la moyenne des autres ; rien de saisi : null.
 */
export function netIncome(state: AppState, person: PersonId, months: string[]): number | null {
  const known = months.map((m) => incomeAt(state, person, m)).filter((x): x is number => x !== null);
  if (!known.length) return null;
  const avg = known.reduce((a, x) => a + x, 0) / known.length;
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

/**
 * « Écart choisi » : ce que chacun paie pour que celui qui gagne le plus garde `gapPct` % de plus que
 * celui qui gagne le moins (les autres entre les deux, selon leurs revenus). Personne ne paie moins que
 * rien : si l'écart des revenus est trop grand pour les dépenses, les plus petits revenus ne paient rien.
 */
export function targetGap(incomes: number[], total: number, gapPct: number): number[] {
  const n = incomes.length;
  if (!n) return [];
  const g = Math.max(0, gapPct) / 100;
  const lo = Math.min(...incomes);
  const hi = Math.max(...incomes);
  // Place de chacun entre le plus petit revenu (0) et le plus grand (1)
  const pos = incomes.map((v) => (hi > lo ? (v - lo) / (hi - lo) : 0));
  const paying = incomes.map(() => true);
  for (let turn = 0; turn < n; turn++) {
    const idx = incomes.map((_, i) => i).filter((i) => paying[i]);
    const sum = idx.reduce((a, i) => a + incomes[i], 0);
    // Les dépenses dépassent les revenus : plus d'objectif de reste qui tienne, on revient au prorata
    if (sum - total <= 0) return proportional(incomes, total);
    const k = (sum - total) / idx.reduce((a, i) => a + 1 + g * pos[i], 0);
    const pay = incomes.map((v, i) => (paying[i] ? v - k * (1 + g * pos[i]) : 0));
    const worst = idx.reduce((w, i) => (pay[i] < pay[w] ? i : w), idx[0]);
    if (pay[worst] >= -1e-9) return pay.map((v) => Math.max(0, v));
    paying[worst] = false;
  }
  return proportional(incomes, total);
}

/** L'objectif d'une règle ; « melange » : l'ancien curseur entre prorata et même reste. */
export function goalOf(rule: ShareRule): ShareGoal | 'melange' {
  if (rule.goal) return rule.goal;
  return rule.blend <= 0 ? 'prorata' : rule.blend >= 100 ? 'reste' : 'melange';
}

export const DEFAULT_GAP = 10;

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

/** La répartition du mois `m` avec une règle donnée (celle du foyer, ou une autre pour comparer). */
export function shareWith(state: AppState, rule: ShareRule, m: string): PeriodShare {
  // Sur plusieurs mois, on ne remonte pas avant la première dépense « Foyer » : les premiers mois d'un foyer,
  // trois mois de revenus face à un seul mois de dépenses donneraient un partage faussé
  const first = state.expenses.reduce<string | null>((a, e) => (isRuled(e) && (a === null || monthOf(e.date) < a) ? monthOf(e.date) : a), null);
  const window = rule.mode === 'revenus' ? windowOf(rule.period, m).filter((x) => first === null || x >= first) : [m];
  const months = window.length ? window : [m];
  // Ceux qui sont partis comptent encore pour les mois où ils avaient des dépenses « Foyer » à partager
  const ids = state.people
    .filter((p) => !p.left || state.expenses.some((e) => isRuled(e) && monthOf(e.date) === m && e.split.people.includes(p.id)))
    .map((p) => p.id);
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
      // Le calcul se fait sur le total de la période ; sans dépense encore, sur une dépense de référence
      const pay = payFor(rule, ids.map((p) => incomes[p]), total > 0 ? total : 100_000);
      const sum = pay.reduce((a, b) => a + b, 0);
      if (sum > 0) weights = Object.fromEntries(ids.map((p, i) => [p, pay[i] / sum]));
    }
  }

  const pays = Object.fromEntries(ids.map((p) => [p, Math.round(total * (weights[p] ?? 0))]));
  const keeps = Object.fromEntries(ids.filter((p) => p in incomes).map((p) => [p, incomes[p] - pays[p]]));
  return { months, weights, missing, incomes, total, pays, keeps };
}

/** Ce que chacun paie d'un montant, selon l'objectif de la règle. */
function payFor(rule: ShareRule, inc: number[], amount: number): number[] {
  const goal = goalOf(rule);
  if (goal === 'prorata') return proportional(inc, amount);
  if (goal === 'reste') return equalRemaining(inc, amount);
  if (goal === 'ecart') return targetGap(inc, amount, rule.gap ?? DEFAULT_GAP);
  const t = Math.max(0, Math.min(100, rule.blend)) / 100;
  const prop = proportional(inc, amount);
  const eq = equalRemaining(inc, amount);
  return inc.map((_, i) => (1 - t) * prop[i] + t * eq[i]);
}

const memo = new WeakMap<AppState, Map<string, PeriodShare>>();

/** La répartition du foyer pour le mois `m` (selon la règle et la période choisies). */
export function periodShare(state: AppState, m: string): PeriodShare {
  let cache = memo.get(state);
  if (!cache) memo.set(state, (cache = new Map()));
  const hit = cache.get(m);
  if (hit) return hit;
  const out = shareWith(state, ruleAt(state, m), m);
  cache.set(m, out);
  return out;
}

/**
 * L'écart réel : ce que garde celui qui gagne le plus, en pourcentage de plus que celui qui gagne le moins.
 * null si on ne peut pas le dire (revenus manquants ou égaux, reste nul).
 */
export function gapOf(share: PeriodShare): { high: PersonId; low: PersonId; pct: number } | null {
  const ids = Object.keys(share.keeps);
  if (ids.length < 2 || ids.some((p) => !(p in share.incomes))) return null;
  const high = ids.reduce((a, p) => (share.incomes[p] > share.incomes[a] ? p : a), ids[0]);
  const low = ids.reduce((a, p) => (share.incomes[p] < share.incomes[a] ? p : a), ids[0]);
  if (high === low || share.keeps[low] <= 0) return null;
  return { high, low, pct: (share.keeps[high] / share.keeps[low] - 1) * 100 };
}

export interface GoalOption {
  id: 'egal' | ShareGoal;
  /** L'écart visé, pour l'option « écart ». */
  gap?: number;
  weights: Record<PersonId, number>;
  pays: Record<PersonId, number>;
  keeps: Record<PersonId, number>;
  /** L'écart obtenu : ce que garde en plus celui qui gagne le plus (en %), si on peut le dire. */
  result: number | null;
  /** C'est le réglage actuel du foyer. */
  current: boolean;
}

export interface GoalComparison {
  months: string[];
  /** Le montant sur lequel on compare. */
  amount: number;
  /** Faute de dépenses « Foyer » sur la période : toutes les dépenses de la période, ou 1 000 pour l'exemple. */
  reference: 'foyer' | 'toutes' | 'exemple';
  incomes: Record<PersonId, number>;
  options: GoalOption[];
}

/** Ce que donnerait chaque option sur la période en cours, pour choisir en voyant les chiffres (null : revenus à saisir). */
export function compareGoals(state: AppState, m: string): GoalComparison | null {
  const rule = ruleOf(state);
  const base = shareWith(state, { ...rule, mode: 'revenus' }, m);
  const ids = activeIds(state);
  if (base.missing.length || ids.length < 2) return null;
  const home = state.finance.currency;
  let amount = base.total;
  let reference: GoalComparison['reference'] = 'foyer';
  if (amount <= 0) {
    amount = state.expenses.filter((e) => e.kind === 'depense' && base.months.includes(monthOf(e.date))).reduce((a, e) => a + homeAmount(e, home), 0);
    reference = 'toutes';
  }
  if (amount <= 0) {
    amount = 100_000;
    reference = 'exemple';
  }
  const inc = ids.map((p) => base.incomes[p]);
  const goal = goalOf(rule);
  const gap = rule.gap ?? DEFAULT_GAP;
  const on = rule.mode === 'revenus';
  const option = (id: GoalOption['id'], pay: number[], current: boolean, g?: number): GoalOption => {
    const parts = apportion(amount, pay.some((v) => v > 0) ? pay : ids.map(() => 1));
    const pays = Object.fromEntries(ids.map((p, i) => [p, parts[i]]));
    const keeps = Object.fromEntries(ids.map((p, i) => [p, inc[i] - parts[i]]));
    const weights = Object.fromEntries(ids.map((p, i) => [p, parts[i] / amount]));
    const result = gapOf({ months: base.months, weights, missing: [], incomes: base.incomes, total: amount, pays, keeps });
    return { id, ...(g === undefined ? {} : { gap: g }), weights, pays, keeps, result: result ? result.pct : null, current };
  };
  return {
    months: base.months,
    amount,
    reference,
    incomes: base.incomes,
    options: [
      option('egal', ids.map(() => 1), rule.mode === 'egal'),
      option('prorata', proportional(inc, amount), on && goal === 'prorata'),
      option('ecart', targetGap(inc, amount, gap), on && goal === 'ecart', gap),
      option('reste', equalRemaining(inc, amount), on && goal === 'reste'),
    ],
  };
}

/**
 * L'ancien curseur « entre prorata et même reste » devient un écart choisi : celui que le curseur
 * donnait avec les chiffres du moment (10 % si on ne peut pas le calculer).
 */
export function migrateRule(state: AppState, today: ISODate): AppState {
  const rule = state.finance.rule;
  if (!rule || rule.goal) return state;
  const goal = goalOf(rule);
  if (goal !== 'melange') return setRule(state, { goal });
  const now = gapOf(shareWith(state, { ...rule, mode: 'revenus' }, monthOf(today)));
  return setRule(state, { goal: 'ecart', gap: now ? Math.max(0, Math.round(now.pct)) : DEFAULT_GAP });
}

/* ---------- Le rappel pour mettre à jour ses revenus ---------- */

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const pad2 = (n: number) => String(n).padStart(2, '0');
const daysIn = (m: string) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
/** Jour de la semaine d'une date, 0 = lundi. */
const dow = (m: string, day: number) => (new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, day).getDay() + 6) % 7;

export const DEFAULT_REMINDER = (month: string): IncomeReminder => ({ every: 1, kind: 'date', day: 1, nth: 1, weekday: 0, start: month });

/** Le rappel tombe-t-il ce mois-là ? */
export const reminderMonth = (r: IncomeReminder, m: string): boolean => {
  const d = monthIndex(m) - monthIndex(r.start);
  return ((d % r.every) + r.every) % r.every === 0;
};

/** Le jour du rappel dans un mois donné (sans regarder si le rappel tombe ce mois-là). */
export function reminderDay(r: IncomeReminder, m: string): ISODate {
  const last = daysIn(m);
  let day: number;
  if (r.kind === 'date') day = r.day >= 29 ? last : Math.max(1, Math.min(r.day, last));
  else if (r.nth === -1) day = last - ((dow(m, last) - r.weekday + 7) % 7);
  else day = 1 + ((r.weekday - dow(m, 1) + 7) % 7) + 7 * (r.nth - 1);
  return `${m}-${pad2(day)}`;
}

/** Le dernier rappel passé (aujourd'hui compris), ou null s'il n'y en a pas encore eu. */
export function lastReminder(r: IncomeReminder, today: ISODate): ISODate | null {
  for (let k = 0, m = monthOf(today); k <= r.every && monthIndex(m) >= monthIndex(r.start); k++, m = shiftMonth(m, -1)) {
    if (reminderMonth(r, m) && reminderDay(r, m) <= today) return reminderDay(r, m);
  }
  return null;
}

/** Le prochain rappel (aujourd'hui compris). */
export function nextReminder(r: IncomeReminder, today: ISODate): ISODate {
  let m = monthOf(today) < r.start ? r.start : monthOf(today);
  for (let k = 0; k < 30; k++, m = shiftMonth(m, 1)) {
    if (reminderMonth(r, m) && reminderDay(r, m) >= today) return reminderDay(r, m);
  }
  return reminderDay(r, m);
}

/** Le rappel du foyer, s'il sert (répartition selon les revenus, rappel réglé). */
export function incomeReminderOf(state: AppState): IncomeReminder | null {
  const rule = ruleOf(state);
  return rule.mode === 'revenus' && rule.reminder ? rule.reminder : null;
}

/**
 * Qui doit mettre à jour ses revenus : le dernier rappel est passé et la personne n'a rien saisi depuis.
 * `since` : le début de ce jour-là (en millisecondes), donné par l'appelant pour son fuseau horaire.
 */
export function incomesDue(state: AppState, today: ISODate, startOf: (d: ISODate) => number): { date: ISODate; people: PersonId[] } | null {
  const r = incomeReminderOf(state);
  if (!r) return null;
  const date = lastReminder(r, today);
  if (!date) return null;
  const since = startOf(date);
  const people = activeIds(state).filter((p) => !(state.incomes ?? []).some((x) => x.person === p && x.at >= since));
  return people.length ? { date, people } : null;
}

/** « Rien n'a changé » : les derniers revenus saisis sont confirmés pour ce mois. */
export function confirmIncome(state: AppState, person: PersonId, month: string, now: number): AppState {
  const last = incomeAt(state, person, month);
  return last === null ? state : setIncome(state, person, month, last, now);
}

/** « tous les 3 mois, le premier lundi » */
export function reminderLabel(r: IncomeReminder): string {
  const every = r.every === 1 ? 'chaque mois' : r.every === 12 ? 'chaque année' : `tous les ${r.every} mois`;
  const days = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
  const nth = r.nth === -1 ? 'dernier' : r.nth === 1 ? 'premier' : `${r.nth}e`;
  const when = r.kind === 'date' ? (r.day >= 29 ? 'le dernier jour du mois' : r.day === 1 ? 'le 1er' : `le ${r.day}`) : `le ${nth} ${days[r.weekday] ?? 'lundi'} du mois`;
  return `${every}, ${when}`;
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


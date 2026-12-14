/*
 * Finances du foyer : dépenses, remboursements, divisions, soldes et qui rembourse qui.
 * Les montants sont en plus petite unité (centimes) pour éviter les erreurs d'arrondi.
 */
import { sharesIn } from './share';
import type { AppState, Expense, ISODate, PersonId, Split, Tag } from './types';
import { uid } from './actions';

/* ---------- Devises ---------- */

export const CURRENCIES: { code: string; name: string }[] = [
  { code: 'EUR', name: 'Euro' },
  { code: 'USD', name: 'Dollar américain' },
  { code: 'GBP', name: 'Livre sterling' },
  { code: 'CHF', name: 'Franc suisse' },
  { code: 'CAD', name: 'Dollar canadien' },
  { code: 'JPY', name: 'Yen' },
  { code: 'SEK', name: 'Couronne suédoise' },
  { code: 'DKK', name: 'Couronne danoise' },
  { code: 'NOK', name: 'Couronne norvégienne' },
  { code: 'PLN', name: 'Zloty' },
  { code: 'CZK', name: 'Couronne tchèque' },
  { code: 'HUF', name: 'Forint' },
  { code: 'AUD', name: 'Dollar australien' },
  { code: 'CNY', name: 'Yuan' },
  { code: 'MAD', name: 'Dirham marocain' },
  { code: 'TND', name: 'Dinar tunisien' },
];

/** Nombre de décimales d'une devise (0 pour le yen, 2 en général). */
export const decimalsOf = (currency: string): number => {
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
};

/** « 12,50 € », « 1 200 ¥ ». */
export function formatMoney(minor: number, currency: string): string {
  const d = decimalsOf(currency);
  try {
    return new Intl.NumberFormat('fr-FR', { style: 'currency', currency, minimumFractionDigits: d, maximumFractionDigits: d }).format(minor / 10 ** d);
  } catch {
    return `${(minor / 10 ** d).toFixed(d)} ${currency}`;
  }
}

/** Lit « 12,5 », « 12.50 », « 1 200 » : renvoie des centimes, ou null si ce n'est pas un montant. */
export function parseMoney(text: string, currency: string): number | null {
  const t = text.replace(/\s| | /g, '');
  if (!/\d/.test(t)) return null;
  // Une addition : « 2,49+1,99 », « 3x1,50 + 2 », « 10-1,20 » (un bon de réduction)
  if (!/^[+-]?[^+-]+(?:[+-][^+-]+)*$/.test(t)) return null;
  const k = 10 ** decimalsOf(currency);
  let total = 0;
  for (const raw of t.match(/[+-]?[^+-]+/g)!) {
    const sign = raw.startsWith('-') ? -1 : 1;
    const term = raw.replace(/^[+-]/, '');
    // « 3x1,50 » ou « 1,50x3 » : plusieurs fois le même prix
    const before = term.match(/^(\d+)[x*×](.+)$/i);
    const after = before ? null : term.match(/^(.+)[x*×](\d+)$/i);
    const times = before ? Number(before[1]) : after ? Number(after[2]) : 1;
    const amount = (before ? before[2] : after ? after[1] : term).replace(',', '.');
    if (!/^\d*\.?\d*$/.test(amount) || !/\d/.test(amount)) return null;
    total += sign * times * Math.round(Number(amount) * k);
  }
  return total;
}

/** Le texte est-il un calcul (« 2,49+1,99 », « 3x1,50 ») plutôt qu'un seul montant ? */
export const isMoneySum = (text: string): boolean => /\d\s*[+x*×-]\s*\d/i.test(text);

/** Écrit des centimes comme on les tape : « 12,5 » donne « 12,50 ». */
export const moneyInput = (minor: number, currency: string): string => {
  const d = decimalsOf(currency);
  return (minor / 10 ** d).toFixed(d).replace('.', ',');
};

/* ---------- Divisions ---------- */

/** Répartit un total en parts entières selon des poids, sans perdre de centime (plus forts restes). */
export function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length) return [];
  if (sum <= 0) return apportion(total, weights.map(() => 1));
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map((x) => Math.floor(x));
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k][1]]++;
  return out;
}

/** Les poids de chaque personne dans la division (égal, pourcentage ou montant). */
const weightsOf = (split: Split): number[] =>
  split.mode === 'egal' || split.mode === 'foyer' ? split.people.map(() => 1) : split.people.map((p) => Math.max(0, split.values?.[p] ?? 0));

/** La part de chacun, en centimes de la devise de la dépense. */
export function sharesOf(e: Expense): Record<PersonId, number> {
  const people = e.split.people;
  if (!people.length) return {};
  const parts = e.split.mode === 'montant' && sumValues(e.split) === e.amount ? people.map((p) => e.split.values?.[p] ?? 0) : apportion(e.amount, weightsOf(e.split));
  return Object.fromEntries(people.map((p, i) => [p, parts[i]]));
}

const sumValues = (split: Split) => split.people.reduce((a, p) => a + (split.values?.[p] ?? 0), 0);

/** Le montant dans la devise du foyer. */
export const homeAmount = (e: Expense, home: string): number => {
  if (e.currency === home) return e.amount;
  const major = e.amount / 10 ** decimalsOf(e.currency);
  return Math.round(major * e.rate * 10 ** decimalsOf(home));
};

/** La part de chacun dans la devise du foyer (même proportions, total converti sans perte). */
export function homeShares(e: Expense, home: string): Record<PersonId, number> {
  const shares = sharesOf(e);
  const people = Object.keys(shares);
  const parts = apportion(homeAmount(e, home), people.map((p) => shares[p]));
  return Object.fromEntries(people.map((p, i) => [p, parts[i]]));
}

/**
 * Quand on change la part d'une personne, les autres se mettent à jour : ce qui reste du total
 * est réparti à parts égales entre celles qu'on n'a pas encore touchées.
 * `total` vaut 10000 en pourcentage (100 %), le montant en centimes en montants.
 */
export function redistribute(
  people: PersonId[], values: Record<PersonId, number>, total: number, locked: PersonId[], who: PersonId, value: number,
): Record<PersonId, number> {
  const next = { ...values, [who]: Math.max(0, Math.min(total, value)) };
  const fixed = new Set([...locked, who].filter((p) => people.includes(p)));
  const free = people.filter((p) => !fixed.has(p));
  if (!free.length) return next;
  const left = Math.max(0, total - [...fixed].reduce((a, p) => a + (next[p] ?? 0), 0));
  apportion(left, free.map(() => 1)).forEach((v, i) => (next[free[i]] = v));
  return next;
}

/** Valeurs de départ quand on passe à une division en pourcentage ou en montants : à parts égales. */
export function evenValues(people: PersonId[], total: number): Record<PersonId, number> {
  return Object.fromEntries(apportion(total, people.map(() => 1)).map((v, i) => [people[i], v]));
}

/** Ce qui manque (positif) ou dépasse (négatif) pour que la division tombe juste. */
export function splitGap(split: Split, amount: number): number {
  if (split.mode === 'egal' || split.mode === 'foyer') return 0;
  const total = split.mode === 'pourcent' ? 10000 : amount;
  return total - sumValues(split);
}

/* ---------- Soldes et remboursements ---------- */

/** Ce que chacun a avancé moins ce qu'il devait : positif = on lui doit de l'argent. */
export function balances(state: AppState): Record<PersonId, number> {
  const home = state.finance.currency;
  const out: Record<PersonId, number> = Object.fromEntries(state.people.map((p) => [p.id, 0]));
  for (const e of state.expenses) {
    const total = homeAmount(e, home);
    out[e.paidBy] = (out[e.paidBy] ?? 0) + total;
    const shares = sharesIn(state, e);
    for (const [p, v] of Object.entries(shares)) out[p] = (out[p] ?? 0) - v;
  }
  return out;
}

export interface Transfer {
  from: PersonId;
  to: PersonId;
  amount: number;
}

/** Le moins de virements possible pour remettre les comptes à zéro. */
export function settle(bal: Record<PersonId, number>): Transfer[] {
  const debt = Object.entries(bal).filter(([, v]) => v < 0).map(([p, v]) => ({ p, v: -v })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1));
  const cred = Object.entries(bal).filter(([, v]) => v > 0).map(([p, v]) => ({ p, v })).sort((a, b) => b.v - a.v || (a.p < b.p ? -1 : 1));
  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debt.length && j < cred.length) {
    const amount = Math.min(debt[i].v, cred[j].v);
    if (amount > 0) out.push({ from: debt[i].p, to: cred[j].p, amount });
    debt[i].v -= amount;
    cred[j].v -= amount;
    if (debt[i].v === 0) i++;
    if (cred[j].v === 0) j++;
  }
  return out;
}

/* ---------- Saisie ---------- */

export interface ExpenseInput {
  kind: Expense['kind'];
  name: string;
  date: ISODate;
  amount: number;
  currency: string;
  rate: number;
  paidBy: PersonId;
  tag: string | null;
  split: Split;
  items?: string[];
  lines?: string[];
}

/** Une division bien formée : les personnes cochées, des valeurs complètes en pourcentage ou en montants. */
function cleanSplit(split: Split, amount: number): Split {
  const people = [...new Set(split.people)];
  if (split.mode === 'foyer') return { mode: 'foyer', people };
  if (split.mode === 'egal' || !people.length) return { mode: 'egal', people };
  const total = split.mode === 'pourcent' ? 10000 : amount;
  const values = Object.fromEntries(people.map((p) => [p, Math.max(0, Math.round(split.values?.[p] ?? 0))]));
  // Si les parts ne tombent pas juste, on les remet à l'échelle du total
  const sum = Object.values(values).reduce((a, b) => a + b, 0);
  if (sum !== total) apportion(total, people.map((p) => values[p] || 0)).forEach((v, i) => (values[people[i]] = v));
  return { mode: split.mode, people, values };
}

export function saveExpense(state: AppState, input: ExpenseInput, by: PersonId | null, now: number, id?: string): AppState {
  const e: Expense = {
    ...input,
    name: input.name.trim() || (input.kind === 'remboursement' ? 'Remboursement' : 'Dépense'),
    amount: Math.max(0, Math.round(input.amount)),
    rate: input.currency === state.finance.currency ? 1 : input.rate > 0 ? input.rate : 1,
    split: input.kind === 'remboursement' ? { mode: 'egal', people: input.split.people.slice(0, 1) } : cleanSplit(input.split, input.amount),
    id: id ?? uid(),
    by,
    at: id ? state.expenses.find((x) => x.id === id)?.at ?? now : now,
  };
  return { ...state, expenses: id ? state.expenses.map((x) => (x.id === id ? e : x)) : [...state.expenses, e] };
}

export function deleteExpense(state: AppState, id: string): AppState {
  return { ...state, expenses: state.expenses.filter((x) => x.id !== id) };
}

/** Enregistre un remboursement proposé (« Jennifer rembourse 23,40 € à Hugo »). */
export function recordTransfer(state: AppState, t: Transfer, date: ISODate, by: PersonId | null, now: number): AppState {
  return saveExpense(
    state,
    { kind: 'remboursement', name: 'Remboursement', date, amount: t.amount, currency: state.finance.currency, rate: 1, paidBy: t.from, tag: null, split: { mode: 'egal', people: [t.to] } },
    by,
    now,
  );
}

/* ---------- Étiquettes ---------- */

export const DEFAULT_TAGS: Tag[] = [
  { id: 'tag-courses', name: 'Courses', icon: 'cart', color: '#7fd38a' },
  { id: 'tag-logement', name: 'Logement', icon: 'house', color: '#9db5e0' },
  { id: 'tag-factures', name: 'Factures', icon: 'bolt', color: '#ffd34d' },
  { id: 'tag-resto', name: 'Restaurants', icon: 'fork', color: '#f2994a' },
  { id: 'tag-fastfood', name: 'Fast-food', icon: 'burger', color: '#ff6b6b' },
  { id: 'tag-sorties', name: 'Sorties', icon: 'ticket', color: '#e3a3ff' },
  { id: 'tag-transport', name: 'Transport', icon: 'car', color: '#8cc8ff' },
  { id: 'tag-sante', name: 'Santé', icon: 'cross', color: '#ff8fab' },
  { id: 'tag-animaux', name: 'Animaux', icon: 'paw', color: '#f7d9a8' },
  { id: 'tag-maison', name: 'Maison', icon: 'sofa', color: '#c9a7ff' },
  { id: 'tag-cadeaux', name: 'Cadeaux', icon: 'gift', color: '#ff6b9a' },
  { id: 'tag-voyages', name: 'Voyages', icon: 'plane', color: '#6fd6c8' },
  { id: 'tag-abonnements', name: 'Abonnements', icon: 'loop', color: '#b9b2d6' },
];

export const TAGS_VERSION = 2;

/** Crée les étiquettes de départ (identifiants fixes, pour que deux appareils tombent d'accord). */
export const ensureTags = (state: AppState): AppState =>
  state.tags.length ? state : { ...state, tags: DEFAULT_TAGS, finance: { ...state.finance, tagsVersion: TAGS_VERSION } };

/**
 * Met à jour les étiquettes d'un foyer qui existait déjà, une seule fois :
 * « Restos et cafés » devient « Restaurants » (si on ne l'avait pas renommée), et « Fast-food » arrive.
 */
export function upgradeTags(state: AppState): AppState {
  if (!state.tags.length || (state.finance.tagsVersion ?? 1) >= TAGS_VERSION) return state;
  let tags = state.tags.map((t) => (t.id === 'tag-resto' && t.name === 'Restos et cafés' ? { ...t, name: 'Restaurants' } : t));
  if (!tags.some((t) => t.id === 'tag-fastfood')) {
    const ff = DEFAULT_TAGS.find((t) => t.id === 'tag-fastfood')!;
    const i = tags.findIndex((t) => t.id === 'tag-resto');
    tags = i >= 0 ? [...tags.slice(0, i + 1), ff, ...tags.slice(i + 1)] : [...tags, ff];
  }
  return { ...state, tags, finance: { ...state.finance, tagsVersion: TAGS_VERSION } };
}

/** Enseignes et plats de fast-food (en minuscules, sans accents). */
const FAST_FOOD_WORDS = [
  // Les chaînes
  'mcdo', 'mc ?do', 'macdo', 'mac ?do', 'mcdonalds?', 'mc ?donalds?', 'domac', 'do ?mac', 'deumac', 'mcdal',
  'burger ?king', 'bk', 'kfc', 'quick', 'subway', 'sub', 'five ?guys', 'big ?fernand', 'o ?tacos', 'tacos ?avenue', 'french ?tacos',
  'pizza ?hut', 'dominos?', 'popeyes', 'taco ?bell', 'chipotle', 'flunch', 'brioche ?doree', 'pomme ?de ?pain', 'class ?croute',
  'bagelstein', 'king ?marcel', 'burger ?&? ?fries', 'chicken ?street', 'pitaya ?street',
  // Vos adresses
  'gimm(y|ies)', 'gummy', 'tatcho', 'crousty', 'chikin', 'jo ?s ?burger', 'barlou', 'glam',
  // Les plats
  'burgers?', 'bjrger', 'cheese', 'kebab', 'kebap', 'keb', 'doner', 'grecs?', 'grecque', 'tacos', 'burritos?', 'nachos',
  'pizzas?', 'shawarmax?', 'falafels?', 'frites', 'friterie', 'nuggets?', 'chicken', 'hot ?dogs?', 'panini', 'croque',
  'sandwichs?', 'dwich', 'wraps?', 'bagels?', 'mal ?bou(f|ffe)', 'fast ?food',
];
const FAST_FOOD = new RegExp(`\\b(${FAST_FOOD_WORDS.join('|')})\\b`);
const plain = (s: string) => s.replace(/œ/gi, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Le nom fait penser à du fast-food (McDo, kebab, burger, tacos...). */
export const isFastFood = (name: string): boolean => FAST_FOOD.test(plain(name));

/** Les dépenses de « Restaurants » qui ressemblent à du fast-food, à ranger d'un geste. */
export const fastFoodCandidates = (state: AppState): Expense[] => state.expenses.filter((e) => e.kind === 'depense' && e.tag === 'tag-resto' && isFastFood(e.name));

export const moveToFastFood = (state: AppState, ids: string[]): AppState => {
  const set = new Set(ids);
  return { ...upgradeTags(state), expenses: state.expenses.map((e) => (set.has(e.id) ? { ...e, tag: 'tag-fastfood' } : e)) };
};

export function saveTag(state: AppState, tag: Omit<Tag, 'id'> & { id?: string }): AppState {
  const t: Tag = { ...tag, id: tag.id ?? 'tag-' + uid(), name: tag.name.trim() || 'Étiquette' };
  const exists = state.tags.some((x) => x.id === t.id);
  return { ...state, tags: exists ? state.tags.map((x) => (x.id === t.id ? t : x)) : [...state.tags, t] };
}

/** Supprime une étiquette : les dépenses qui l'avaient n'en ont plus. */
export function deleteTag(state: AppState, id: string): AppState {
  return { ...state, tags: state.tags.filter((t) => t.id !== id), expenses: state.expenses.map((e) => (e.tag === id ? { ...e, tag: null } : e)) };
}

export const setHomeCurrency = (state: AppState, currency: string): AppState => ({ ...state, finance: { ...state.finance, currency } });

/* ---------- Résumés ---------- */

export interface TagTotal {
  tag: string | null;
  total: number;
}

/** Les dépenses d'un mois par étiquette (sans les remboursements), dans la devise du foyer. */
export function monthByTag(state: AppState, month: string): TagTotal[] {
  const by = new Map<string | null, number>();
  for (const e of state.expenses) {
    if (e.kind !== 'depense' || !e.date.startsWith(month)) continue;
    by.set(e.tag, (by.get(e.tag) ?? 0) + homeAmount(e, state.finance.currency));
  }
  return [...by.entries()].map(([tag, total]) => ({ tag, total })).sort((a, b) => b.total - a.total);
}

/** Ce que la dépense représente pour une personne : sa part, dans la devise du foyer. */
export const myShare = (state: AppState, e: Expense, me: PersonId): number => sharesIn(state, e)[me] ?? 0;

/* ---------- Qui doit à qui ---------- */

/**
 * Les dettes entre chaque paire de personnes, sans simplification : ce que chacun doit
 * directement à chaque autre, une fois compensé dans les deux sens et les remboursements déduits.
 */
export function pairDebts(state: AppState): Transfer[] {
  const owe = new Map<string, number>(); // « a>b » : ce que a doit à b
  const add = (a: PersonId, b: PersonId, v: number) => owe.set(`${a}>${b}`, (owe.get(`${a}>${b}`) ?? 0) + v);
  for (const e of state.expenses) {
    for (const [p, v] of Object.entries(sharesIn(state, e))) if (p !== e.paidBy && v) add(p, e.paidBy, v);
  }
  const ids = [...new Set([...owe.keys()].flatMap((k) => k.split('>')))].sort();
  const out: Transfer[] = [];
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i];
      const b = ids[j];
      const net = (owe.get(`${a}>${b}`) ?? 0) - (owe.get(`${b}>${a}`) ?? 0);
      if (net > 0) out.push({ from: a, to: b, amount: net });
      if (net < 0) out.push({ from: b, to: a, amount: -net });
    }
  return out.sort((x, y) => y.amount - x.amount);
}

export interface PersonTotals {
  /** Ce que la personne a payé pour des dépenses (sans les remboursements). */
  paid: number;
  /** Sa part de ces dépenses. */
  share: number;
  /** Remboursements versés aux autres, et reçus des autres. */
  sent: number;
  received: number;
}

/** Ce que chacun a avancé et consommé, sur une période (toutes les dates si non précisée). */
export function personTotals(state: AppState, from?: ISODate, to?: ISODate): Record<PersonId, PersonTotals> {
  const home = state.finance.currency;
  const zero = (): PersonTotals => ({ paid: 0, share: 0, sent: 0, received: 0 });
  const out: Record<PersonId, PersonTotals> = Object.fromEntries(state.people.map((p) => [p.id, zero()]));
  for (const e of state.expenses) {
    if ((from && e.date < from) || (to && e.date > to)) continue;
    const v = homeAmount(e, home);
    if (e.kind === 'remboursement') {
      (out[e.paidBy] ??= zero()).sent += v;
      for (const [p, sv] of Object.entries(sharesIn(state, e))) (out[p] ??= zero()).received += sv;
      continue;
    }
    (out[e.paidBy] ??= zero()).paid += v;
    for (const [p, sv] of Object.entries(sharesIn(state, e))) (out[p] ??= zero()).share += sv;
  }
  return out;
}

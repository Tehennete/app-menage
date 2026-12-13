/*
 * Bilan global : les chiffres des courses, des finances et de la vie à plusieurs sur une période.
 * (Le bilan du ménage, lui, est dans engine.ts et statistics.ts.)
 */
import type { AppState, ISODate, PersonId } from './types';
import { homeAmount } from './finance';
import { sharesIn } from './share';
import { sectionPath } from './catalog';

/** Le jour (local) d'un horodatage. */
export const dayOf = (at: number): ISODate => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Début d'une période qui finit aujourd'hui : ce mois-ci, les 3 ou les 12 derniers mois (mois entiers). */
export function periodStart(today: ISODate, months: number): ISODate {
  const [y, m] = today.split('-').map(Number);
  const d = new Date(y, m - months, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

/** Les mois de la période, du plus ancien au plus récent (« 2026-10 »). */
export function monthsBetween(from: ISODate, to: ISODate): string[] {
  const out: string[] = [];
  let [y, m] = from.split('-').map(Number);
  const end = to.slice(0, 7);
  for (let i = 0; i < 240; i++) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    out.push(key);
    if (key >= end) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

export interface Count {
  key: string;
  label: string;
  count: number;
}

const top = (map: Map<string, Count>, n: number) => [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr')).slice(0, n);

/* ---------- Courses ---------- */

export interface CourseStats {
  bought: number;
  /** Jours où des courses ont été faites. */
  trips: number;
  topItems: Count[];
  bySection: Count[];
  byPerson: Record<PersonId, number>;
}

export function courseStats(state: AppState, from: ISODate, to: ISODate): CourseStats {
  const items = new Map(state.catItems.map((i) => [i.id, i]));
  const days = new Set<string>();
  const byItem = new Map<string, Count>();
  const bySection = new Map<string, Count>();
  const byPerson: Record<PersonId, number> = {};
  let bought = 0;
  for (const x of state.shop) {
    if (!x.doneAt) continue;
    const d = dayOf(x.doneAt);
    if (d < from || d > to) continue;
    bought++;
    days.add(d);
    const k = x.cat ?? x.name.toLowerCase();
    const item = byItem.get(k) ?? { key: k, label: x.name, count: 0 };
    item.count++;
    byItem.set(k, item);
    const sec = x.cat ? sectionPath(state, items.get(x.cat)?.section ?? '')[0] : undefined;
    const sk = sec?.id ?? 'autre';
    const s = bySection.get(sk) ?? { key: sk, label: sec?.name ?? 'Autre', count: 0 };
    s.count++;
    bySection.set(sk, s);
    if (x.doneBy) byPerson[x.doneBy] = (byPerson[x.doneBy] ?? 0) + 1;
  }
  return { bought, trips: days.size, topItems: top(byItem, 8), bySection: top(bySection, 8), byPerson };
}

/* ---------- Finances ---------- */

export interface MoneyStats {
  total: number;
  months: { month: string; total: number }[];
  byTag: { tag: string | null; total: number }[];
  /** Ce que chacun a payé, et sa part des dépenses. */
  byPerson: Record<PersonId, { paid: number; share: number }>;
}

export function moneyStats(state: AppState, from: ISODate, to: ISODate): MoneyStats {
  const home = state.finance.currency;
  const months = new Map(monthsBetween(from, to).map((m) => [m, 0]));
  const byTag = new Map<string | null, number>();
  const byPerson: MoneyStats['byPerson'] = Object.fromEntries(state.people.filter((p) => !p.left).map((p) => [p.id, { paid: 0, share: 0 }]));
  let total = 0;
  for (const e of state.expenses) {
    if (e.kind !== 'depense' || e.date < from || e.date > to) continue;
    const v = homeAmount(e, home);
    total += v;
    months.set(e.date.slice(0, 7), (months.get(e.date.slice(0, 7)) ?? 0) + v);
    byTag.set(e.tag, (byTag.get(e.tag) ?? 0) + v);
    (byPerson[e.paidBy] ??= { paid: 0, share: 0 }).paid += v;
    // La part de chacun : même calcul que pour les soldes
    for (const [p, sv] of Object.entries(sharesIn(state, e))) (byPerson[p] ??= { paid: 0, share: 0 }).share += sv;
  }
  return {
    total,
    months: [...months.entries()].map(([month, t]) => ({ month, total: t })),
    byTag: [...byTag.entries()].map(([tag, t]) => ({ tag, total: t })).sort((a, b) => b.total - a.total),
    byPerson,
  };
}

/* ---------- Vie à plusieurs ---------- */

export interface UsStats {
  wishesAdded: number;
  wishesDone: { text: string; date: ISODate }[];
  notesBy: Record<PersonId, number>;
  heartsTo: Record<PersonId, number>;
  /** Envies qui attendent, les plus partagées d'abord. */
  waiting: { text: string; likes: number }[];
}

export function usStats(state: AppState, from: ISODate, to: ISODate): UsStats {
  const inRange = (at: number) => {
    const d = dayOf(at);
    return d >= from && d <= to;
  };
  const notesBy: Record<PersonId, number> = {};
  const heartsTo: Record<PersonId, number> = {};
  for (const n of state.notes) {
    if (!inRange(n.at)) continue;
    notesBy[n.from] = (notesBy[n.from] ?? 0) + 1;
    heartsTo[n.from] = (heartsTo[n.from] ?? 0) + (n.hearts?.length ?? 0);
  }
  return {
    wishesAdded: state.wishes.filter((w) => inRange(w.at)).length,
    wishesDone: state.wishes
      .filter((w) => w.doneAt && inRange(w.doneAt))
      .sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
      .map((w) => ({ text: w.text, date: dayOf(w.doneAt!) })),
    notesBy,
    heartsTo,
    waiting: state.wishes
      .filter((w) => !w.doneAt)
      .sort((a, b) => b.likes.length - a.likes.length || b.at - a.at)
      .slice(0, 5)
      .map((w) => ({ text: w.text, likes: w.likes.length })),
  };
}


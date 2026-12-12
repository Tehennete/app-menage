/*
 * Le résumé d'un mois : ce qui a été fait, acheté, dépensé, et la vie des animaux,
 * à lire dans le Bilan ou à partager en texte.
 */
import type { AppState, ISODate, PersonId } from './types';
import { addDays } from './dates';
import { share } from './engine';
import { balances, formatMoney, settle, type Transfer } from './finance';
import { courseStats, moneyStats, usStats } from './overview';
import { timeByRoom, topTasks, totals, durationLabel } from './statistics';
import { formatWeight, healthOf, minutesText } from './health';

export const monthBounds = (month: string): { from: ISODate; to: ISODate } => {
  const [y, m] = month.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  return { from: `${month}-01`, to: addDays(next, -1) };
};

export const shiftMonth = (month: string, n: number): string => {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};

export const monthName = (month: string): string => new Date(month + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

export interface AnimalMonth {
  id: string;
  name: string;
  weight: { grams: number; delta: number | null } | null;
  vaccins: string[];
  soins: string[];
  vetVisits: number;
  outings: number;
  outingMinutes: number;
}

export interface MonthSummary {
  month: string;
  from: ISODate;
  to: ISODate;
  chores: { tasks: number; minutes: number; points: number; byPerson: Record<PersonId, number>; top: { name: string; count: number }[]; room: string | null };
  shopping: { bought: number; checkouts: number; top: string[] };
  money: { total: number; topTags: { name: string; total: number }[]; paid: Record<PersonId, number>; owed: Transfer[] };
  animals: AnimalMonth[];
  us: { wishesDone: string[]; notes: number; hearts: number };
  /** Rien du tout ce mois-là. */
  empty: boolean;
}

export function monthSummary(state: AppState, month: string): MonthSummary {
  const { from, to } = monthBounds(month);
  const t = totals(state, from, to);
  const byPerson: Record<PersonId, number> = Object.fromEntries(state.people.filter((p) => !p.left).map((p) => [p.id, 0]));
  for (const e of state.log) if (!e.imported && !e.coveredBy && e.date >= from && e.date <= to) for (const p of e.by) byPerson[p] = (byPerson[p] ?? 0) + share(e, p);
  for (const p in byPerson) byPerson[p] = Math.round(byPerson[p]);
  const rooms = timeByRoom(state, from, to);

  const c = courseStats(state, from, to);
  const checkouts = state.expenses.filter((e) => e.items?.length && e.date >= from && e.date <= to).length;

  const m = moneyStats(state, from, to);
  const tagName = (id: string | null) => (id ? state.tags.find((x) => x.id === id)?.name ?? 'Autre' : 'Sans étiquette');
  // Les soldes à la fin du mois : toutes les dépenses jusqu'à cette date
  const owed = settle(balances({ ...state, expenses: state.expenses.filter((e) => e.date <= to) }));

  const animals: AnimalMonth[] = state.animals.map((a) => {
    const list = healthOf(state, a.id).filter((h) => h.date >= from && h.date <= to);
    const allWeights = healthOf(state, a.id, 'poids').filter((h) => h.grams && h.date <= to);
    const inMonth = allWeights.filter((h) => h.date >= from);
    const last = inMonth[0];
    const before = last ? allWeights.find((h) => h.date < from) ?? inMonth[inMonth.length - 1] : undefined;
    return {
      id: a.id,
      name: a.name,
      weight: last ? { grams: last.grams!, delta: before && before.id !== last.id ? last.grams! - before.grams! : null } : null,
      vaccins: list.filter((h) => h.kind === 'vaccin').map((h) => h.name ?? 'Vaccin'),
      soins: list.filter((h) => h.kind === 'soin').map((h) => h.name ?? 'Traitement'),
      vetVisits: list.filter((h) => h.kind === 'veto').length,
      outings: list.filter((h) => h.kind === 'sortie').length,
      outingMinutes: list.filter((h) => h.kind === 'sortie').reduce((s, h) => s + (h.minutes ?? 0), 0),
    };
  });

  const u = usStats(state, from, to);
  const out: MonthSummary = {
    month,
    from,
    to,
    chores: { tasks: t.tasks, minutes: t.minutes, points: t.points, byPerson, top: topTasks(state, from, to, 3).map((x) => ({ name: x.name, count: x.count })), room: rooms[0]?.name ?? null },
    shopping: { bought: c.bought, checkouts, top: c.topItems.slice(0, 3).map((x) => x.label) },
    money: {
      total: m.total,
      topTags: m.byTag.slice(0, 3).map((x) => ({ name: tagName(x.tag), total: x.total })),
      paid: Object.fromEntries(Object.entries(m.byPerson).map(([p, v]) => [p, v.paid])),
      owed,
    },
    animals,
    us: { wishesDone: u.wishesDone.map((w) => w.text), notes: Object.values(u.notesBy).reduce((a, b) => a + b, 0), hearts: Object.values(u.heartsTo).reduce((a, b) => a + b, 0) },
    empty: false,
  };
  out.empty = !t.tasks && !c.bought && !m.total && !animals.some((a) => a.weight || a.vaccins.length || a.soins.length || a.vetVisits || a.outings) && !out.us.notes && !out.us.wishesDone.length;
  return out;
}

const plural = (n: number, one: string, many = one + 's') => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;

/** Le résumé en texte simple, à partager dans une conversation. */
export function summaryText(state: AppState, s: MonthSummary): string {
  const cur = state.finance.currency;
  const name = (p: PersonId) => state.people.find((x) => x.id === p)?.name ?? '?';
  const several = state.people.filter((p) => !p.left).length > 1;
  const lines: string[] = [`${state.home.name} · ${monthName(s.month)}`, ''];
  if (s.chores.tasks) {
    lines.push(`Ménage : ${plural(s.chores.tasks, 'tâche faite', 'tâches faites')}${s.chores.minutes ? `, ${durationLabel(s.chores.minutes)}` : ''}, ${plural(s.chores.points, 'point')}.`);
    if (several) lines.push('  ' + Object.entries(s.chores.byPerson).map(([p, v]) => `${name(p)} ${v} pts`).join(' · '));
    if (s.chores.top.length) lines.push(`  Le plus fait : ${s.chores.top.map((x) => `${x.name} (${x.count})`).join(', ')}`);
  }
  if (s.shopping.bought) lines.push(`Courses : ${plural(s.shopping.bought, 'article acheté', 'articles achetés')}${s.shopping.checkouts ? `, ${plural(s.shopping.checkouts, 'passage', 'passages')} en caisse` : ''}.`);
  if (s.money.total) {
    lines.push(`Dépenses : ${formatMoney(s.money.total, cur)}${s.money.topTags.length ? ` (${s.money.topTags.map((x) => `${x.name} ${formatMoney(x.total, cur)}`).join(', ')})` : ''}.`);
    if (several) lines.push('  ' + (s.money.owed.length ? s.money.owed.map((x) => `${name(x.from)} doit ${formatMoney(x.amount, cur)} à ${name(x.to)}`).join(', ') : 'Les comptes sont à zéro') + ' à la fin du mois.');
  }
  for (const a of s.animals) {
    const bits: string[] = [];
    if (a.weight) bits.push(`${formatWeight(a.weight.grams)}${a.weight.delta ? ` (${a.weight.delta > 0 ? '+' : '−'}${formatWeight(Math.abs(a.weight.delta))})` : ''}`);
    if (a.vaccins.length) bits.push(`vaccin ${a.vaccins.join(', ')}`);
    if (a.soins.length) bits.push(a.soins.join(', ').toLowerCase());
    if (a.vetVisits) bits.push(plural(a.vetVisits, 'visite', 'visites') + ' chez le véto');
    if (a.outings) bits.push(`${plural(a.outings, 'sortie')} (${minutesText(a.outingMinutes)})`);
    if (bits.length) lines.push(`${a.name} : ${bits.join(', ')}.`);
  }
  if (s.us.wishesDone.length) lines.push(`Envies réalisées : ${s.us.wishesDone.join(', ')}.`);
  if (s.us.notes) lines.push(`${plural(s.us.notes, 'petit mot', 'petits mots')}${s.us.hearts ? `, ${plural(s.us.hearts, 'cœur')}` : ''}.`);
  if (s.empty) lines.push('Rien de noté ce mois-ci.');
  return lines.join('\n');
}

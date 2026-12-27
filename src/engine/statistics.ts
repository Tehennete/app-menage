/*
 * Statistiques du Bilan : points dans le temps, temps passé par pièce,
 * tâches souvent faites en retard, tâches les plus faites.
 */
import type { AppState, ISODate, LogEntry, PersonId, Task } from './types';
import { addDays, diffDays, monday, weekday } from './dates';
import { GLOBAL_NAME, activeIds, capOf, catchUp, capsFor, isAbsent, nextDue, share } from './engine';

export type StatUnit = 'week' | 'month';

export interface Bucket {
  from: ISODate;
  to: ISODate;
  /** Points faits par personne. */
  done: Record<PersonId, number>;
  /** Points prévus par personne (ce que chacun s'était donné). */
  planned: Record<PersonId, number>;
}

const monthStart = (d: ISODate): ISODate => d.slice(0, 8) + '01';
const nextMonth = (d: ISODate): ISODate => {
  const [y, m] = d.split('-').map(Number);
  return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
};

/** Ce qui compte : les vraies tâches faites ici (pas les dates reprises d'une ancienne app, pas les tâches couvertes). */
const counted = (e: LogEntry) => !e.imported && !e.coveredBy;

/** Les dernières semaines (ou derniers mois), de la plus ancienne à la plus récente. */
export function pointsSeries(state: AppState, today: ISODate, unit: StatUnit, count: number): Bucket[] {
  const ids = activeIds(state);
  const starts: ISODate[] = [];
  let start = unit === 'week' ? monday(today) : monthStart(today);
  for (let i = 0; i < count; i++) {
    starts.unshift(start);
    start = unit === 'week' ? addDays(start, -7) : monthStart(addDays(start, -1));
  }
  return starts.map((from) => {
    const to = unit === 'week' ? addDays(from, 6) : addDays(nextMonth(from), -1);
    const done: Record<PersonId, number> = Object.fromEntries(ids.map((p) => [p, 0]));
    const planned: Record<PersonId, number> = Object.fromEntries(ids.map((p) => [p, 0]));
    for (const e of state.log) if (counted(e) && e.date >= from && e.date <= to) for (const p of e.by) if (p in done) done[p] += share(e, p);
    const a = from < state.createdOn ? state.createdOn : from;
    const b = to > today ? today : to;
    for (let d = a; d <= b; d = addDays(d, 1)) {
      const caps = capsFor(state, d);
      for (const p of ids) if (!isAbsent(state, p, d)) planned[p] += capOf(caps, p, weekday(d));
    }
    for (const p of ids) {
      done[p] = Math.round(done[p]);
      planned[p] = Math.round(planned[p]);
    }
    return { from, to, done, planned };
  });
}

/** Durée d'une tâche faite : le chrono si on l'a mesurée, sinon la durée prévue de la tâche. */
const minutesOf = (e: LogEntry, tasks: Map<string, Task>): number => e.minutes ?? (e.taskId ? tasks.get(e.taskId)?.minutes : null) ?? 0;

export interface Totals {
  tasks: number;
  minutes: number;
  points: number;
}

export function totals(state: AppState, from: ISODate, to: ISODate): Totals {
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const out: Totals = { tasks: 0, minutes: 0, points: 0 };
  for (const e of state.log) {
    if (!counted(e) || e.date < from || e.date > to) continue;
    out.tasks++;
    out.minutes += minutesOf(e, tasks);
    out.points += e.points;
  }
  out.points = Math.round(out.points);
  return out;
}

export interface RoomTime {
  roomId: string | null;
  name: string;
  minutes: number;
}

/** Le temps passé dans chaque pièce, de la plus prenante à la moins. */
export function timeByRoom(state: AppState, from: ISODate, to: ISODate): RoomTime[] {
  const tasks = new Map(state.tasks.map((t) => [t.id, t]));
  const by = new Map<string | null, number>();
  for (const e of state.log) {
    if (!counted(e) || e.date < from || e.date > to) continue;
    by.set(e.roomId, (by.get(e.roomId) ?? 0) + minutesOf(e, tasks));
  }
  return [...by.entries()]
    .map(([roomId, minutes]) => ({ roomId, minutes, name: roomId === null ? GLOBAL_NAME : state.rooms.find((r) => r.id === roomId)?.name ?? 'Pièce supprimée' }))
    .filter((r) => r.minutes > 0)
    .sort((a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name));
}

export interface LateTask {
  task: Task;
  /** Retard moyen, en jours, au moment où elle a été faite. */
  avgLate: number;
  /** Nombre de fois comptées. */
  times: number;
}

/**
 * Les tâches souvent faites en retard sur la période : pour chaque fois où elle a été faite,
 * l'écart avec la date où elle était prévue (d'après la fois d'avant).
 */
export function lateTasks(state: AppState, from: ISODate, to: ISODate, max = 5): LateTask[] {
  const byTask = new Map<string, LogEntry[]>();
  for (const e of state.log) if (e.taskId && !e.oneOff) byTask.set(e.taskId, [...(byTask.get(e.taskId) ?? []), e]);
  const out: LateTask[] = [];
  for (const task of state.tasks) {
    const list = [...new Map((byTask.get(task.id) ?? []).map((e) => [e.date, e])).values()].sort((a, b) => (a.date < b.date ? -1 : 1));
    const lates: number[] = [];
    for (let i = 1; i < list.length; i++) {
      const e = list[i];
      if (!counted(e) || e.date < from || e.date > to) continue;
      const due = nextDue(task, list[i - 1].date);
      if (due) lates.push(Math.max(0, diffDays(e.date, catchUp(state, due, e.date))));
    }
    if (lates.length >= 2) {
      const avgLate = lates.reduce((a, b) => a + b, 0) / lates.length;
      if (avgLate >= 1) out.push({ task, avgLate: Math.round(avgLate * 10) / 10, times: lates.length });
    }
  }
  return out.sort((a, b) => b.avgLate - a.avgLate || b.times - a.times).slice(0, max);
}

export interface TopTask {
  name: string;
  count: number;
  /** Qui l'a faite le plus souvent. */
  mostBy: PersonId | null;
}

/** Les tâches les plus souvent faites sur la période. */
export function topTasks(state: AppState, from: ISODate, to: ISODate, max = 5): TopTask[] {
  const by = new Map<string, { name: string; count: number; who: Map<PersonId, number> }>();
  for (const e of state.log) {
    if (!counted(e) || e.date < from || e.date > to) continue;
    const key = e.taskId ?? 'ponctuelle:' + e.name.toLowerCase();
    const cur = by.get(key) ?? { name: e.name, count: 0, who: new Map() };
    cur.count++;
    for (const p of e.by) cur.who.set(p, (cur.who.get(p) ?? 0) + 1);
    by.set(key, cur);
  }
  return [...by.values()]
    .map((x) => {
      const ranked = [...x.who.entries()].sort((a, b) => b[1] - a[1]);
      // Une seule personne en tête, sinon personne (à égalité)
      const mostBy = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
      return { name: x.name, count: x.count, mostBy };
    })
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, max);
}

/** « 45 min », « 3 h », « 3 h 20 ». */
export const durationLabel = (minutes: number): string => {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
};

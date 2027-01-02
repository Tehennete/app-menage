/*
 * Gérer le retard : « repartir à neuf » (garder l'essentiel, replanifier le reste sur les jours qui viennent) et
 * proposer un rythme plus proche de la réalité.
 */
import type { AppState, Cycle, ISODate, Task } from './types';
import { type DayPlan, type LogIndex, activeIds, capOf, capsFor, cycleLength, dueWith, homeAway, indexLog, isAbsent, isGrace, isPaused, lastEntry, nextDue, pressure, taskWeight } from './engine';
import { awayModeOf, isTrash } from './awayMode';
import { addDays, diffDays, weekday } from './dates';

const MAX_DAYS = 14;

export interface LateTaskRow {
  task: Task;
  late: number;
}

/** Ce qu'on garde d'office en repartant à neuf : ce qui revient sans cesse, les heures fixes, les bêtes, les plantes, les poubelles. */
export function isEssential(t: Task): boolean {
  const mode = awayModeOf(t);
  return !!t.time || (cycleLength(t.cycle) ?? 99) <= 3 || mode === 'do' || mode === 'pets-do' || isTrash(t);
}

/** Les tâches vraiment en retard aujourd'hui, même celles qui attendent un jour moins chargé, les plus pressées d'abord. */
export function lateList(state: AppState, plan: DayPlan, today: ISODate, idx: LogIndex = indexLog(state.log)): LateTaskRow[] {
  const ids = new Set([...plan.rows.filter((r) => !r.done).map((r) => r.task.id), ...plan.spread.map((t) => t.id), ...plan.postponed.map((t) => t.id)]);
  const out: LateTaskRow[] = [];
  for (const task of state.tasks) {
    if (!ids.has(task.id) || task.cycle.kind === 'after') continue;
    const due = dueWith(state, task, lastEntry(idx, task.id, today)?.date ?? null, today);
    const late = due ? diffDays(today, due) : 0;
    if (late > 0 && !isGrace(task.cycle, late)) out.push({ task, late });
  }
  return out.sort((a, b) => pressure(b.task.cycle, b.late) - pressure(a.task.cycle, a.late) || a.task.name.localeCompare(b.task.name));
}

/**
 * Un jour pour chaque tâche à replanifier, à partir de demain : le premier où elle tient dans ce que le foyer s'est
 * donné, sinon le moins chargé. Une tâche ne glisse jamais de plus d'un demi-cycle, ni de plus de deux semaines.
 */
export function freshPlan(state: AppState, ids: string[], today: ISODate, idx: LogIndex = indexLog(state.log)): Map<string, ISODate> {
  const moving = new Set(ids);
  const days = Array.from({ length: MAX_DAYS }, (_, i) => addDays(today, i + 1));
  const cap = new Map(days.map((d) => {
    const caps = capsFor(state, d);
    const total = homeAway(state, d) ? 0 : activeIds(state).filter((p) => !isAbsent(state, p, d)).reduce((a, p) => a + capOf(caps, p, weekday(d)), 0);
    return [d, total];
  }));
  const load = new Map(days.map((d) => [d, 0]));
  const add = (d: ISODate, w: number) => load.has(d) && load.set(d, load.get(d)! + w);
  // Ce qui est déjà prévu ces jours-là
  for (const t of state.tasks) {
    if (moving.has(t.id)) continue;
    let d = dueWith(state, t, lastEntry(idx, t.id, today)?.date ?? null, today);
    if (d && d <= today) d = nextDue(t, today);
    for (let i = 0; d && d <= days[MAX_DAYS - 1] && i < MAX_DAYS; i++) {
      if (!isPaused(t, d)) add(d, taskWeight(t));
      const n = nextDue(t, d);
      d = n && n > d ? n : null;
    }
  }
  const late = (t: Task) => {
    const due = dueWith(state, t, lastEntry(idx, t.id, today)?.date ?? null, today);
    return due ? diffDays(today, due) : 0;
  };
  const out = new Map<string, ISODate>();
  const list = state.tasks.filter((t) => moving.has(t.id)).sort((a, b) => pressure(b.cycle, late(b)) - pressure(a.cycle, late(a)) || a.id.localeCompare(b.id));
  for (const t of list) {
    const w = taskWeight(t);
    const limit = Math.min(MAX_DAYS, Math.max(2, Math.ceil((cycleLength(t.cycle) ?? 4) / 2)));
    const open = days.filter((d, i) => cap.get(d)! > 0 && !isPaused(t, d) && (i < limit || days.slice(0, limit).every((x) => !cap.get(x))));
    const ratio = (d: ISODate) => (load.get(d)! + w) / cap.get(d)!;
    const day = open.find((d) => ratio(d) <= 1) ?? [...open].sort((a, b) => ratio(a) - ratio(b) || (a < b ? -1 : 1))[0] ?? days[0];
    out.set(t.id, day);
    add(day, w);
  }
  return out;
}

export function startFresh(state: AppState, ids: string[], today: ISODate, now: number): AppState {
  const plan = freshPlan(state, ids, today);
  if (!plan.size) return state;
  return { ...state, tasks: state.tasks.map((t) => (plan.has(t.id) ? { ...t, later: { date: plan.get(t.id)!, from: today }, pulled: null, updatedAt: now } : t)) };
}

/* ---------- Un rythme plus juste ---------- */

/** On n'en reparle pas avant ce nombre de jours, qu'on ait dit oui ou non. */
const ASK_AGAIN = 60;
const NICE = [1, 2, 3, 4, 5, 6, 7, 10, 14, 21, 30, 42, 60, 90, 120, 182, 365];
const median = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface PaceIdea {
  task: Task;
  /** Le rythme réel, arrondi à un intervalle parlant. */
  every: number;
}

/**
 * Une tâche faite, les quatre dernières fois, bien moins (ou bien plus) souvent que prévu : le rythme qu'elle a en
 * vrai. Les vacances ne comptent pas, et il faut au moins trois intervalles.
 */
export function paceIdea(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log)): PaceIdea | null {
  let best: (PaceIdea & { gap: number }) | null = null;
  for (const task of state.tasks) {
    if (task.cycle.kind !== 'interval' || task.cycle.every < 2) continue;
    if (task.paceAsked && diffDays(today, task.paceAsked) < ASK_AGAIN) continue;
    const every = task.cycle.every;
    const real = (idx.get(task.id) ?? []).filter((e) => !e.skip && e.date <= today);
    const dates = [...new Set(real.map((e) => e.date))].slice(-5);
    if (dates.length < 4) continue;
    const gaps = dates.slice(1).map((d, i) => {
      let n = 0;
      for (let x = dates[i]; x < d; x = addDays(x, 1)) if (!homeAway(state, x)) n++;
      return Math.max(1, n);
    });
    const med = median(gaps);
    const slower = med >= every * 1.5 && med - every >= 2;
    // Plus souvent : seulement si elle est faite pour elle-même, pas en même temps qu'une autre
    const faster = every >= 5 && med <= every * 0.6 && !real.some((e) => e.coveredBy && dates.includes(e.date));
    if (!slower && !faster) continue;
    const nice = NICE.reduce((a, b) => (Math.abs(b - med) < Math.abs(a - med) ? b : a));
    if (slower ? nice <= every : nice >= every) continue;
    const gap = Math.max(med / every, every / med);
    if (!best || gap > best.gap) best = { task, every: nice, gap };
  }
  return best && { task: best.task, every: best.every };
}

/** Oui (nouveau rythme) ou non (`every` absent) : dans les deux cas, on n'en reparle pas avant un moment. */
export function answerPace(state: AppState, taskId: string, every: number | null, today: ISODate, now: number): AppState {
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      if (t.id !== taskId) return t;
      const cycle: Cycle = every && t.cycle.kind === 'interval' ? { ...t.cycle, every } : t.cycle;
      return { ...t, cycle, paceAsked: today, updatedAt: now };
    }),
  };
}

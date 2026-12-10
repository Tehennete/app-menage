import type { AppState, Caps, Cycle, ISODate, Level, LogEntry, PersonId, Task } from './types';
import { DAY_NAMES, addDays, diffDays, formatShort, monday, monthEnd, monthStart, weekday, yearEnd, yearStart } from './dates';

/* ---------- Poids d'une tâche ---------- */

/** Coefficient de pénibilité, de 1 (plutôt agréable) à 5 (vraiment pénible). */
export const COEFS = [0.75, 0.9, 1, 1.25, 1.5];
export const HARDNESS_NAMES = ['Plutôt agréable', 'Facile', 'Neutre', 'Pénible', 'Vraiment pénible'];
/** Minute de mise en route ajoutée à chaque tâche, quelle que soit sa durée. */
export const STARTUP_MINUTES = 1;

/** Poids = (durée + mise en route) × coefficient de pénibilité, en "minutes d'effort". */
export const weight = (minutes: number, hardness: number): number => {
  const h = Math.min(5, Math.max(1, Math.round(hardness)));
  return Math.max(1, Math.round((minutes + STARTUP_MINUTES) * COEFS[h - 1]));
};

export const taskWeight = (t: Task): number => weight(t.minutes, t.hardness);

export const other = (p: PersonId): PersonId => (p === 'p1' ? 'p2' : 'p1');

/** Part des points d'une entrée qui revient à une personne. */
export const share = (e: LogEntry, p: PersonId): number =>
  e.by.includes(p) ? e.points / e.by.length : 0;

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/* ---------- Cycles ---------- */

/** Longueur moyenne du cycle en jours, ou null si la tâche n'est pas planifiée. */
export const cycleLength = (c: Cycle): number | null => {
  if (c.kind === 'interval') return Math.max(1, c.every);
  if (c.kind === 'weekdays') return c.days.length ? 7 / c.days.length : null;
  if (c.kind === 'once') return 4;
  return null;
};

const SHORT_DAYS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];

/** Fréquence en quelques mots, pour les listes : « tous les 3 j », « lun, jeu ». */
export const cycleShort = (c: Cycle): string => {
  if (c.kind === 'interval') return c.every <= 1 ? 'chaque jour' : `tous les ${c.every} j`;
  if (c.kind === 'weekdays') return c.days.length === 7 ? 'chaque jour' : [...c.days].sort((a, b) => a - b).map((d) => SHORT_DAYS[d]).join(', ');
  if (c.kind === 'once') return 'une fois';
  return 'à la demande';
};

/** Depuis quand la tâche a été faite : « aujourd'hui », « hier », « il y a 4 j », ou « jamais faite ». */
export const sinceLabel = (last: ISODate | null, today: ISODate): string => {
  if (!last) return 'jamais faite';
  const n = diffDays(today, last);
  return n <= 0 ? "faite aujourd'hui" : n === 1 ? 'faite hier' : `faite il y a ${n} j`;
};

export const cycleLabel = (c: Cycle): string => {
  if (c.kind === 'weekdays') {
    if (c.days.length === 0) return 'Aucun jour choisi';
    if (c.days.length === 7) return 'Tous les jours';
    return 'Le ' + [...c.days].sort((a, b) => a - b).map((d) => DAY_NAMES[d].toLowerCase()).join(', ');
  }
  if (c.kind === 'interval') {
    return c.every <= 1 ? 'Le lendemain de la dernière fois' : `Tous les ${c.every} jours après la dernière fois`;
  }
  if (c.kind === 'once') return 'Une seule fois, le ' + formatShort(c.date);
  return 'À la demande';
};

export type LogIndex = Map<string, LogEntry[]>;

/** Entrées du journal regroupées par tâche, de la plus ancienne à la plus récente. */
export const indexLog = (log: LogEntry[]): LogIndex => {
  const idx: LogIndex = new Map();
  for (const e of log) {
    if (!e.taskId) continue;
    const list = idx.get(e.taskId);
    if (list) list.push(e);
    else idx.set(e.taskId, [e]);
  }
  for (const list of idx.values()) list.sort((a, b) => (a.date === b.date ? a.at - b.at : a.date < b.date ? -1 : 1));
  return idx;
};

/** Dernière fois où la tâche a été faite jusqu'à `upTo` (ou strictement avant si `exclusive`). */
export const lastEntry = (idx: LogIndex, taskId: string, upTo: ISODate, exclusive = false): LogEntry | null => {
  const list = idx.get(taskId);
  if (!list) return null;
  for (let i = list.length - 1; i >= 0; i--) {
    const d = list[i].date;
    if (exclusive ? d < upTo : d <= upTo) return list[i];
  }
  return null;
};

const entriesOn = (idx: LogIndex, taskId: string, date: ISODate): LogEntry[] =>
  (idx.get(taskId) ?? []).filter((e) => e.date === date);

/** Prochaine échéance d'une tâche, connaissant la dernière date où elle a été faite. */
export const nextDue = (task: Task, last: ISODate | null): ISODate | null => {
  const c = task.cycle;
  if (c.kind === 'ondemand') return null;
  if (c.kind === 'once') return last ? null : c.date;
  if (c.kind === 'interval') return last ? addDays(last, Math.max(1, c.every)) : task.startOn;
  if (!c.days.length) return null;
  let d = last ? addDays(last, 1) : task.startOn;
  for (let i = 0; i < 7; i++) {
    if (c.days.includes(weekday(d))) return d;
    d = addDays(d, 1);
  }
  return null;
};

/* ---------- Jauges ---------- */

/** Niveau d'un ensemble de tâches (pièce, appartement) d'après sa jauge moyenne. */
export const levelOf = (pct: number): Level => (pct >= 70 ? 'ok' : pct >= 40 ? 'todo' : 'urgent');

/** Nombre de jours de retard à partir duquel une tâche devient urgente : la moitié du cycle, deux jours au moins. */
export const urgentAfter = (c: Cycle): number => Math.max(2, Math.ceil((cycleLength(c) ?? 4) / 2));

export interface Gauge {
  pct: number;
  level: Level;
  due: ISODate;
}

/**
 * Jauge d'une tâche. Elle descend de 100 % (juste faite) à 50 % le jour prévu,
 * puis jusqu'à 25 % quand la tâche devient urgente, et finit à 0.
 * Le niveau suit le planning : fait tant que ce n'est pas le jour, à faire ensuite, urgent après trop de retard.
 */
export const gauge = (task: Task, last: ISODate | null, today: ISODate): Gauge | null => {
  const due = nextDue(task, last);
  const len = cycleLength(task.cycle);
  if (!due || !len) return null;
  const late = diffDays(today, due);
  const limit = urgentAfter(task.cycle);
  const raw = late < 0 ? 50 + 50 * Math.min(1, -late / len) : 50 - 25 * (late / limit);
  const pct = Math.max(0, Math.min(100, Math.round(raw)));
  const level: Level = late < 0 ? 'ok' : late < limit ? 'todo' : 'urgent';
  return { pct, level, due };
};

export interface TaskGauge extends Gauge {
  task: Task;
  weight: number;
}

export interface RoomState {
  /** null = tout l'appartement. */
  id: string | null;
  name: string;
  pct: number | null;
  level: Level | null;
  tasks: TaskGauge[];
  /** Tâches à la demande, sans jauge. */
  onDemand: Task[];
}

const weightedPct = (gs: TaskGauge[]): number | null => {
  const total = sum(gs.map((g) => g.weight));
  return total ? Math.round(sum(gs.map((g) => g.pct * g.weight)) / total) : null;
};

export const GLOBAL_NAME = "Tout l'appartement";

export function roomsState(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log)) {
  const make = (id: string | null, name: string): RoomState => ({ id, name, pct: null, level: null, tasks: [], onDemand: [] });
  const global = make(null, GLOBAL_NAME);
  const byId = new Map<string | null, RoomState>([[null, global]]);
  const rooms = state.rooms.map((r) => {
    const rs = make(r.id, r.name);
    byId.set(r.id, rs);
    return rs;
  });
  const all: TaskGauge[] = [];
  for (const task of state.tasks) {
    const room = byId.get(task.roomId) ?? global;
    if (task.cycle.kind === 'ondemand') {
      room.onDemand.push(task);
      continue;
    }
    const last = lastEntry(idx, task.id, today);
    const g = gauge(task, last ? last.date : null, today);
    if (!g) continue;
    const tg = { ...g, task, weight: taskWeight(task) };
    room.tasks.push(tg);
    all.push(tg);
  }
  for (const r of [global, ...rooms]) {
    r.tasks.sort((a, b) => a.pct - b.pct);
    r.pct = weightedPct(r.tasks);
    // Une pièce est propre tant que rien n'y est dû, urgente dès qu'une tâche l'est (ou que sa jauge est très basse)
    if (r.pct === null) r.level = null;
    else if (r.pct < 40 || r.tasks.some((g) => g.level === 'urgent')) r.level = 'urgent';
    else r.level = r.tasks.some((g) => g.level !== 'ok') ? 'todo' : 'ok';
  }
  const overall = weightedPct(all);
  return { global, rooms, overall, overallLevel: overall === null ? null : levelOf(overall) };
}

/* ---------- Absences et échanges ---------- */

export const isAbsent = (state: AppState, p: PersonId, date: ISODate): boolean =>
  state.absences.some((a) => a.person === p && a.from <= date && date <= a.to);

/** Absence en cours ou à venir la plus proche, pour l'affichage. */
export const absenceOn = (state: AppState, p: PersonId, date: ISODate) =>
  state.absences.find((a) => a.person === p && a.from <= date && date <= a.to) ?? null;

/** Échange en cours pour une tâche un jour donné (en attente ou accepté). */
export const swapFor = (state: AppState, taskId: string, date: ISODate) =>
  state.swaps.filter((s) => s.taskId === taskId && s.date === date && s.status !== 'declined').sort((a, b) => b.at - a.at)[0] ?? null;

/* ---------- Capacités ---------- */

/** Capacités en vigueur une semaine donnée : celles figées cette semaine-là, sinon les plus récentes avant. */
export function capsFor(state: AppState, date: ISODate): Caps {
  const m = monday(date);
  let best: string | null = null;
  for (const k in state.weekCaps) {
    if (k <= m && (best === null || k > best)) best = k;
  }
  return best ? state.weekCaps[best] : state.caps;
}

/* ---------- Plan du jour ---------- */

export interface PlanRow {
  task: Task;
  points: number;
  due: ISODate;
  /** Jours de retard (0 = à faire aujourd'hui). */
  late: number;
  urgent: boolean;
  assigned: PersonId;
  done: LogEntry | null;
}

export interface DayPlan {
  rows: PlanRow[];
  /** Tâches qui attendent qu'une autre soit faite d'abord. */
  waiting: { task: Task; after: Task }[];
  /** Tâches reportées : le maximum du jour est atteint pour les deux. */
  postponed: Task[];
  /** Tâches spécifiques sautées parce qu'une tâche globale tombe le même jour. */
  skipped: { task: Task; by: Task }[];
  /** Ce qui a été fait aujourd'hui hors planning : imprévus, tâches faites en avance. */
  extras: LogEntry[];
  planned: Record<PersonId, number>;
  done: Record<PersonId, number>;
}

/**
 * Plan d'une journée. Il est calculé à partir de l'état en début de journée
 * (journal des jours précédents), pour que la répartition ne bouge pas au fil des cases cochées.
 */
export function dayPlan(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log)): DayPlan {
  // 1. Tâches dues en début de journée
  const due = new Map<string, { task: Task; due: ISODate; late: number; urgent: boolean }>();
  for (const task of state.tasks) {
    const last = lastEntry(idx, task.id, today, true);
    const lastDate = last ? last.date : null;
    const d = nextDue(task, lastDate);
    if (!d || d > today) continue;
    const g = gauge(task, lastDate, today);
    due.set(task.id, { task, due: d, late: diffDays(today, d), urgent: !!g && g.level === 'urgent' });
  }

  // 2. Si une tâche globale tombe aujourd'hui, les tâches spécifiques qu'elle englobe sautent
  const skipped: DayPlan['skipped'] = [];
  for (const { task } of [...due.values()]) {
    if (!task.covers.length || !due.has(task.id)) continue;
    for (const sid of task.covers) {
      const s = due.get(sid);
      if (!s || sid === task.id) continue;
      if (entriesOn(idx, sid, today).some((e) => !e.coveredBy)) continue; // déjà faite à part
      due.delete(sid);
      skipped.push({ task: s.task, by: task });
    }
  }

  // 3. Une tâche qui doit attendre une autre n'apparaît qu'une fois celle-ci faite
  const waiting: DayPlan['waiting'] = [];
  for (const { task } of [...due.values()]) {
    const before = task.after ? state.tasks.find((t) => t.id === task.after) : null;
    if (!before || before.id === task.id) continue;
    if (entriesOn(idx, task.id, today).length) continue; // déjà faite aujourd'hui
    const lastT = lastEntry(idx, task.id, today, true);
    const ready = (idx.get(before.id) ?? []).some((e) => e.date <= today && (!lastT || e.date > lastT.date));
    if (!ready) {
      due.delete(task.id);
      waiting.push({ task, after: before });
    }
  }

  // 4. Attribution
  const wd = weekday(today);
  const ws = monday(today);
  const baseCaps = capsFor(state, today);
  const away: Record<PersonId, boolean> = { p1: isAbsent(state, 'p1', today), p2: isAbsent(state, 'p2', today) };
  const caps: Caps = { p1: away.p1 ? baseCaps.p1.map((v, i) => (i === wd ? 0 : v)) : baseCaps.p1, p2: away.p2 ? baseCaps.p2.map((v, i) => (i === wd ? 0 : v)) : baseCaps.p2 };
  const weekCap: Record<PersonId, number> = { p1: sum(caps.p1), p2: sum(caps.p2) };
  const load: Record<PersonId, number> = { p1: 0, p2: 0 };
  for (const e of state.log) {
    if (e.date >= ws && e.date < today) {
      load.p1 += share(e, 'p1');
      load.p2 += share(e, 'p2');
    }
  }
  const planned: Record<PersonId, number> = { p1: 0, p2: 0 };
  const pickAuto = (w: number): PersonId => {
    const ratio = (p: PersonId) => (load[p] + planned[p] + w) / Math.max(1, weekCap[p]);
    const fits = (p: PersonId) => planned[p] + w <= caps[p][wd];
    let best: PersonId = ratio('p1') <= ratio('p2') ? 'p1' : 'p2';
    if (!fits(best) && fits(other(best))) best = other(best);
    if (away[best] && !away[other(best)]) best = other(best);
    return best;
  };
  const rank = (t: Task) => (t.assign.kind === 'fixed' ? 0 : t.assign.kind === 'alternate' ? 1 : 2);
  // L'ordre ne dépend que de l'état en début de journée, pour que la répartition ne bouge pas quand on coche.
  // Les plus en retard passent avant : ce sont elles qui gardent leur place si le maximum du jour est atteint.
  const order = [...due.values()].sort(
    (a, b) =>
      rank(a.task) - rank(b.task) || b.late - a.late || taskWeight(b.task) - taskWeight(a.task) || (a.task.id < b.task.id ? -1 : 1),
  );
  const max = state.rules?.maxPerDay ?? null;
  const count: Record<PersonId, number> = { p1: 0, p2: 0 };
  const postponed: Task[] = [];
  const rows: PlanRow[] = [];
  for (const { task, due: d, late, urgent } of order) {
    const w = taskWeight(task);
    let assigned: PersonId;
    if (task.assign.kind === 'fixed') {
      assigned = task.assign.person;
    } else {
      const prev = task.assign.kind === 'alternate' ? lastEntry(idx, task.id, today, true) : null;
      assigned = prev && prev.by.length === 1 ? other(prev.by[0]) : pickAuto(w);
    }
    // Condition : jamais pour cette personne
    if (task.never && assigned === task.never && !away[other(assigned)]) assigned = other(assigned);
    // Absent ce jour-là : la tâche passe à l'autre
    if (away[assigned] && !away[other(assigned)] && task.never !== other(assigned)) assigned = other(assigned);
    // Échange accepté pour aujourd'hui
    const swap = swapFor(state, task.id, today);
    if (swap && swap.status === 'accepted' && !(away[swap.to] && !away[swap.from])) assigned = swap.to;
    const todays = entriesOn(idx, task.id, today);
    const done = todays.find((e) => !e.coveredBy) ?? todays[0] ?? null;
    // Maximum de tâches par jour : on passe à l'autre s'il a de la place, sinon on reporte
    if (max !== null && !task.time && !done) {
      if (count[assigned] >= max) {
        const alt = other(assigned);
        const canMove = task.assign.kind !== 'fixed' && task.never !== alt && !away[alt] && count[alt] < max;
        if (canMove) assigned = alt;
        else {
          postponed.push(task);
          continue;
        }
      }
    }
    if (!task.time) count[assigned]++;
    planned[assigned] += w;
    rows.push({ task, points: w, due: d, late, urgent, assigned, done });
  }

  // 5. Ordre d'affichage : heures fixes d'abord, puis les plus en retard, puis les plus lourdes
  rows.sort((a, b) => {
    if (a.task.time || b.task.time) {
      if (a.task.time && b.task.time) return a.task.time < b.task.time ? -1 : a.task.time > b.task.time ? 1 : 0;
      return a.task.time ? -1 : 1;
    }
    return b.late - a.late || b.points - a.points;
  });

  const inRows = new Set(rows.map((r) => r.task.id));
  const extras: LogEntry[] = [];
  const done: Record<PersonId, number> = { p1: 0, p2: 0 };
  for (const e of state.log) {
    if (e.date !== today) continue;
    done.p1 += share(e, 'p1');
    done.p2 += share(e, 'p2');
    if (!e.coveredBy && (!e.taskId || !inRows.has(e.taskId))) extras.push(e);
  }
  extras.sort((a, b) => a.at - b.at);
  return { rows, waiting, postponed, skipped, extras, planned, done };
}

/* ---------- Besoin de la semaine ---------- */

/**
 * Points nécessaires jour par jour sur la semaine en cours : ce qui a été fait
 * les jours passés, plus ce qui reste à faire d'ici dimanche (retards compris).
 */
export function weekNeed(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log)) {
  const ws = monday(today);
  const we = addDays(ws, 6);
  const perDay = [0, 0, 0, 0, 0, 0, 0];
  for (const e of state.log) {
    if (e.date >= ws && e.date <= today && !e.oneOff && !e.coveredBy && e.taskId) {
      perDay[diffDays(e.date, ws)] += e.points;
    }
  }
  const byDay = new Map<ISODate, Task[]>();
  for (const task of state.tasks) {
    const last = lastEntry(idx, task.id, today);
    let d = nextDue(task, last ? last.date : null);
    if (d && d < today) d = today;
    for (let guard = 0; d && d <= we && guard < 14; guard++) {
      const list = byDay.get(d);
      if (list) list.push(task);
      else byDay.set(d, [task]);
      d = nextDue(task, d);
    }
  }
  for (const [date, tasks] of byDay) {
    const ids = new Set(tasks.map((t) => t.id));
    for (const t of tasks) {
      if (!ids.has(t.id)) continue;
      for (const sid of t.covers) if (sid !== t.id) ids.delete(sid);
    }
    perDay[diffDays(date, ws)] += sum(tasks.filter((t) => ids.has(t.id)).map(taskWeight));
  }
  return { perDay, total: sum(perDay) };
}

/**
 * Besoin d'une semaine type, pour décider de ce que chacun prend : chaque tâche compte
 * selon sa fréquence, moins les fois où une tâche globale fait sauter une tâche spécifique.
 */
export function typicalWeekNeed(state: AppState): number {
  const perWeek = (t: Task): number => {
    if (t.cycle.kind === 'weekdays') return t.cycle.days.length;
    if (t.cycle.kind === 'interval') return 7 / Math.max(1, t.cycle.every);
    return 0;
  };
  const byId = new Map(state.tasks.map((t) => [t.id, t]));
  let total = 0;
  for (const t of state.tasks) total += taskWeight(t) * perWeek(t);
  for (const g of state.tasks) {
    for (const sid of g.covers) {
      const s = byId.get(sid);
      if (!s || sid === g.id) continue;
      total -= taskWeight(s) * perWeek(g) * Math.min(1, perWeek(s) / 7);
    }
  }
  return Math.max(0, Math.round(total));
}

/** Points d'imprévus déclarés depuis lundi, par personne. */
export function weekOneOffs(state: AppState, today: ISODate): Record<PersonId, number> {
  const ws = monday(today);
  const out: Record<PersonId, number> = { p1: 0, p2: 0 };
  for (const e of state.log) {
    if (e.oneOff && e.date >= ws && e.date <= today) {
      out.p1 += share(e, 'p1');
      out.p2 += share(e, 'p2');
    }
  }
  return out;
}

/* ---------- Bilan et médailles ---------- */

export interface PersonStats {
  done: number;
  planned: number;
  /** Part tenue de ce qui était prévu (1 = 100 %), ou null si rien n'était prévu. */
  kept: number | null;
}

export type Stats = Record<PersonId, PersonStats>;

export function stats(state: AppState, from: ISODate, to: ISODate, today: ISODate): Stats {
  const a = from < state.createdOn ? state.createdOn : from;
  const b = to > today ? today : to;
  const out: Stats = { p1: { done: 0, planned: 0, kept: null }, p2: { done: 0, planned: 0, kept: null } };
  if (a > b) return out;
  for (const e of state.log) {
    if (e.date >= a && e.date <= b) {
      out.p1.done += share(e, 'p1');
      out.p2.done += share(e, 'p2');
    }
  }
  for (let d = a; d <= b; d = addDays(d, 1)) {
    const caps = capsFor(state, d);
    const wd = weekday(d);
    if (!isAbsent(state, 'p1', d)) out.p1.planned += caps.p1[wd];
    if (!isAbsent(state, 'p2', d)) out.p2.planned += caps.p2[wd];
  }
  out.p1.kept = out.p1.planned > 0 ? out.p1.done / out.p1.planned : null;
  out.p2.kept = out.p2.planned > 0 ? out.p2.done / out.p2.planned : null;
  return out;
}

export const keptPct = (s: PersonStats): number | null => (s.kept === null ? null : Math.round(s.kept * 100));

/** Qui a tenu la plus grande part de ce qu'il avait prévu. Égalité : les deux. Rien de fait : personne. */
export function leaders(s: Stats): PersonId[] {
  if (s.p1.done === 0 && s.p2.done === 0) return [];
  const k1 = keptPct(s.p1) ?? -1;
  const k2 = keptPct(s.p2) ?? -1;
  if (k1 === k2) return ['p1', 'p2'];
  return [k1 > k2 ? 'p1' : 'p2'];
}

export type PeriodKind = 'week' | 'month' | 'year';
export const PERIODS: PeriodKind[] = ['week', 'month', 'year'];

export const periodRange = (kind: PeriodKind, date: ISODate): [ISODate, ISODate] => {
  if (kind === 'week') return [monday(date), addDays(monday(date), 6)];
  if (kind === 'month') return [monthStart(date), monthEnd(date)];
  return [yearStart(date), yearEnd(date)];
};

export interface PeriodResult {
  kind: PeriodKind;
  from: ISODate;
  to: ISODate;
  stats: Stats;
  leaders: PersonId[];
}

export function medals(state: AppState, today: ISODate) {
  const result = (kind: PeriodKind, from: ISODate, to: ISODate): PeriodResult => {
    const st = stats(state, from, to, today);
    return { kind, from, to, stats: st, leaders: leaders(st) };
  };
  const current = {} as Record<PeriodKind, PeriodResult>;
  const tally: Record<PersonId, number> = { p1: 0, p2: 0 };
  const past: PeriodResult[] = [];
  for (const kind of PERIODS) {
    const [cf, ct] = periodRange(kind, today);
    current[kind] = result(kind, cf, ct);
    let [from, to] = periodRange(kind, state.createdOn);
    while (to < today) {
      const r = result(kind, from, to);
      for (const p of r.leaders) tally[p]++;
      if (r.leaders.length) past.push(r);
      [from, to] = periodRange(kind, addDays(to, 1));
    }
  }
  past.sort((a, b) => (a.to < b.to ? 1 : a.to > b.to ? -1 : 0));
  return { current, tally, past };
}

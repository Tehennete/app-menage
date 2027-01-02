import type { AppState, Caps, Cycle, ISODate, Level, LogEntry, PersonId, Task } from './types';
import { DAY_NAMES, addDays, diffDays, formatShort, monday, monthEnd, monthStart, weekday, yearEnd, yearStart } from './dates';
import { awayModeOf, floorRank, plain } from './awayMode';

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

/** Personnes qui participent à la répartition (sans celles parties du foyer). */
export const activePeople = (state: AppState) => state.people.filter((p) => !p.left);
export const activeIds = (state: AppState): PersonId[] => activePeople(state).map((p) => p.id);

/** Personnes exclues d'une tâche (condition « jamais pour »). */
export const neverOf = (t: Task): PersonId[] => (Array.isArray(t.never) ? t.never : t.never ? [t.never] : []);

/**
 * Les tâches à faire d'abord (condition « Seulement après ») : une liste, même pour une seule tâche ou des
 * données anciennes. Jamais la tâche elle-même ; avec `tasks`, seulement celles qui existent encore.
 */
export const afterOf = (t: Task, tasks?: Task[]): string[] => {
  const ids = Array.isArray(t.after) ? t.after : t.after ? [t.after] : [];
  return [...new Set(ids)].filter((id) => id !== t.id && (!tasks || tasks.some((x) => x.id === id)));
};
/** Faut-il toutes les tâches d'avant (et pas seulement l'une d'elles) ? N'a de sens qu'à partir de deux. */
export const needsAllBefore = (t: Task, tasks?: Task[]): boolean => !!t.afterAll && afterOf(t, tasks).length > 1;

/** « Balai » ou « Aspirateur » ; « Balai » et « Aspirateur » : des noms de tâches reliés par ou, ou par et. */
export const taskNames = (tasks: Task[], all: boolean): string => {
  const q = tasks.map((t) => `« ${t.name} »`);
  return q.length <= 1 ? q.join('') : `${q.slice(0, -1).join(', ')} ${all ? 'et' : 'ou'} ${q[q.length - 1]}`;
};

/** Capacité d'une personne un jour de la semaine (0 si non renseignée). */
export const capOf = (caps: Caps, p: PersonId, wd: number): number => caps[p]?.[wd] ?? 0;

const zeros = (ids: PersonId[]): Record<PersonId, number> => Object.fromEntries(ids.map((id) => [id, 0]));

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
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** Un intervalle en jours, dit simplement : « 3 j », « 2 semaines », « 6 mois », « an ». */
export const everyWords = (every: number): { n: number; unit: 'jour' | 'semaine' | 'mois' | 'an' } => {
  if (every >= 28) {
    const m = Math.round(every / 30.4);
    if (Math.abs(m * 30.4 - every) <= 3) return m === 12 ? { n: 1, unit: 'an' } : { n: m, unit: 'mois' };
  }
  if (every >= 14 && every % 7 === 0) return { n: every / 7, unit: 'semaine' };
  return { n: every, unit: 'jour' };
};

const everyShort = (every: number): string => {
  if (every <= 1) return 'chaque jour';
  const { n, unit } = everyWords(every);
  if (unit === 'jour') return `tous les ${n} j`;
  if (unit === 'semaine') return `toutes les ${n} semaines`;
  if (unit === 'an') return 'chaque année';
  return n === 1 ? 'chaque mois' : `tous les ${n} mois`;
};

/** Mois d'une saison, regroupés : « nov. à mars », « avr., nov. ». */
export const monthsLabel = (months: number[]): string => {
  const set = [...new Set(months)].sort((a, b) => a - b);
  if (!set.length || set.length === 12) return 'toute l\'année';
  // Plages de mois consécutifs, y compris à cheval sur la nouvelle année
  const start = set.find((m) => !set.includes((m + 11) % 12)) ?? set[0];
  const ordered = Array.from({ length: 12 }, (_, i) => (start + i) % 12).filter((m) => set.includes(m));
  const ranges: number[][] = [];
  for (const m of ordered) {
    const last = ranges[ranges.length - 1];
    if (last && (last[last.length - 1] + 1) % 12 === m) last.push(m);
    else ranges.push([m]);
  }
  return ranges.map((r) => (r.length >= 3 ? `${MONTHS_SHORT[r[0]]} à ${MONTHS_SHORT[r[r.length - 1]]}` : r.map((m) => MONTHS_SHORT[m]).join(', '))).join(', ');
};

const seasonSuffix = (t: Task): string => (t.months?.length && t.months.length < 12 ? ` (${monthsLabel(t.months)})` : '');

/** Un délai en minutes, dit simplement : « 30 min », « 1 h 30 », « 2 jours ». */
export const delayText = (minutes: number): string => {
  const m = Math.max(0, Math.round(minutes));
  if (m % 1440 === 0 && m > 0) return m === 1440 ? '1 jour' : `${m / 1440} jours`;
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`;
};

/** « 1 h 30 après « Lancer la machine » », « le lendemain de … », « juste après … ». */
const afterWords = (c: Extract<Cycle, { kind: 'after' }>, tasks?: Task[]): string => {
  const name = tasks?.find((t) => t.id === c.task)?.name;
  const of = name ? `« ${name} »` : 'une autre tâche';
  if (c.delay <= 0) return `juste après ${of}`;
  if (c.delay === 1440) return `le lendemain de ${of}`;
  return `${delayText(c.delay)} après ${of}`;
};

/** « 1 h 30 après », « le lendemain », « juste après » : quand une tâche suit celle qu'on a sous les yeux. */
export const followWhen = (c: Cycle): string =>
  c.kind !== 'after' ? '' : c.delay <= 0 ? 'juste après' : c.delay === 1440 ? 'le lendemain' : `${delayText(c.delay)} après`;

export const taskCycleShort = (t: Task, tasks?: Task[]): string => cycleShort(t.cycle, tasks) + seasonSuffix(t);

export const cycleShort = (c: Cycle, tasks?: Task[]): string => {
  if (c.kind === 'interval') return everyShort(c.every);
  if (c.kind === 'weekdays') return c.days.length === 7 ? 'chaque jour' : [...c.days].sort((a, b) => a - b).map((d) => SHORT_DAYS[d]).join(', ');
  if (c.kind === 'once') return 'une fois';
  if (c.kind === 'after') return afterWords(c, tasks);
  return 'à la demande';
};

/** Depuis quand la tâche a été faite : « aujourd'hui », « hier », « il y a 4 j », ou « jamais faite ». */
export const sinceLabel = (last: ISODate | null, today: ISODate): string => {
  if (!last) return 'jamais faite';
  const n = diffDays(today, last);
  return n <= 0 ? "faite aujourd'hui" : n === 1 ? 'faite hier' : `faite il y a ${n} j`;
};

export const cycleLabel = (c: Cycle, tasks?: Task[]): string => {
  if (c.kind === 'after') {
    const w = afterWords(c, tasks);
    return w.charAt(0).toUpperCase() + w.slice(1) + ', à chaque fois';
  }
  if (c.kind === 'weekdays') {
    if (c.days.length === 0) return 'Aucun jour choisi';
    if (c.days.length === 7) return 'Tous les jours';
    return 'Le ' + [...c.days].sort((a, b) => a - b).map((d) => DAY_NAMES[d].toLowerCase()).join(', ');
  }
  if (c.kind === 'interval') {
    if (c.every <= 1) return 'Le lendemain de la dernière fois';
    const { n, unit } = everyWords(c.every);
    const words = unit === 'jour' ? `${n} jours` : unit === 'semaine' ? `${n} semaines` : unit === 'an' ? 'ans' : `${n} mois`;
    return `Tous les ${unit === 'an' ? 'ans' : words} après la dernière fois`;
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

/** La dernière fois où elle a vraiment été faite (« pas besoin cette fois » n'en est pas une). */
export const lastDone = (idx: LogIndex, taskId: string, upTo: ISODate, exclusive = false): LogEntry | null =>
  [...(idx.get(taskId) ?? [])].reverse().find((e) => !e.skip && (exclusive ? e.date < upTo : e.date <= upTo)) ?? null;

export const entriesOn = (idx: LogIndex, taskId: string, date: ISODate): LogEntry[] =>
  (idx.get(taskId) ?? []).filter((e) => e.date === date);

/** Prochaine échéance d'une tâche, connaissant la dernière date où elle a été faite. */
const monthOf = (d: ISODate): number => Number(d.slice(5, 7)) - 1;

/** Hors saison, la prochaine fois est repoussée au début du prochain mois actif. */
const intoSeason = (task: Task, d: ISODate): ISODate => {
  const months = task.months;
  if (!months?.length || months.length === 12 || months.includes(monthOf(d))) return d;
  let x = d;
  for (let i = 0; i < 12; i++) {
    const [y, m] = [Number(x.slice(0, 4)), Number(x.slice(5, 7))];
    x = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
    if (months.includes(monthOf(x))) return x;
  }
  return d;
};

/** La tâche est-elle hors saison aujourd'hui ? */
export const isPaused = (task: Task, today: ISODate): boolean =>
  !!task.months?.length && task.months.length < 12 && !task.months.includes(monthOf(today));

export const nextDue = (task: Task, last: ISODate | null): ISODate | null => {
  const c = task.cycle;
  // À la demande, ou à la suite d'une autre tâche (voir chainDue) : pas d'échéance propre
  if (c.kind === 'ondemand' || c.kind === 'after') return null;
  if (c.kind === 'once') return last ? null : c.date;
  if (c.kind === 'interval') return intoSeason(task, last ? addDays(last, Math.max(1, c.every)) : task.startOn);
  if (!c.days.length) return null;
  let d = intoSeason(task, last ? addDays(last, 1) : task.startOn);
  for (let i = 0; i < 7; i++) {
    if (c.days.includes(weekday(d))) return d;
    d = addDays(d, 1);
  }
  return null;
};

/* ---------- Tâches à la suite d'une autre ---------- */

const laterThan = (a: LogEntry, b: LogEntry) => a.date > b.date || (a.date === b.date && a.at > b.at);

export interface ChainDue {
  due: ISODate;
  /** L'heure « HH:MM » à partir de laquelle la faire, si le délai se compte en minutes ou en heures. */
  time: string | null;
  /** La fois où la tâche d'avant a été faite. */
  trigger: LogEntry;
}

/**
 * Une tâche « à la suite » est à faire quand la tâche d'avant a été faite depuis sa propre dernière fois :
 * `delay` minutes après (à l'heure près si on la connaît), ou des jours entiers après.
 */
export function chainDue(task: Task, idx: LogIndex, upTo: ISODate): ChainDue | null {
  const c = task.cycle;
  if (c.kind !== 'after') return null;
  const mine = (idx.get(task.id) ?? []).filter((e) => e.date <= upTo);
  const last = mine.length ? mine[mine.length - 1] : null;
  const trigger = (idx.get(c.task) ?? []).find((e) => !e.skip && e.date <= upTo && e.date >= task.startOn && (!last || laterThan(e, last)));
  if (!trigger) return null;
  const delay = Math.max(0, Math.round(c.delay));
  if (delay % 1440 === 0 && delay > 0) return { due: addDays(trigger.date, delay / 1440), time: null, trigger };
  if (!trigger.clock) return { due: addDays(trigger.date, Math.floor(delay / 1440)), time: null, trigger };
  const [h, m] = trigger.clock.split(':').map(Number);
  const total = h * 60 + (m || 0) + delay;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { due: addDays(trigger.date, Math.floor(total / 1440)), time: `${pad(Math.floor((total % 1440) / 60))}:${pad(total % 60)}`, trigger };
}

/** La tâche est-elle (directement ou non) à la suite de `of` ? Sert à éviter les boucles. */
export function followsTask(tasks: Task[], task: Task, of: string): boolean {
  let cur: Task | undefined = task;
  for (let guard = 0; cur && cur.cycle.kind === 'after' && guard < 20; guard++) {
    if (cur.cycle.task === of) return true;
    const next: string = cur.cycle.task;
    cur = tasks.find((t) => t.id === next);
  }
  return false;
}

/* ---------- Jauges ---------- */

/** Niveau d'un ensemble de tâches (pièce, appartement) d'après sa jauge moyenne. */
export const levelOf = (pct: number): Level => (pct >= 70 ? 'ok' : pct >= 40 ? 'todo' : 'urgent');

/** Nombre de jours de retard à partir duquel une tâche devient urgente : la moitié du cycle, deux jours au moins. */
export const urgentAfter = (c: Cycle): number => Math.max(2, Math.ceil((cycleLength(c) ?? 4) / 2));

/** Un petit retard à l'échelle de son rythme (le quart du cycle) ne presse pas : rien pour la litière, une semaine pour les vitres. */
export const lateAfter = (c: Cycle): number => Math.max(1, Math.ceil((cycleLength(c) ?? 4) / 4));
export const isGrace = (c: Cycle, late: number): boolean => late > 0 && late < lateAfter(c);

/** Ce que pèse un retard : en parts de cycle, pas en jours. */
export const pressure = (c: Cycle, late: number): number => (late > 0 ? late / (cycleLength(c) ?? 4) : 0);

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
export const gauge = (task: Task, last: ISODate | null, today: ISODate, state?: AppState): Gauge | null => {
  const next = state ? dueWith(state, task, last, today) : nextDue(task, last);
  // Hors saison, une tâche en retard attend le début de sa prochaine saison
  const due = next && next <= today && isPaused(task, today) ? intoSeason(task, today) : next;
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

/* ---------- La pièce prioritaire ---------- */

/** La pièce prioritaire : l'id d'une pièce, null pour tout l'appartement (par défaut), undefined s'il n'y en a pas. */
export const priorityRoomOf = (state: AppState): string | null | undefined => {
  const p = state.rules?.priorityRoom;
  if (p === null) return undefined;
  return p !== undefined && state.rooms.some((r) => r.id === p) ? p : null;
};

export const isPriorityRoom = (state: AppState, roomId: string | null): boolean => priorityRoomOf(state) === roomId;

type CoverDraft = Pick<Task, 'name' | 'roomId'> & { id?: string; cycle: { kind: Cycle['kind'] } };

/** Une pièce dehors : passer l'aspirateur partout ne balaie pas la terrasse. */
const OUTSIDE = / (terrasses?|balcons?|jardin|cour|garage|cave|loggia|patio|exterieur|dehors) /;
const isOutside = (state: AppState, roomId: string | null): boolean => {
  const r = roomId ? state.rooms.find((x) => x.id === roomId) : null;
  return !!r && OUTSIDE.test(plain(`${r.name} ${r.kind ?? ''}`));
};

/**
 * Ce qu'une tâche remplace d'office, pour les sols : l'aspirateur remplace le balai de la même pièce, et celui de la
 * pièce prioritaire remplace balais et aspirateurs des autres pièces ; le balai, seulement les autres balais.
 */
export function autoCovers(state: AppState, t: CoverDraft): string[] {
  const rank = floorRank(t.name);
  if (!rank || t.cycle.kind === 'once' || t.cycle.kind === 'ondemand') return [];
  const far = isPriorityRoom(state, t.roomId) && !isOutside(state, t.roomId);
  return state.tasks
    .filter((x) => {
      const r = x.id === t.id || x.cycle.kind === 'once' || x.cycle.kind === 'ondemand' ? 0 : floorRank(x.name);
      if (!r) return false;
      return x.roomId === t.roomId ? r < rank : far && r <= rank && !isOutside(state, x.roomId);
    })
    .map((x) => x.id);
}

const coverLists = new WeakMap<AppState, Map<string, string[]>>();
/**
 * Ce qu'une tâche remplace vraiment : ses choix (dans les autres pièces, seulement depuis la pièce prioritaire), et
 * ce qu'elle remplace d'office, sauf ce qu'on a décoché.
 */
export function coversOf(state: AppState, task: Task): string[] {
  let m = coverLists.get(state);
  if (!m) coverLists.set(state, (m = new Map()));
  let out = m.get(task.id);
  if (out) return out;
  const wide = isPriorityRoom(state, task.roomId);
  const mine = wide ? task.covers : task.covers.filter((c) => state.tasks.find((x) => x.id === c)?.roomId === task.roomId);
  const auto = autoCovers(state, task).filter((c) => !task.uncovers?.includes(c) && !mine.includes(c));
  out = auto.length ? [...mine, ...auto] : mine;
  m.set(task.id, out);
  return out;
}

/** Le nom sans accents, majuscules ni précision entre parenthèses : « Balais (grand) » et « balais » se valent. */
const plainName = (n: string) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Les tâches des autres pièces qui sont la même que celle-ci : même groupe et même nom. Pas tout le groupe :
 * vider les poubelles ne remplace pas le recyclage.
 */
export const twinsOf = (state: AppState, t: { id?: string; name: string; group: string; roomId: string | null }): string[] => {
  const n = plainName(t.name);
  if (!n) return [];
  return state.tasks
    .filter((x) => x.id !== t.id && x.roomId !== t.roomId && x.group === t.group && x.cycle.kind !== 'ondemand' && x.cycle.kind !== 'once' && plainName(x.name) === n)
    .map((x) => x.id);
};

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
    if (task.cycle.kind === 'after') {
      // À la suite d'une autre : à faire (ou en retard) une fois déclenchée, sinon elle attend, sans jauge
      const c = chainDue(task, idx, today);
      if (!c || c.due > today || isPaused(task, today)) {
        room.onDemand.push(task);
        continue;
      }
      const late = diffDays(today, catchUp(state, c.due, today));
      const tg: TaskGauge = { pct: Math.max(0, Math.round(50 - 25 * (late / 2))), level: late < 2 ? 'todo' : 'urgent', due: c.due, task, weight: taskWeight(task) };
      room.tasks.push(tg);
      all.push(tg);
      continue;
    }
    const last = lastEntry(idx, task.id, today);
    const g = gauge(task, last ? last.date : null, today, state);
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

/** L'absence de tout le foyer : à la place d'une personne. */
export const HOUSEHOLD = 'foyer';

const homeAwayDays = new WeakMap<AppState, Map<ISODate, boolean>>();
/**
 * Le logement est-il vide ce jour-là ? Oui si le foyer est en vacances, ou si chacun est absent de son côté.
 * Le ménage est alors en pause : rien à faire, et ces jours ne comptent pas comme du retard.
 */
export function homeAway(state: AppState, date: ISODate): boolean {
  if (!state.absences?.length) return false;
  let m = homeAwayDays.get(state);
  if (!m) homeAwayDays.set(state, (m = new Map()));
  let v = m.get(date);
  if (v === undefined) {
    const ids = activeIds(state);
    m.set(date, (v = ids.length > 0 && ids.every((p) => isAbsent(state, p, date))));
  }
  return v;
}

/** Le dernier jour des vacances en cours (null si quelqu'un est là). */
export function awayUntil(state: AppState, today: ISODate): ISODate | null {
  if (!homeAway(state, today)) return null;
  let d = today;
  while (homeAway(state, addDays(d, 1))) d = addDays(d, 1);
  return d;
}

/** Des vacances de tout le foyer, d'un bout à l'autre, avec ce qu'on en a dit au départ. */
export interface Holiday {
  from: ISODate;
  to: ISODate;
  stay: string[];
  visit: 'passe' | 'dort' | null;
  note: string;
}

const holidayLists = new WeakMap<AppState, Holiday[]>();
/** Toutes les périodes où le logement est vide, dans l'ordre. */
export function holidaysOf(state: AppState): Holiday[] {
  if (!state.absences?.length) return [];
  let out = holidayLists.get(state);
  if (out) return out;
  out = [];
  let covered = '';
  // Une période vide commence toujours le premier jour d'une absence
  for (const start of [...new Set(state.absences.map((a) => a.from))].sort()) {
    if (start <= covered || !homeAway(state, start)) continue;
    const to = awayUntil(state, start)!;
    const all = state.absences.filter((a) => a.person === HOUSEHOLD && a.from <= to && a.to >= start);
    out.push({
      from: start, to,
      stay: [...new Set(all.flatMap((a) => a.stay ?? []))],
      visit: all.find((a) => a.visit)?.visit ?? null,
      note: all.find((a) => a.note)?.note ?? '',
    });
    covered = to;
  }
  holidayLists.set(state, out);
  return out;
}

/** Ce que devient une tâche pendant ces vacances-là, selon les animaux qui restent et qui passe. */
export function holidayMode(task: Task, h: Holiday): 'pause' | 'grow' | 'do' {
  let m = awayModeOf(task);
  if (m === 'pets-do' || m === 'pets-grow') {
    const here = h.stay.includes('*') || (task.animals?.length ? task.animals.some((a) => h.stay.includes(a)) : h.stay.length > 0);
    m = here ? (m === 'pets-do' ? 'do' : 'grow') : 'pause';
  }
  if (m === 'do' && !h.visit) return 'grow';
  if (m === 'pause' && h.visit === 'dort') return 'grow';
  return m;
}

/** Jusque-là, une tâche en pause repart à zéro au retour (l'évier est vide) ; au-delà, son compteur se fige. */
const SHORT_CYCLE = 4;

/**
 * L'échéance d'une tâche, vacances comprises. En pause : les courtes repartent à zéro au retour, les longues reprennent
 * leur compteur où il en était. Elle s'accumule : due au retour. Faite par qui passe : elle a suivi son rythme.
 * Rien de tout cela n'est du retard ; seul reste celui d'avant le départ, pour les tâches longues.
 */
export function dueWith(state: AppState, task: Task, last: ISODate | null, today: ISODate): ISODate | null {
  const d = dueAfterHolidays(state, task, last, today);
  // « Repartir à neuf » l'a replanifiée, et elle n'a pas été faite depuis
  const later = task.later;
  return d && later && later.from <= today && d < later.date && (!last || last < later.from) ? later.date : d;
}

function dueAfterHolidays(state: AppState, task: Task, last: ISODate | null, today: ISODate): ISODate | null {
  let d = nextDue(task, last);
  if (!d || !state.absences?.length) return d;
  for (const h of holidaysOf(state)) {
    if (h.from > today) break;
    if (last ? h.to <= last : h.to < task.startOn) continue;
    const mode = task.cycle.kind === 'once' ? 'grow' : holidayMode(task, h);
    const short = task.cycle.kind !== 'once' && (cycleLength(task.cycle) ?? 99) <= SHORT_CYCLE;
    const len = diffDays(h.to, last && last >= h.from ? addDays(last, 1) : h.from) + 1;
    if (mode === 'do') {
      // La dernière fois où elle tombait pendant les vacances compte comme faite
      let v: ISODate | null = d < h.from ? h.from : d;
      let seen: ISODate | null = null;
      while (v && v <= h.to && v !== seen) {
        seen = v;
        v = nextDue(task, v);
      }
      if (seen) d = nextDue(task, seen) ?? d;
    } else if (mode === 'pause' && short) d = nextDue(task, h.to) ?? d;
    else if (mode === 'pause' && (task.cycle.kind === 'interval' || d < h.from)) d = addDays(d, len);
    else if (d <= h.to) d = d < h.from && !short ? addDays(d, len) : addDays(h.to, 1);
  }
  return d;
}

/** Une échéance passée, sans compter les jours où le logement était vide : prévue pendant les vacances, elle est due au retour. */
export function catchUp(state: AppState, due: ISODate, today: ISODate): ISODate {
  if (due >= today || !state.absences?.length) return due;
  let late = 0;
  for (let d = due; d < today; d = addDays(d, 1)) if (!homeAway(state, d)) late++;
  return addDays(today, -late);
}

export const isAbsent = (state: AppState, p: PersonId, date: ISODate): boolean =>
  state.absences.some((a) => (a.person === p || a.person === HOUSEHOLD) && a.from <= date && date <= a.to);

/** Absence en cours ou à venir la plus proche, pour l'affichage. */
export const absenceOn = (state: AppState, p: PersonId, date: ISODate) =>
  state.absences.find((a) => (a.person === p || a.person === HOUSEHOLD) && a.from <= date && date <= a.to) ?? null;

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
  /** Les points de la tâche : son estimation, ou les points réels une fois faite avec un chrono. */
  points: number;
  /** Ce qu'elle pesait dans le plan de la journée (son estimation en début de journée). */
  planned: number;
  due: ISODate;
  /** Jours de retard (0 = à faire aujourd'hui). */
  late: number;
  urgent: boolean;
  assigned: PersonId;
  done: LogEntry | null;
  /** L'heure prévue aujourd'hui : l'heure fixe de la tâche, ou celle calculée pour une tâche « à la suite ». */
  at: string | null;
  /** Pour une suite déclenchée : qui a fait la tâche d'avant (c'est aussi à eux qu'on peut la rappeler). */
  chainBy?: PersonId[];
  /** Ajoutée en cours de journée : une tâche chronométrée faite plus vite que prévu a libéré de la place. */
  bonus?: boolean;
  /** Ajoutée en avance : elle n'était prévue que dans les jours suivants (`due`). */
  early?: boolean;
  /** Ajoutée à la main : elle attendait un jour moins chargé, quelqu'un l'a prise pour aujourd'hui. */
  pulled?: boolean;
  /** En retard et prise par quelqu'un d'autre pendant l'absence de cette personne : elle lui reviendra. */
  heldBy?: PersonId;
  /** Faite en plus de la journée prévue (une tâche en retard faite alors que la journée était pleine). */
  extra?: boolean;
}

/** Une tâche « à la suite » qui n'est pas encore à faire, mais qu'une tâche de la journée va déclencher. */
export interface NextStep {
  task: Task;
  /** La tâche qui la déclenche : une tâche de la liste, ou une autre suite à venir. */
  after: Task;
  /** 1 : elle suit une tâche de la liste ; 2 : elle suit cette suite-là ; etc. */
  depth: number;
  /** Déjà déclenchée, mais pour un autre jour (« le lendemain ») : ce jour-là. Sinon elle attend la tâche d'avant. */
  due: ISODate | null;
}

export interface DayPlan {
  rows: PlanRow[];
  /**
   * Les suites à venir : tout ce que les tâches du jour vont déclencher, d'un bout à l'autre de la chaîne
   * (étendre le linge, puis le ranger). Elles se voient dans la liste sans compter dans la journée.
   */
  next: NextStep[];
  /**
   * Tâches qui attendent qu'une autre soit faite d'abord. `after` : ce qui manque encore (l'une de ces tâches
   * suffit, ou il les faut toutes si `all`).
   */
  waiting: { task: Task; after: Task[]; all: boolean }[];
  /** Tâches reportées : le maximum du jour est atteint pour les deux. */
  postponed: Task[];
  /** Tâches en retard qui attendent un jour moins chargé. */
  spread: Task[];
  /** Tâches spécifiques sautées parce qu'une tâche globale tombe le même jour. */
  skipped: { task: Task; by: Task }[];
  /** « Pas besoin cette fois », dit aujourd'hui. */
  passed: LogEntry[];
  /** Ce qui a été fait aujourd'hui hors planning : imprévus, tâches faites en avance. */
  extras: LogEntry[];
  planned: Record<PersonId, number>;
  done: Record<PersonId, number>;
  /** Points gagnés aujourd'hui en allant plus vite que prévu (tâches chronométrées). */
  gained: Record<PersonId, number>;
}

/**
 * Plan d'une journée. Il est calculé à partir de l'état en début de journée
 * (journal des jours précédents), pour que la répartition ne bouge pas au fil des cases cochées.
 */
/** Les journées passées déjà recalculées, pour retrouver à qui revenait une tâche en retard. */
const pastPlans = new WeakMap<AppState, Map<ISODate, DayPlan>>();
/** Jusqu'où on remonte pour retrouver à qui revenait une tâche en retard. */
const KEEP_LOOKBACK = 14;
/** Combien de jours on garde « qui avait quoi ». */
export const OWNERS_DAYS = 45;

export function dayPlan(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log), nested = false): DayPlan {
  // 1. Tâches dues en début de journée
  const due = new Map<string, { task: Task; due: ISODate; /** Le jour prévu, vacances comprises. */ raw: ISODate; late: number; urgent: boolean; at?: string | null; chain?: ChainDue | null }>();
  // Tout le foyer est en vacances : rien à faire (sauf une tâche prise exprès) ; ce qui est fait quand même compte en plus
  const empty = homeAway(state, today);
  for (const task of state.tasks) {
    // Ajoutée à la main : elle y est, même pas encore due, hors saison ou sans planning
    const pulled = task.pulled?.date === today;
    if (empty && !pulled) continue;
    if (task.cycle.kind === 'after') {
      // À la suite d'une autre tâche : due dès que celle-ci est faite (même aujourd'hui), après son délai
      if (isPaused(task, today) && !pulled) continue;
      const c = chainDue(task, idx, today);
      if (c && c.due <= today) {
        const at = catchUp(state, c.due, today);
        const late = diffDays(today, at);
        due.set(task.id, { task, due: at, raw: c.due, late, urgent: late >= 2, at: c.due === today ? c.time : null, chain: c });
      } else if (pulled || entriesOn(idx, task.id, today).length) {
        // Ajoutée à la main, ou déjà faite aujourd'hui : elle reste affichée, cochée
        due.set(task.id, { task, due: today, raw: today, late: 0, urgent: false, at: null, chain: null });
      }
      continue;
    }
    const last = lastEntry(idx, task.id, today, true);
    const lastDate = last ? last.date : null;
    const raw = nextDue(task, lastDate);
    const real = dueWith(state, task, lastDate, today);
    if (!raw || !real || real > today || isPaused(task, today)) {
      if (pulled) due.set(task.id, { task, due: today, raw: today, late: 0, urgent: false });
      continue;
    }
    const d = real;
    const g = gauge(task, lastDate, today, state);
    due.set(task.id, { task, due: d, raw, late: diffDays(today, d), urgent: !!g && g.level === 'urgent' });
  }

  // 2. Si une tâche de la pièce prioritaire tombe aujourd'hui, celles qu'elle remplace ailleurs sautent
  const skipped: DayPlan['skipped'] = [];
  // (d'abord celles que rien ne remplace : l'aspirateur prend les balais avant que le grand balai ne le fasse)
  const covering = [...due.values()].map((x) => x.task).filter((t) => coversOf(state, t).length);
  const covered = new Set(covering.flatMap((t) => coversOf(state, t).filter((c) => c !== t.id)));
  /** Elles en remplacent d'autres aujourd'hui : les repousser laisserait tout en plan. */
  const instead = new Set<string>();
  for (const task of [...covering.filter((t) => !covered.has(t.id)), ...covering.filter((t) => covered.has(t.id))]) {
    if (!due.has(task.id)) continue;
    for (const sid of coversOf(state, task)) {
      const s = due.get(sid);
      if (!s || sid === task.id || s.task.pulled?.date === today) continue; // ajoutée exprès
      if (entriesOn(idx, sid, today).some((e) => !e.coveredBy)) continue; // déjà faite à part
      due.delete(sid);
      instead.add(task.id);
      skipped.push({ task: s.task, by: task });
    }
  }

  // 3. Une tâche qui doit en attendre d'autres n'apparaît qu'une fois celles-ci faites depuis sa dernière fois :
  // l'une d'elles suffit (le sol après le balai OU l'aspirateur), ou il les faut toutes
  const waiting: DayPlan['waiting'] = [];
  for (const { task } of [...due.values()]) {
    const befores = afterOf(task).map((id) => state.tasks.find((t) => t.id === id)).filter((t): t is Task => !!t);
    if (!befores.length) continue;
    if (entriesOn(idx, task.id, today).length || task.pulled?.date === today) continue; // déjà faite aujourd'hui, ou ajoutée exprès
    const lastT = lastEntry(idx, task.id, today, true);
    const doneSince = (b: Task) => (idx.get(b.id) ?? []).some((e) => !e.skip && e.date <= today && (!lastT || e.date > lastT.date));
    const all = !!task.afterAll && befores.length > 1;
    const missing = befores.filter((b) => !doneSince(b));
    const ready = all ? missing.length === 0 : missing.length < befores.length;
    if (!ready) {
      due.delete(task.id);
      waiting.push({ task, after: missing, all });
    }
  }

  // 4. Attribution
  const wd = weekday(today);
  const ws = monday(today);
  const baseCaps = capsFor(state, today);
  const ids = activeIds(state);
  const away: Record<PersonId, boolean> = Object.fromEntries(ids.map((p) => [p, isAbsent(state, p, today)]));
  const present = ids.filter((p) => !away[p]);
  const capToday = (p: PersonId) => (away[p] ? 0 : capOf(baseCaps, p, wd));
  const weekCap: Record<PersonId, number> = Object.fromEntries(
    ids.map((p) => [p, sum((baseCaps[p] ?? []).map((v, i) => (i === wd && away[p] ? 0 : v)))]),
  );
  const load = zeros(ids);
  for (const e of state.log) {
    if (e.date >= ws && e.date < today) for (const p of e.by) if (p in load) load[p] += share(e, p);
  }
  const planned = zeros(ids);
  const count = zeros(ids);
  // Qui peut prendre une tâche : les présents, sauf les exclus ; à défaut, tout le monde
  const candidates = (task: Task): PersonId[] => {
    const nev = neverOf(task);
    const pool = present.length ? present : ids;
    const ok = pool.filter((p) => !nev.includes(p));
    return ok.length ? ok : pool;
  };
  // Le moins chargé par rapport à ce qu'il a pris dans la semaine, en préférant qui a encore de la place aujourd'hui
  const pickAuto = (w: number, pool: PersonId[]): PersonId => {
    const ratio = (p: PersonId) => (load[p] + planned[p] + w) / Math.max(1, weekCap[p]);
    const sorted = [...pool].sort((a, b) => ratio(a) - ratio(b) || ids.indexOf(a) - ids.indexOf(b));
    return sorted.find((p) => planned[p] + w <= capToday(p)) ?? sorted[0];
  };
  // Le poids d'une tâche en début de journée : un chrono change son estimation au moment de cocher,
  // mais ni l'ordre ni la répartition ne doivent bouger pour autant
  const w0 = (t: Task): number => entriesOn(idx, t.id, today).find((e) => !e.coveredBy)?.est ?? taskWeight(t);
  const rank = (t: Task) => (t.assign.kind === 'fixed' || t.assign.kind === 'same' ? 0 : t.assign.kind === 'alternate' ? 1 : 2);
  // À une heure précise : heure fixe, ou à la suite d'une autre tâche (hors maximum de tâches par jour)
  const timed = (t: Task) => !!t.time || t.cycle.kind === 'after';
  // Ne s'étalent jamais : les tâches à une heure précise et celles de tous les jours
  const steady = (t: Task) => timed(t) || (cycleLength(t.cycle) ?? 99) <= 1;
  const spread = state.rules?.spread !== false;
  // L'ordre ne dépend que de l'état en début de journée, pour que la répartition ne bouge pas quand on coche.
  // Passent d'abord, et gardent leur place si la journée déborde : les tâches qui reviennent souvent,
  // puis les plus en retard à l'échelle de leur rythme, puis celles qui reviennent souvent.
  const order = [...due.values()].sort(
    (a, b) =>
      // Une suite déclenchée en cours de journée passe en dernier : elle ne déplace pas les autres tâches
      Number(a.task.cycle.kind === 'after') - Number(b.task.cycle.kind === 'after') ||
      Number(steady(b.task)) - Number(steady(a.task)) ||
      pressure(b.task.cycle, b.late) - pressure(a.task.cycle, a.late) ||
      (spread ? (cycleLength(a.task.cycle) ?? 99) - (cycleLength(b.task.cycle) ?? 99) : 0) ||
      rank(a.task) - rank(b.task) || b.late - a.late || w0(b.task) - w0(a.task) || (a.task.id < b.task.id ? -1 : 1),
  );
  const max = state.rules?.maxPerDay ?? null;
  /**
   * Tant qu'il reste de la place dans la journée de quelqu'un, une tâche en retard peut encore lui aller,
   * même si elle dépasse un peu : sinon une grosse tâche ne passerait jamais. Une fois plein, on étale.
   */
  const roomFor = (p: PersonId, _w: number) => planned[p] < capToday(p);
  // Une suite déjà cochée aujourd'hui n'a plus de déclenchement en attente : on retrouve qui avait fait la tâche d'avant
  const sameAsBefore = (task: Task, pool: PersonId[]): PersonId | undefined => {
    if (task.cycle.kind !== 'after') return undefined;
    const mine = entriesOn(idx, task.id, today).find((e) => !e.coveredBy);
    if (!mine) return undefined;
    const trigger = [...(idx.get(task.cycle.task) ?? [])].reverse().find((e) => e.date <= today && !laterThan(e, mine));
    return (trigger?.by ?? mine.by).find((p) => pool.includes(p)) ?? mine.by.find((p) => pool.includes(p));
  };
  // Une tâche pas faite reste à la même personne (sauf réglage contraire) : celle qui l'avait la dernière fois
  // qu'elle était dans une journée, noté ce jour-là (`rememberDay`). À défaut, si l'app n'a pas été ouverte, on
  // retrouve le premier jour où elle était dans la journée de quelqu'un en recalculant le plan de ce jour-là
  const keepLate = state.rules?.keepLate !== false;
  const planOn = (day: ISODate): DayPlan => {
    let m = pastPlans.get(state);
    if (!m) pastPlans.set(state, (m = new Map()));
    let p = m.get(day);
    if (!p) m.set(day, (p = dayPlan(state, day, idx, true)));
    return p;
  };
  const ownerOf = (task: Task, d: ISODate): PersonId | undefined => {
    const noted = (state.owners ?? []).filter((o) => o.date >= d && o.date < today && o.by[task.id]);
    if (noted.length) return noted.reduce((a, b) => (b.date > a.date ? b : a)).by[task.id];
    if (nested) return undefined;
    // Un échange accepté entre-temps : elle est à qui l'a prise
    const taken = state.swaps.filter((s) => s.taskId === task.id && s.status === 'accepted' && s.date >= d && s.date < today).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (taken) return taken.to;
    const floor = addDays(today, -KEEP_LOOKBACK);
    for (let day = d > floor ? d : floor; day < today; day = addDays(day, 1)) {
      const row = planOn(day).rows.find((r) => r.task.id === task.id && !r.done);
      if (row) return row.assigned;
    }
    return undefined;
  };
  const postponed: Task[] = [];
  const spreadOut: Task[] = [];
  const pulledPts: Record<PersonId, number> = {};
  const rows: PlanRow[] = [];
  /** Les tâches qui comptent dans la journée prévue de quelqu'un. */
  const counted = new Set<string>();
  /** Les tâches en retard faites alors que la journée était pleine. */
  const anyway: PlanRow[] = [];
  for (const { task, due: d, raw, late, urgent, at: chainAt, chain } of order) {
    const w = w0(task);
    const at = task.time ?? chainAt ?? null;
    const pool = candidates(task);
    let assigned: PersonId;
    const before = chain?.trigger.by.find((p) => pool.includes(p));
    if (task.assign.kind === 'fixed' && pool.includes(task.assign.person)) {
      assigned = task.assign.person;
    } else if (task.assign.kind === 'same' && (before ?? sameAsBefore(task, pool))) {
      // La suite revient à qui a fait la tâche d'avant (une fois cochée, elle reste dans sa journée)
      assigned = (before ?? sameAsBefore(task, pool))!;
    } else if (task.assign.kind === 'alternate') {
      // Chacun son tour, dans l'ordre des personnes, après celui qui l'a faite la dernière fois
      const prev = lastDone(idx, task.id, today, true);
      const start = prev && prev.by.length === 1 ? ids.indexOf(prev.by[0]) : -1;
      const turn = start < 0 ? null : [...ids.slice(start + 1), ...ids.slice(0, start + 1)].find((p) => pool.includes(p));
      assigned = turn ?? pickAuto(w, pool);
    } else {
      assigned = pickAuto(w, pool);
    }
    // Pas faite le jour prévu : elle reste à qui l'avait (sauf si cette personne est absente ou exclue)
    const owner = keepLate && raw < today && task.assign.kind !== 'fixed' ? ownerOf(task, raw) : undefined;
    const kept = !!owner && pool.includes(owner);
    const heldBy = owner && !kept && away[owner] ? owner : undefined;
    if (kept) assigned = owner!;
    // Échange accepté pour aujourd'hui
    const swap = swapFor(state, task.id, today);
    if (swap && swap.status === 'accepted' && !away[swap.to]) assigned = swap.to;
    // Prise à la main pour aujourd'hui : elle y est, quoi qu'en dise la charge de la journée
    const pull = task.pulled && task.pulled.date === today ? task.pulled : null;
    if (pull?.by && pool.includes(pull.by)) assigned = pull.by;
    const todays = entriesOn(idx, task.id, today);
    // Une suite de nouveau déclenchée (deux machines dans la journée) est de nouveau à faire
    const done = chain ? null : todays.find((e) => !e.coveredBy) ?? todays[0] ?? null;
    // Maximum de tâches par jour : on passe à quelqu'un qui a de la place, sinon on reporte
    if (max !== null && !timed(task) && !done && !pull && (count[assigned] ?? 0) >= max) {
      const free = pool.filter((p) => p !== assigned && count[p] < max);
      if (task.assign.kind !== 'fixed' && !kept && free.length) assigned = pickAuto(w, free);
      else {
        postponed.push(task);
        continue;
      }
    }
    // Journée trop chargée : la tâche passe à quelqu'un qui a de la place, sinon elle attend un autre jour
    // (décidé sans regarder ce qui est déjà coché, pour que la répartition ne bouge pas quand on coche)
    // (au retour de vacances aussi : ce qui s'est accumulé s'étale, sans être « en retard »)
    if (spread && raw < today && !steady(task) && !instead.has(task.id) && !pull && !roomFor(assigned, w)) {
      const free = pool.filter((p) => p !== assigned && roomFor(p, w));
      if (task.assign.kind !== 'fixed' && !kept && !(swap && swap.status === 'accepted') && free.length) assigned = pickAuto(w, free);
      else if (done) {
        // Faite quand même : elle s'affiche, sans prendre la place des suivantes
        const row: PlanRow = { task, points: done.coveredBy ? w : done.points, planned: w, due: d, late, urgent, assigned: done.by[0] ?? assigned, done, at };
        rows.push(row);
        anyway.push(row);
        continue;
      } else {
        spreadOut.push(task);
        continue;
      }
    }
    if (!(assigned in planned)) {
      planned[assigned] = 0;
      count[assigned] = 0;
    }
    counted.add(task.id);
    if (pull) {
      // Elle s'ajoute à la journée sans prendre la place des tâches qui suivent
      pulledPts[assigned] = (pulledPts[assigned] ?? 0) + w;
      rows.push({ task, points: w, planned: w, due: d, late, urgent, assigned, done, at, pulled: true });
      continue;
    }
    if (!timed(task)) count[assigned]++;
    planned[assigned] += w;
    rows.push({ task, points: w, planned: w, due: d, late, urgent, assigned, done, at, ...(heldBy ? { heldBy } : {}), ...(chain ? { chainBy: chain.trigger.by } : {}) });
  }
  for (const p of Object.keys(pulledPts)) planned[p] = (planned[p] ?? 0) + pulledPts[p];

  // 4 bis. Du temps gagné : une tâche chronométrée faite plus vite que prévu libère de la place dans la
  // journée de qui l'a faite, et une tâche qui attendait un jour moins chargé peut revenir.
  // (Aller moins vite que prévu n'enlève rien : la journée prévue reste la même.)
  const gained = zeros(ids);
  const used: Record<PersonId, number> = { ...planned };
  const gainOf = (e: LogEntry) => (e.est === undefined ? 0 : Math.max(0, e.est - e.points));
  const roomOf = (p: PersonId) => capToday(p) - (used[p] ?? 0);
  // Les prochaines tâches qu'on peut avancer : un cycle « tous les N jours », sans heure fixe ni condition,
  // prévues dans la semaine et déjà à plus de la moitié de leur cycle (on ne refait pas ce qui vient d'être fait)
  const upcoming: { task: Task; due: ISODate }[] = [];
  for (const task of state.tasks) {
    if (empty || task.cycle.kind !== 'interval' || task.cycle.every < 2 || task.time || afterOf(task).length || due.has(task.id) || isPaused(task, today)) continue;
    const last = lastEntry(idx, task.id, today, true);
    const d = dueWith(state, task, last ? last.date : null, today);
    if (!d || d <= today) continue;
    const ahead = diffDays(d, today);
    if (ahead > 7 || ahead > task.cycle.every / 2) continue;
    upcoming.push({ task, due: d });
  }
  upcoming.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.task.id < b.task.id ? -1 : 1));
  const firstToday = (t: Task) => entriesOn(idx, t.id, today).find((e) => !e.coveredBy) ?? null;
  const earlyDone = upcoming.filter((u) => firstToday(u.task));
  // Ce qui a été fait aujourd'hui en plus du plan (imprévus, autres tâches faites en avance) prend aussi de la place
  const later = new Set([...anyway.map((r) => r.task.id), ...earlyDone.map((u) => u.task.id)]);
  for (const e of state.log) {
    if (e.date !== today || e.coveredBy || (e.taskId && (counted.has(e.taskId) || later.has(e.taskId)))) continue;
    for (const p of e.by) if (p in used) used[p] += share(e, p);
  }
  for (const r of rows) {
    const e = r.done;
    if (!e || e.coveredBy || !counted.has(r.task.id) || !e.by.includes(r.assigned)) continue;
    const gain = gainOf(e);
    if (gain <= 0) continue;
    gained[r.assigned] = (gained[r.assigned] ?? 0) + gain;
    used[r.assigned] -= gain;
  }
  // Il faut avoir gagné du temps, et que la tâche tienne au moins à moitié dans la place libérée
  const fits = (p: PersonId, w: number) => (gained[p] ?? 0) > 0 && roomOf(p) >= w / 2;
  // Les tâches en retard déjà faites aujourd'hui : dans la place gagnée, elles font partie de la journée
  // (la place est prise, une autre ne viendra pas à leur suite) ; sinon, c'est du travail en plus
  for (const r of [...anyway].sort((a, b) => a.done!.at - b.done!.at)) {
    const e = r.done!;
    const p = r.assigned;
    if (!e.coveredBy && p in planned && e.by.includes(p) && fits(p, r.planned)) {
      r.bonus = true;
      counted.add(r.task.id);
      planned[p] += e.points;
      used[p] += e.points;
      gained[p] += gainOf(e);
    } else {
      for (const q of e.by) if (q in used) used[q] += share(e, q);
    }
  }
  // Pareil pour une prochaine tâche déjà faite en avance aujourd'hui
  for (const u of [...earlyDone].sort((a, b) => firstToday(a.task)!.at - firstToday(b.task)!.at)) {
    const e = firstToday(u.task)!;
    const p = e.by[0];
    const w = e.est ?? taskWeight(u.task);
    if (p in planned && fits(p, w)) {
      counted.add(u.task.id);
      planned[p] += e.points;
      used[p] += e.points;
      gained[p] += gainOf(e);
      rows.push({ task: u.task, points: e.points, planned: w, due: u.due, late: diffDays(today, u.due), urgent: false, assigned: p, done: e, at: null, bonus: true, early: true });
    } else {
      for (const q of e.by) if (q in used) used[q] += share(e, q);
    }
  }
  if (spread && Object.values(gained).some((g) => g > 0)) {
    for (const task of [...spreadOut]) {
      const w = taskWeight(task);
      const pool = candidates(task).filter((p) => task.assign.kind !== 'fixed' || p === task.assign.person);
      const free = pool
        .filter((p) => fits(p, w) && (max === null || !!task.time || count[p] < max))
        .sort((a, b) => roomOf(b) - roomOf(a) || ids.indexOf(a) - ids.indexOf(b));
      if (!free.length) continue;
      const assigned = free[0];
      const info = due.get(task.id)!;
      spreadOut.splice(spreadOut.indexOf(task), 1);
      used[assigned] += w;
      planned[assigned] += w;
      if (!task.time) count[assigned]++;
      rows.push({ task, points: w, planned: w, due: info.due, late: info.late, urgent: info.urgent, assigned, done: null, at: task.time ?? null, bonus: true });
    }
  }
  // 4 ter. Encore de la place gagnée, et rien en attente qui y tienne : une prochaine tâche est avancée
  if (Object.values(gained).some((g) => g > 0)) {
    for (const u of upcoming) {
      if (firstToday(u.task)) continue;
      const w = taskWeight(u.task);
      const pool = candidates(u.task).filter((p) => u.task.assign.kind !== 'fixed' || p === u.task.assign.person);
      const free = pool.filter((p) => fits(p, w) && (max === null || count[p] < max)).sort((a, b) => roomOf(b) - roomOf(a) || ids.indexOf(a) - ids.indexOf(b));
      if (!free.length) continue;
      const assigned = free[0];
      used[assigned] += w;
      planned[assigned] += w;
      count[assigned]++;
      rows.push({ task: u.task, points: w, planned: w, due: u.due, late: diffDays(today, u.due), urgent: false, assigned, done: null, at: null, bonus: true, early: true });
    }
  }
  for (const r of rows) if (!counted.has(r.task.id) && !r.bonus) r.extra = true;
  // Une tâche faite compte pour ses points réels (chrono) : le total prévu suit, et « tout fait » fait 100 %
  for (const r of rows) {
    if (!r.done || r.done.coveredBy || r.points === r.done.points) continue;
    if (counted.has(r.task.id) && r.assigned in planned) planned[r.assigned] += r.done.points - r.points;
    r.points = r.done.points;
  }

  // « Pas besoin cette fois » : elle sort de la liste (et de l'objectif), sans que la répartition des autres bouge
  const passed: LogEntry[] = state.log.filter((e) => e.skip && !e.coveredBy && e.date === today);
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].done?.skip) rows.splice(i, 1);

  // 5. Ordre d'affichage : heures fixes d'abord, puis les plus en retard à l'échelle de leur rythme, puis les plus lourdes
  rows.sort((a, b) => {
    if (a.at || b.at) {
      if (a.at && b.at) return a.at < b.at ? -1 : a.at > b.at ? 1 : 0;
      return a.at ? -1 : 1;
    }
    return pressure(b.task.cycle, b.late) - pressure(a.task.cycle, a.late) || b.late - a.late || b.planned - a.planned;
  });

  // 5 bis. Une suite reste sous la tâche qui la déclenche, quand celle-ci est dans la liste : la chaîne se lit d'un trait
  const chained = chainOrder(rows);

  const inRows = new Set(rows.map((r) => r.task.id));
  const extras: LogEntry[] = [];
  const done = zeros(ids);
  for (const e of state.log) {
    if (e.date !== today) continue;
    for (const p of e.by) done[p] = (done[p] ?? 0) + share(e, p);
    if (!e.skip && !e.coveredBy && (!e.taskId || !inRows.has(e.taskId))) extras.push(e);
  }
  extras.sort((a, b) => a.at - b.at);

  // 6. Les suites à venir : ce que déclencheront les tâches de la liste (et celles faites hors planning),
  // jusqu'au bout de la chaîne, tant qu'elles n'ont pas déjà leur ligne
  const next: NextStep[] = [];
  const announced = new Set<string>();
  const walk = (parent: Task, depth: number) => {
    if (depth > 10) return;
    for (const f of state.tasks) {
      if (f.cycle.kind !== 'after' || f.cycle.task !== parent.id || f.id === parent.id) continue;
      if (inRows.has(f.id) || announced.has(f.id) || isPaused(f, today)) continue;
      announced.add(f.id);
      const c = chainDue(f, idx, today);
      next.push({ task: f, after: parent, depth, due: c && c.due > today ? c.due : null });
      walk(f, depth + 1);
    }
  };
  for (const r of chained) walk(r.task, 1);
  for (const e of extras) {
    const t = e.taskId ? state.tasks.find((x) => x.id === e.taskId) : null;
    if (t) walk(t, 1);
  }
  return { rows: chained, next, waiting, postponed, spread: spreadOut, skipped, passed, extras, planned, done, gained };
}

export interface DayScore {
  /** Ce qui était prévu pour la personne et qu'elle a fait. */
  done: number;
  /** Son objectif du jour : ses tâches prévues, faites ou à faire. Tout coché = 100 %. */
  goal: number;
  /** Ce qu'elle a fait en plus : tâches ajoutées à la main, récupérées ou acceptées, tâches des autres, imprévus. */
  extra: number;
  /** Ce qu'elle a encore à faire en plus : une tâche récupérée, acceptée d'un autre ou ajoutée, pas encore cochée. */
  bonus: number;
}

/**
 * Le score du jour de chacun, tel qu'on l'affiche. L'objectif, ce sont ses tâches prévues : une tâche qu'on
 * s'ajoute, qu'on récupère d'un autre ou qu'un autre nous passe ne l'agrandit pas, elle compte « en plus ».
 * Une tâche prévue pour l'un et faite par l'autre sort de l'objectif du premier et compte en plus pour l'autre.
 */
export function dayScores(state: AppState, plan: DayPlan, today: ISODate): Record<PersonId, DayScore> {
  const out: Record<PersonId, DayScore> = {};
  const get = (p: PersonId) => (out[p] ??= { done: 0, goal: 0, extra: 0, bonus: 0 });
  for (const p of Object.keys(plan.done)) get(p);
  for (const r of plan.rows) {
    const p = r.assigned;
    const swap = swapFor(state, r.task.id, today);
    // Ajoutée par la personne elle-même, ou venue d'un autre (un échange) : ce n'est pas son plan du jour.
    // Elle sort de l'objectif de qui l'avait, et devient un bonus pour qui la prend
    if (r.extra || r.pulled || (swap && swap.status === 'accepted' && swap.to === p)) {
      if (!r.done) get(p).bonus += r.points;
      continue;
    }
    const s = get(p);
    if (!r.done) s.goal += r.points;
    else if (!r.done.coveredBy) {
      const mine = share(r.done, p);
      s.goal += mine;
      s.done += mine;
    }
  }
  for (const [p, total] of Object.entries(plan.done)) {
    const s = get(p);
    s.extra = Math.max(0, Math.round((total - s.done) * 10) / 10);
  }
  return out;
}

/**
 * Note à qui revient chaque tâche de la journée, telle qu'affichée, pour que celles qui ne sont pas faites restent à la
 * même personne demain, même si des tâches ou des réglages changent entre-temps. Rend le même état si rien ne change.
 */
export function rememberDay(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log)): AppState {
  const all = state.owners ?? [];
  const old = all.find((o) => o.date === today);
  const by: Record<string, PersonId> = { ...old?.by };
  for (const r of dayPlan(state, today, idx).rows) {
    if (!r.done && r.task.assign.kind !== 'fixed') by[r.task.id] = r.heldBy ?? r.assigned;
  }
  const floor = addDays(today, -OWNERS_DAYS);
  const ids = Object.keys(by);
  const same = !!old ? ids.length === Object.keys(old.by).length && ids.every((k) => old.by[k] === by[k]) : !ids.length;
  if (same && all.every((o) => o.date >= floor)) return state;
  const rest = all.filter((o) => o.date !== today && o.date >= floor);
  return { ...state, owners: ids.length ? [...rest, { date: today, by }].sort((a, b) => (a.date < b.date ? -1 : 1)) : rest };
}

/** Les tâches qu'on peut ajouter à la main à aujourd'hui (celles déjà ajoutées comprises), les plus proches d'abord. */
export function addableTasks(state: AppState, plan: DayPlan, today: ISODate, idx: LogIndex = indexLog(state.log)): { task: Task; due: ISODate | null; row: PlanRow | null }[] {
  const rows = new Map(plan.rows.map((r) => [r.task.id, r]));
  const out: { task: Task; due: ISODate | null; row: PlanRow | null }[] = [];
  for (const task of state.tasks) {
    const row = rows.get(task.id) ?? null;
    if ((row && !row.pulled) || row?.done || entriesOn(idx, task.id, today).length) continue;
    const last = lastEntry(idx, task.id, today)?.date ?? null;
    const due = task.cycle.kind === 'after' ? chainDue(task, idx, today)?.due ?? null : isPaused(task, today) ? null : dueWith(state, task, last, today);
    if (!due && task.cycle.kind === 'once') continue; // une ponctuelle déjà faite
    out.push({ task, due, row });
  }
  return out.sort((a, b) => (a.due ?? '9').localeCompare(b.due ?? '9') || a.task.name.localeCompare(b.task.name));
}

/**
 * Range chaque suite juste sous la tâche qui la déclenche, quand les deux sont dans la liste (et la suite de la
 * suite sous celle-ci). Le reste garde son ordre.
 */
export function chainOrder(rows: PlanRow[]): PlanRow[] {
  const ids = new Set(rows.map((r) => r.task.id));
  const kids = new Map<string, PlanRow[]>();
  const roots: PlanRow[] = [];
  for (const r of rows) {
    const parent = r.task.cycle.kind === 'after' ? r.task.cycle.task : null;
    if (parent && parent !== r.task.id && ids.has(parent)) kids.set(parent, [...(kids.get(parent) ?? []), r]);
    else roots.push(r);
  }
  const out: PlanRow[] = [];
  const put = (r: PlanRow, depth: number) => {
    out.push(r);
    if (depth < 20) for (const k of kids.get(r.task.id) ?? []) put(k, depth + 1);
  };
  for (const r of roots) put(r, 0);
  // Une boucle (qui ne devrait pas exister) : on ne perd aucune ligne
  return out.length === rows.length ? out : rows;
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
  // Ce qui tombe pendant des vacances de tout le foyer attend le retour
  const backHome = (d: ISODate) => {
    while (homeAway(state, d)) d = addDays(d, 1);
    return d;
  };
  const byDay = new Map<ISODate, Task[]>();
  for (const task of state.tasks) {
    if (task.cycle.kind === 'after') {
      // Une suite déjà déclenchée (linge à étendre, à ranger demain) compte une fois, le jour où elle est due
      const c = chainDue(task, idx, today);
      const day = c ? backHome(c.due < today ? today : c.due) : null;
      if (day && day <= we) byDay.set(day, [...(byDay.get(day) ?? []), task]);
      continue;
    }
    const last = lastEntry(idx, task.id, today);
    let d = dueWith(state, task, last ? last.date : null, today);
    if (d && d < today) d = today;
    if (d) d = backHome(d);
    for (let guard = 0; d && d <= we && guard < 14; guard++) {
      const list = byDay.get(d);
      if (list) list.push(task);
      else byDay.set(d, [task]);
      d = nextDue(task, d);
      if (d) d = backHome(d);
    }
  }
  for (const [date, tasks] of byDay) {
    const ids = new Set(tasks.map((t) => t.id));
    for (const t of tasks) {
      if (!ids.has(t.id)) continue;
      for (const sid of coversOf(state, t)) if (sid !== t.id) ids.delete(sid);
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
  const byId = new Map(state.tasks.map((t) => [t.id, t]));
  const perWeek = (t: Task, depth = 0): number => {
    if (t.cycle.kind === 'weekdays') return t.cycle.days.length;
    if (t.cycle.kind === 'interval') return 7 / Math.max(1, t.cycle.every);
    // À la suite d'une autre : aussi souvent qu'elle
    if (t.cycle.kind === 'after' && depth < 10) {
      const before = byId.get(t.cycle.task);
      return before ? perWeek(before, depth + 1) : 0;
    }
    return 0;
  };
  let total = 0;
  for (const t of state.tasks) total += taskWeight(t) * perWeek(t);
  for (const g of state.tasks) {
    for (const sid of coversOf(state, g)) {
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
  const out = zeros(activeIds(state));
  for (const e of state.log) {
    if (e.oneOff && e.date >= ws && e.date <= today) for (const p of e.by) out[p] = (out[p] ?? 0) + share(e, p);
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
  const ids = activeIds(state);
  const out: Stats = Object.fromEntries(ids.map((p) => [p, { done: 0, planned: 0, kept: null }]));
  if (a > b) return out;
  for (const e of state.log) {
    if (e.date >= a && e.date <= b) for (const p of e.by) if (out[p]) out[p].done += share(e, p);
  }
  for (let d = a; d <= b; d = addDays(d, 1)) {
    const caps = capsFor(state, d);
    const wd = weekday(d);
    for (const p of ids) if (!isAbsent(state, p, d)) out[p].planned += capOf(caps, p, wd);
  }
  for (const p of ids) out[p].kept = out[p].planned > 0 ? out[p].done / out[p].planned : null;
  return out;
}

export const keptPct = (s: PersonStats): number | null => (s.kept === null ? null : Math.round(s.kept * 100));

/** Part à tenir pour gagner la médaille quand on vit seul. */
export const SOLO_TARGET = 0.8;

/**
 * Qui gagne la médaille : celui qui a tenu la plus grande part de ce qu'il avait prévu (égalité : chacun).
 * Seul, la médaille se gagne en tenant au moins 80 % de ce qui était prévu. Rien de fait : personne.
 */
export function leaders(s: Stats): PersonId[] {
  const ids = Object.keys(s);
  if (ids.every((p) => s[p].done === 0)) return [];
  if (ids.length === 1) return (s[ids[0]].kept ?? 0) >= SOLO_TARGET ? ids : [];
  const pct = (p: PersonId) => keptPct(s[p]) ?? -1;
  const best = Math.max(...ids.map(pct));
  return ids.filter((p) => pct(p) === best);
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

/**
 * Les médailles : en cours, passées, et le compte de chacun.
 * `recentDays` : ne regarder que les périodes finies depuis ce nombre de jours (la remise des médailles
 * n'a besoin que de celles-là ; le compte `tally` est alors partiel).
 */
export function medals(state: AppState, today: ISODate, recentDays?: number) {
  const result = (kind: PeriodKind, from: ISODate, to: ISODate): PeriodResult => {
    const st = stats(state, from, to, today);
    return { kind, from, to, stats: st, leaders: leaders(st) };
  };
  const current = {} as Record<PeriodKind, PeriodResult>;
  const tally = zeros(activeIds(state));
  const past: PeriodResult[] = [];
  for (const kind of PERIODS) {
    const [cf, ct] = periodRange(kind, today);
    current[kind] = result(kind, cf, ct);
    const start = recentDays !== undefined && addDays(today, -recentDays) > state.createdOn ? addDays(today, -recentDays) : state.createdOn;
    let [from, to] = periodRange(kind, start);
    while (to < today) {
      const r = result(kind, from, to);
      for (const p of r.leaders) tally[p] = (tally[p] ?? 0) + 1;
      if (r.leaders.length) past.push(r);
      [from, to] = periodRange(kind, addDays(to, 1));
    }
  }
  past.sort((a, b) => (a.to < b.to ? 1 : a.to > b.to ? -1 : 0));
  return { current, tally, past };
}

/* ---------- Animaux ---------- */

export interface CareRow {
  task: Task;
  last: LogEntry | null;
  due: ISODate | null;
  level: Level | null;
  paused: boolean;
}

/** Les soins d'un animal : ses tâches, la dernière fois et l'état de chacune. */
export const careOf = (state: AppState, animalId: string, today: ISODate, idx: LogIndex = indexLog(state.log)): CareRow[] =>
  state.tasks
    .filter((t) => t.animals?.includes(animalId))
    .map((task) => {
      const any = lastEntry(idx, task.id, today);
      const last = any?.skip ? lastDone(idx, task.id, today) : any;
      const g = gauge(task, any?.date ?? null, today, state);
      return { task, last, due: g?.due ?? nextDue(task, any?.date ?? null), level: g?.level ?? null, paused: isPaused(task, today) };
    })
    .sort((a, b) => (a.task.time ?? '99').localeCompare(b.task.time ?? '99') || (a.due ?? '9999').localeCompare(b.due ?? '9999') || a.task.name.localeCompare(b.task.name));

/** Pire état parmi les soins (pour la pastille de l'animal). */
export const careLevel = (rows: CareRow[]): Level | null => {
  const levels = rows.filter((r) => !r.paused).map((r) => r.level);
  return levels.includes('urgent') ? 'urgent' : levels.includes('todo') ? 'todo' : levels.includes('ok') ? 'ok' : null;
};

/** Âge à partir d'une date de naissance : « 3 mois », « 2 ans ». */
export const ageLabel = (born: ISODate, today: ISODate): string => {
  const [y1, m1, d1] = born.split('-').map(Number);
  const [y2, m2, d2] = today.split('-').map(Number);
  let months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0);
  if (months < 0) return '';
  if (months < 1) return 'moins d’un mois';
  if (months < 24) return `${months} mois`;
  const years = Math.floor(months / 12);
  months -= years * 12;
  return `${years} ans` + (years < 5 && months >= 6 ? ' et demi' : '');
};

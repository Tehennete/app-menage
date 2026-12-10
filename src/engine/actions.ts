import type { Accessory, AppState, Assign, Caps, Coat, Cycle, ISODate, LogEntry, PersonId, SoundId, Task } from './types';
import { addDays, monday } from './dates';
import { taskWeight, weight } from './engine';

export const uid = (): string => {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* on retombe sur la version maison */
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
};

const copyCaps = (c: Caps): Caps => ({ p1: [...c.p1], p2: [...c.p2] });

/** Fige les capacités de la semaine en cours si ce n'est pas déjà fait. */
export function ensureWeek(state: AppState, today: ISODate): AppState {
  const key = monday(today);
  if (state.weekCaps[key]) return state;
  return { ...state, weekCaps: { ...state.weekCaps, [key]: copyCaps(state.caps) } };
}

export function setCap(state: AppState, person: PersonId, day: number, value: number, today: ISODate): AppState {
  const caps = copyCaps(state.caps);
  caps[person][day] = Math.max(0, Math.round(value));
  return { ...state, caps, weekCaps: { ...state.weekCaps, [monday(today)]: copyCaps(caps) } };
}

/** Coche une tâche. Si elle est globale, les tâches qu'elle englobe sont marquées faites aussi. */
export function checkTask(
  state: AppState,
  taskId: string,
  by: PersonId[],
  today: ISODate,
  now: number,
  minutes: number | null = null,
): AppState {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || by.length === 0) return state;
  const entry: LogEntry = {
    id: uid(),
    taskId,
    name: task.name,
    roomId: task.roomId,
    date: today,
    at: now,
    by,
    points: taskWeight(task),
    minutes,
    oneOff: false,
    coveredBy: null,
  };
  const added: LogEntry[] = [entry];
  for (const sid of task.covers) {
    const s = state.tasks.find((t) => t.id === sid);
    if (!s || sid === taskId) continue;
    if (state.log.some((e) => e.taskId === sid && e.date === today)) continue;
    added.push({ ...entry, id: uid(), taskId: sid, name: s.name, roomId: s.roomId, points: 0, minutes: null, coveredBy: entry.id });
  }
  let tasks = state.tasks;
  if (minutes !== null && minutes > 0) {
    // L'estimation suit la moyenne des trois dernières mesures.
    // À la toute première mesure, on fait la moyenne avec l'estimation de départ.
    const measures = [...task.measures, minutes].slice(-5);
    const pool = task.measures.length === 0 ? [task.minutes, minutes] : measures.slice(-3);
    const avg = Math.max(1, Math.round(pool.reduce((a, b) => a + b, 0) / pool.length));
    tasks = tasks.map((t) => (t.id === taskId ? { ...t, measures, minutes: avg, updatedAt: now } : t));
  }
  const chrono = state.chrono && state.chrono.taskId === taskId ? null : state.chrono;
  return { ...state, tasks, log: [...state.log, ...added], chrono };
}

/** Retire une entrée du journal, et celles qu'elle avait entraînées. */
export function removeEntry(state: AppState, entryId: string): AppState {
  return { ...state, log: state.log.filter((e) => e.id !== entryId && e.coveredBy !== entryId) };
}

export interface OneOffInput {
  name: string;
  minutes: number;
  hardness: number;
  roomId: string | null;
}

/** Imprévu déjà fait : il est crédité tout de suite. */
export function addOneOffDone(state: AppState, input: OneOffInput, by: PersonId[], today: ISODate, now: number): AppState {
  if (by.length === 0) return state;
  const entry: LogEntry = {
    id: uid(),
    taskId: null,
    name: input.name.trim() || 'Tâche ponctuelle',
    roomId: input.roomId,
    date: today,
    at: now,
    by,
    points: weight(input.minutes, input.hardness),
    minutes: null,
    oneOff: true,
    coveredBy: null,
  };
  return { ...state, log: [...state.log, entry] };
}

export interface TaskInput {
  name: string;
  roomId: string | null;
  group: string;
  minutes: number;
  hardness: number;
  cycle: Cycle;
  time: string | null;
  assign: Assign;
  covers: string[];
  startOn: ISODate;
  never?: PersonId | null;
  after?: string | null;
}

export function addTask(state: AppState, input: TaskInput, now: number): AppState {
  const task: Task = { ...input, name: input.name.trim() || 'Nouvelle tâche', id: uid(), measures: [], updatedAt: now };
  return { ...state, tasks: [...state.tasks, task] };
}

export function updateTask(state: AppState, id: string, input: TaskInput, now: number): AppState {
  return {
    ...state,
    tasks: state.tasks.map((t) =>
      t.id === id ? { ...t, ...input, name: input.name.trim() || t.name, covers: input.covers.filter((c) => c !== id), updatedAt: now } : t,
    ),
  };
}

/** Supprime une tâche. Son historique est conservé. */
export function deleteTask(state: AppState, id: string): AppState {
  return {
    ...state,
    tasks: state.tasks
      .filter((t) => t.id !== id)
      .map((t) => (t.covers.includes(id) || t.after === id ? { ...t, covers: t.covers.filter((c) => c !== id), after: t.after === id ? null : t.after } : t)),
    chrono: state.chrono && state.chrono.taskId === id ? null : state.chrono,
  };
}

export function addRoom(state: AppState, name: string, id: string = uid()): AppState {
  const n = name.trim();
  if (!n) return state;
  return { ...state, rooms: [...state.rooms, { id, name: n }] };
}

export function renameRoom(state: AppState, id: string, name: string): AppState {
  return { ...state, rooms: state.rooms.map((r) => (r.id === id ? { ...r, name } : r)) };
}

/** Une pièce ne se supprime que si elle n'a plus de tâche. */
export function deleteRoom(state: AppState, id: string): AppState {
  if (state.tasks.some((t) => t.roomId === id)) return state;
  return { ...state, rooms: state.rooms.filter((r) => r.id !== id) };
}

export function setPerson(state: AppState, id: PersonId, patch: { name?: string; fur?: Coat; acc?: Accessory; photo?: string | null; sound?: SoundId }): AppState {
  return { ...state, people: state.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

export function startChrono(state: AppState, taskId: string, now: number): AppState {
  return { ...state, chrono: { taskId, startedAt: now } };
}

export function stopChrono(state: AppState): AppState {
  return { ...state, chrono: null };
}

/* ---------- Merci ---------- */

/** Dire merci pour une tâche faite (ou retirer son merci). */
export function toggleThanks(state: AppState, entryId: string, now: number): AppState {
  return { ...state, log: state.log.map((e) => (e.id === entryId ? { ...e, thankedAt: e.thankedAt ? null : now } : e)) };
}

/* ---------- Absences ---------- */

export function addAbsence(state: AppState, person: PersonId, from: ISODate, to: ISODate): AppState {
  if (!from || !to) return state;
  const [a, b] = from <= to ? [from, to] : [to, from];
  return { ...state, absences: [...state.absences, { id: uid(), person, from: a, to: b }] };
}

export function removeAbsence(state: AppState, id: string): AppState {
  return { ...state, absences: state.absences.filter((a) => a.id !== id) };
}

/* ---------- Échanges ---------- */

/** Propose à l'autre de prendre une tâche aujourd'hui. Remplace une proposition précédente. */
export function proposeSwap(state: AppState, taskId: string, date: ISODate, from: PersonId, to: PersonId, now: number): AppState {
  const swaps = state.swaps.filter((s) => !(s.taskId === taskId && s.date === date));
  return { ...state, swaps: [...swaps, { id: uid(), taskId, date, from, to, status: 'pending', at: now }] };
}

export function answerSwap(state: AppState, id: string, accept: boolean, now: number): AppState {
  return { ...state, swaps: state.swaps.map((s) => (s.id === id ? { ...s, status: accept ? 'accepted' : 'declined', at: now } : s)) };
}

export function cancelSwap(state: AppState, id: string): AppState {
  return { ...state, swaps: state.swaps.filter((s) => s.id !== id) };
}

/** Oublie les échanges des jours passés. */
export function pruneSwaps(state: AppState, today: ISODate): AppState {
  const keep = state.swaps.filter((s) => s.date >= addDays(today, -7));
  return keep.length === state.swaps.length ? state : { ...state, swaps: keep };
}

/* ---------- Groupes ---------- */

/** Renomme un groupe sur toutes les tâches qui l'utilisent (et fusionne s'il existe déjà). */
export function renameGroup(state: AppState, from: string, to: string, now: number): AppState {
  const name = to.trim();
  if (!from || !name || from === name) return state;
  const groups = [...new Set(state.groups.map((g) => (g === from ? name : g)))];
  return { ...state, groups, tasks: state.tasks.map((t) => (t.group === from ? { ...t, group: name, updatedAt: now } : t)) };
}

/** Tous les groupes : ceux créés et ceux utilisés par les tâches. */
export const allGroups = (state: AppState): string[] =>
  [...new Set([...state.groups, ...state.tasks.map((t) => t.group)].filter(Boolean))].sort((a, b) => a.localeCompare(b));

export function addGroup(state: AppState, name: string): AppState {
  const n = name.trim();
  if (!n || allGroups(state).includes(n)) return state;
  return { ...state, groups: [...state.groups, n] };
}

/** Supprime un groupe : ses tâches restent, sans groupe. */
export function deleteGroup(state: AppState, name: string, now: number): AppState {
  return {
    ...state,
    groups: state.groups.filter((g) => g !== name),
    tasks: state.tasks.map((t) => (t.group === name ? { ...t, group: '', updatedAt: now } : t)),
  };
}

/* ---------- Règles ---------- */

export function setMaxPerDay(state: AppState, max: number | null): AppState {
  return { ...state, rules: { ...state.rules, maxPerDay: max === null ? null : Math.max(1, Math.round(max)) } };
}

/* ---------- État de départ ---------- */

export function emptyState(today: ISODate): AppState {
  const caps: Caps = { p1: [25, 25, 25, 25, 25, 25, 25], p2: [25, 25, 25, 25, 25, 25, 25] };
  return {
    version: 1,
    createdOn: today,
    people: [
      { id: 'p1', name: 'Hugo', fur: 'roux' },
      { id: 'p2', name: 'Jennifer', fur: 'blanc' },
    ],
    rooms: [],
    tasks: [],
    log: [],
    caps,
    weekCaps: { [monday(today)]: copyCaps(caps) },
    chrono: null,
    absences: [],
    swaps: [],
    groups: [],
    rules: { maxPerDay: null },
  };
}

/** Exemple de départ : quelques pièces et tâches courantes, toutes modifiables. */
export function seedState(today: ISODate): AppState {
  const base = emptyState(today);
  const rooms = ['Cuisine', 'Salon', 'Chambre', 'Salle de bain', 'Entrée', 'WC'].map((name, i) => ({ id: 'room-' + i, name }));
  const [cuisine, salon, chambre, sdb, entree, wc] = rooms.map((r) => r.id);
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  const auto: Assign = { kind: 'auto' };
  const alt: Assign = { kind: 'alternate' };
  const t = (
    id: string, name: string, roomId: string | null, group: string, minutes: number, hardness: number,
    cycle: Cycle, assign: Assign, startIn = 0, time: string | null = null, covers: string[] = [],
  ): Task => ({ id, name, roomId, group, minutes, hardness, cycle, time, assign, covers, measures: [], startOn: addDays(today, startIn), updatedAt: 0 });
  const tasks: Task[] = [
    t('t-chats-matin', 'Nourrir les chats (matin)', cuisine, 'Chats', 3, 1, { kind: 'weekdays', days: everyDay }, auto, 0, '08:00'),
    t('t-chats-soir', 'Nourrir les chats (soir)', cuisine, 'Chats', 3, 1, { kind: 'weekdays', days: everyDay }, auto, 0, '19:00'),
    t('t-litiere', 'Litière des chats', entree, 'Chats', 5, 4, { kind: 'interval', every: 2 }, alt, 0),
    t('t-vaisselle', 'Vaisselle', cuisine, 'Cuisine', 15, 3, { kind: 'weekdays', days: everyDay }, auto, 0),
    t('t-poubelle', 'Sortir la poubelle', cuisine, 'Cuisine', 5, 2, { kind: 'interval', every: 3 }, auto, 1),
    t('t-balai-chambre', 'Balai, chambre', chambre, 'Sols', 8, 2, { kind: 'interval', every: 3 }, auto, 0),
    t('t-balai-global', "Balai, tout l'appartement", null, 'Sols', 25, 3, { kind: 'interval', every: 7 }, alt, 2, null, ['t-balai-chambre']),
    t('t-aspirateur', 'Aspirateur', salon, 'Sols', 15, 3, { kind: 'interval', every: 7 }, auto, 3),
    t('t-sdb', 'Nettoyer la salle de bain', sdb, 'Nettoyage', 30, 5, { kind: 'interval', every: 7 }, alt, 1),
    t('t-wc', 'Nettoyer les WC', wc, 'Nettoyage', 10, 5, { kind: 'interval', every: 7 }, alt, 4),
    t('t-lessive', 'Lancer une lessive', sdb, 'Linge', 10, 2, { kind: 'interval', every: 4 }, auto, 2),
    t('t-draps', 'Changer les draps', chambre, 'Linge', 15, 3, { kind: 'interval', every: 14 }, auto, 5),
  ];
  return { ...base, rooms, tasks };
}

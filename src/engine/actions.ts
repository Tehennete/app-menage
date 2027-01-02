import type { AwayMode, Chrono, Animal, Accessory, AppState, Assign, Caps, Coat, Cycle, Home, HomeKind, ISODate, LogEntry, PersonId, Room, SoundId, Species, Task } from './types';
import { addDays, monday, toISO } from './dates';
import { afterOf, taskWeight, weight, coversOf, twinsOf } from './engine';

export const uid = (): string => {
  try {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  } catch {
    /* on retombe sur la version maison */
  }
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
};

const copyCaps = (c: Caps): Caps => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, [...v]]));

/** Fige les capacités de la semaine en cours si ce n'est pas déjà fait. */
export function ensureWeek(state: AppState, today: ISODate): AppState {
  const key = monday(today);
  if (state.weekCaps[key]) return state;
  return { ...state, weekCaps: { ...state.weekCaps, [key]: copyCaps(state.caps) } };
}

export function setCap(state: AppState, person: PersonId, day: number, value: number, today: ISODate): AppState {
  const caps = copyCaps(state.caps);
  if (!caps[person]) caps[person] = [0, 0, 0, 0, 0, 0, 0];
  caps[person][day] = Math.max(0, Math.round(value));
  return { ...state, caps, weekCaps: { ...state.weekCaps, [monday(today)]: copyCaps(caps) } };
}

/**
 * Coche une tâche. Si elle est globale, les tâches qu'elle englobe sont marquées faites aussi.
 * `minutes` : le temps passé, mesuré au chrono, ou saisi à la main (`typed`).
 */
export function checkTask(
  state: AppState,
  taskId: string,
  by: PersonId[],
  today: ISODate,
  now: number,
  minutes: number | null = null,
  typed = false,
): AppState {
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || by.length === 0) return state;
  // Dite « pas besoin » plus tôt dans la journée, puis faite quand même
  const kept = state.log.filter((e) => !(e.skip && e.date === today && (e.taskId === taskId || state.log.some((x) => x.id === e.coveredBy && x.taskId === taskId))));
  if (kept.length !== state.log.length) state = { ...state, log: kept };
  // Avec un chrono, les points suivent le temps réellement passé (plus vite : moins de points, et de la place en plus)
  const est = taskWeight(task);
  const timed = minutes !== null && minutes > 0;
  const points = timed ? weight(minutes, task.hardness) : est;
  // Une autre tâche doit suivre après un délai : on garde l'heure (locale) où celle-ci a été faite
  const d = new Date(now);
  const clock = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  // (pas pour une tâche cochée après coup pour un autre jour : on ne sait pas à quelle heure c'était)
  const live = toISO(d) === today;
  const triggers = (id: string) => live && state.tasks.some((t) => t.cycle.kind === 'after' && t.cycle.task === id);
  const entry: LogEntry = {
    id: uid(),
    taskId,
    name: task.name,
    roomId: task.roomId,
    date: today,
    at: now,
    by,
    points,
    minutes,
    oneOff: false,
    coveredBy: null,
    ...(timed ? { est } : {}),
    ...(timed && typed ? { typed: true } : {}),
    ...(triggers(taskId) ? { clock } : {}),
  };
  const added: LogEntry[] = [entry];
  // (réglable : sinon celles qu'elle remplace sautent ce jour-là, sans que leur compteur reparte)
  for (const sid of task.resetCovers === false ? [] : coversOf(state, task)) {
    const s = state.tasks.find((t) => t.id === sid);
    if (!s || sid === taskId) continue;
    if (state.log.some((e) => e.taskId === sid && e.date === today)) continue;
    const { est: _est, clock: _clock, typed: _typed, ...rest } = entry;
    added.push({ ...rest, id: uid(), taskId: sid, name: s.name, roomId: s.roomId, points: 0, minutes: null, coveredBy: entry.id, ...(triggers(sid) ? { clock } : {}) });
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
  // Ajoutée à la main un autre jour : c'est du passé (aujourd'hui, elle reste dans la liste, et y revient si on la décoche)
  if (task.pulled && task.pulled.date !== today) tasks = tasks.map((t) => (t.id === taskId ? { ...t, pulled: null, updatedAt: now } : t));
  return { ...state, tasks, log: [...state.log, ...added], chronos: state.chronos.filter((c) => c.taskId !== taskId) };
}

/**
 * « Pas besoin cette fois » : la tâche repart pour un tour, sans points ni personne. `also` : celles qu'elle devait
 * remplacer aujourd'hui (pas besoin d'aspirateur : pas besoin de balai non plus).
 */
export function skipTask(state: AppState, taskId: string, also: string[], today: ISODate, now: number): AppState {
  const entry = (t: Task, coveredBy: string | null): LogEntry => ({
    id: uid(), taskId: t.id, name: t.name, roomId: t.roomId, date: today, at: now, by: [], points: 0, minutes: null, oneOff: false, coveredBy, skip: true,
  });
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task || state.log.some((e) => e.taskId === taskId && e.date === today)) return state;
  const main = entry(task, null);
  const more = state.tasks.filter((t) => task.resetCovers !== false && also.includes(t.id) && t.id !== taskId && !state.log.some((e) => e.taskId === t.id && e.date === today));
  return { ...state, log: [...state.log, main, ...more.map((t) => entry(t, main.id))], chronos: state.chronos.filter((c) => c.taskId !== taskId) };
}

/** Prendre pour aujourd'hui une tâche qui attendait un jour moins chargé (ou la remettre à plus tard). */
export function pullTask(state: AppState, taskId: string, date: ISODate, by: PersonId | null, now: number): AppState {
  return { ...state, tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, pulled: { date, by }, updatedAt: now } : t)) };
}

export function unpullTask(state: AppState, taskId: string, now: number): AppState {
  return { ...state, tasks: state.tasks.map((t) => (t.id === taskId && t.pulled ? { ...t, pulled: null, updatedAt: now } : t)) };
}

/**
 * Corrige le temps passé sur une tâche déjà cochée (on s'est rendu compte après coup qu'elle avait pris bien
 * plus longtemps que prévu) : ses points suivent la durée, comme avec un chrono, et l'estimation de la tâche
 * en tient compte la prochaine fois.
 */
export function setEntryMinutes(state: AppState, entryId: string, minutes: number, now: number): AppState {
  const entry = state.log.find((e) => e.id === entryId);
  const task = entry?.taskId ? state.tasks.find((t) => t.id === entry.taskId) : null;
  const m = Math.round(minutes);
  if (!entry || !task || entry.coveredBy || !(m > 0) || entry.minutes === m) return state;
  // Ce que la tâche valait avant toute mesure reste noté, pour dire « au lieu de »
  const est = entry.est ?? entry.points;
  const log = state.log.map((e) => (e.id === entryId ? { ...e, minutes: m, points: weight(m, task.hardness), est, typed: true } : e));
  // La mesure remplace celle que cette même entrée avait déjà donnée (un chrono, une première saisie)
  const rest = [...task.measures];
  if (entry.minutes) {
    const i = rest.lastIndexOf(entry.minutes);
    if (i >= 0) rest.splice(i, 1);
  }
  // Si c'était la seule mesure, on retrouve l'estimation de départ (la moyenne en avait fait la moitié du chemin) ;
  // l'arrondi laisse deux candidates à une minute près, celle qui donne les points notés alors est la bonne
  const back = entry.minutes ? 2 * task.minutes - entry.minutes : task.minutes;
  const start = rest.length === 0 && entry.minutes ? Math.max(1, [back, back - 1].find((c) => weight(c, task.hardness) === est) ?? back) : task.minutes;
  const measures = [...rest, m].slice(-5);
  const pool = rest.length === 0 ? [start, m] : measures.slice(-3);
  const avg = Math.max(1, Math.round(pool.reduce((a, b) => a + b, 0) / pool.length));
  return { ...state, log, tasks: state.tasks.map((t) => (t.id === task.id ? { ...t, measures, minutes: avg, updatedAt: now } : t)) };
}

/** Retire une entrée du journal, et celles qu'elle avait entraînées. */
export function removeEntry(state: AppState, entryId: string): AppState {
  return { ...state, log: state.log.filter((e) => e.id !== entryId && e.coveredBy !== entryId) };
}

/** Ce que `removeEntry` retirerait : l'entrée et celles qu'elle a couvertes. */
export const entriesOf = (state: AppState, entryId: string): LogEntry[] => state.log.filter((e) => e.id === entryId || e.coveredBy === entryId);

/** Remet des entrées retirées par erreur (l'ordre du journal n'a pas d'importance). */
export function restoreEntries(state: AppState, entries: LogEntry[]): AppState {
  const have = new Set(state.log.map((e) => e.id));
  const back = entries.filter((e) => !have.has(e.id));
  return back.length ? { ...state, log: [...state.log, ...back] } : state;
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
    minutes: input.minutes,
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
  never?: PersonId[] | PersonId | null;
  after?: string[] | string | null;
  afterAll?: boolean | null;
  months?: number[] | null;
  animals?: string[] | null;
  away?: AwayMode | null;
  uncovers?: string[] | null;
  resetCovers?: boolean | null;
}

export function addTask(state: AppState, input: TaskInput, now: number): AppState {
  const task: Task = { ...input, name: input.name.trim() || 'Nouvelle tâche', id: uid(), measures: [], updatedAt: now };
  // Une nouvelle tâche qui parle des chats ou du chien leur est reliée d'office
  if (!task.animals?.length) {
    const match = state.animals.filter((a) => aboutSpecies(task.name, a.species)).map((a) => a.id);
    task.animals = match.length ? match : null;
  }
  return { ...state, tasks: [...state.tasks, task] };
}

export function updateTask(state: AppState, id: string, input: TaskInput, now: number): AppState {
  return {
    ...state,
    tasks: state.tasks.map((t) =>
      t.id === id ? { ...t, ...input, name: input.name.trim() || t.name, covers: input.covers.filter((c) => c !== id), updatedAt: now,
        // Son rythme vient d'être choisi : inutile d'en proposer un autre tout de suite
        ...(JSON.stringify(t.cycle) !== JSON.stringify(input.cycle) ? { paceAsked: toISO(new Date(now)), later: null } : {}) } : t,
    ),
  };
}

/** Supprime une tâche. Son historique est conservé. */
export function deleteTask(state: AppState, id: string): AppState {
  return {
    ...state,
    tasks: state.tasks
      .filter((t) => t.id !== id)
      .map((t) => {
        // La tâche supprimée sort des tâches englobées et des conditions « Seulement après » des autres
        const afters = afterOf(t);
        if (!t.covers.includes(id) && !afters.includes(id)) return t;
        const left = afters.filter((a) => a !== id);
        return { ...t, covers: t.covers.filter((c) => c !== id), after: afters.includes(id) ? (left.length ? left : null) : t.after };
      })
      // Une tâche qui suivait la tâche supprimée passe « à la demande »
      .map((t): Task => (t.cycle.kind === 'after' && t.cycle.task === id ? { ...t, cycle: { kind: 'ondemand' }, assign: t.assign.kind === 'same' ? { kind: 'auto' } : t.assign } : t)),
    chronos: state.chronos.filter((c) => c.taskId !== id),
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

export function setRoomKind(state: AppState, id: string, kind: string | null): AppState {
  return { ...state, rooms: state.rooms.map((r) => (r.id === id ? { ...r, kind } : r)) };
}

/** Une pièce ne se supprime que si elle n'a plus de tâche. */
export function deleteRoom(state: AppState, id: string): AppState {
  if (state.tasks.some((t) => t.roomId === id)) return state;
  return { ...state, rooms: state.rooms.filter((r) => r.id !== id) };
}

export function setPerson(state: AppState, id: PersonId, patch: { name?: string; fur?: Coat; acc?: Accessory; photo?: string | null; sound?: SoundId }): AppState {
  return { ...state, people: state.people.map((p) => (p.id === id ? { ...p, ...patch } : p)) };
}

/** Le chrono en cours d'une tâche, s'il y en a un. */
export const chronoOf = (state: AppState, taskId: string): Chrono | null => state.chronos.find((c) => c.taskId === taskId) ?? null;

export function startChrono(state: AppState, taskId: string, now: number, id = 'ch-' + uid()): AppState {
  if (chronoOf(state, taskId)) return state;
  return { ...state, chronos: [...state.chronos, { id, taskId, startedAt: now }] };
}

/** Arrête un chrono sans rien enregistrer. */
export function stopChrono(state: AppState, id: string): AppState {
  return { ...state, chronos: state.chronos.filter((c) => c.id !== id) };
}

/** Lance le chrono d'une tâche ponctuelle (pas encore dans la liste des tâches). */
export function startOneOffChrono(state: AppState, input: { name: string; roomId: string | null; hardness: number }, now: number, id = 'ch-' + uid()): AppState {
  const chrono: Chrono = { id, taskId: null, startedAt: now, oneOff: { name: input.name.trim() || 'Tâche ponctuelle', roomId: input.roomId, hardness: input.hardness } };
  return { ...state, chronos: [...state.chronos, chrono] };
}

/** Arrête le chrono de la tâche ponctuelle et l'enregistre comme faite, avec la durée mesurée. */
export function finishOneOffChrono(state: AppState, chronoId: string, by: PersonId[], today: ISODate, now: number): AppState {
  const c = state.chronos.find((x) => x.id === chronoId);
  if (!c?.oneOff) return state;
  const minutes = Math.max(1, Math.round((now - c.startedAt) / 60000));
  return { ...addOneOffDone(state, { name: c.oneOff.name, minutes, hardness: c.oneOff.hardness, roomId: c.oneOff.roomId }, by, today, now), chronos: state.chronos.filter((x) => x.id !== chronoId) };
}

/* ---------- Merci ---------- */

/** Dire merci pour une tâche faite (ou retirer son merci). */
export function toggleThanks(state: AppState, entryId: string, by: PersonId, now: number): AppState {
  return {
    ...state,
    log: state.log.map((e) => {
      if (e.id !== entryId) return e;
      const list = e.thanks ?? [];
      const thanks = list.includes(by) ? list.filter((p) => p !== by) : [...list, by];
      return { ...e, thanks, thankedAt: thanks.length ? now : null };
    }),
  };
}

/** Qui a dit merci (les anciennes données n'ont que la date). */
export const thanksOf = (e: LogEntry): PersonId[] => e.thanks ?? [];

/* ---------- Personnes ---------- */

const DEFAULT_CAP = 20;
const COAT_CYCLE: Coat[] = ['roux', 'blanc', 'noir', 'calico', 'siamois', 'gris', 'smoking', 'bleu', 'creme', 'ecaille', 'brun'];

export function addPerson(state: AppState, name: string, id: string = uid(), today?: ISODate): AppState {
  const n = name.trim();
  if (!n) return state;
  const fur = COAT_CYCLE[state.people.length % COAT_CYCLE.length];
  const caps = { ...copyCaps(state.caps), [id]: Array(7).fill(DEFAULT_CAP) };
  const weekCaps = today ? { ...state.weekCaps, [monday(today)]: copyCaps(caps) } : state.weekCaps;
  return { ...state, people: [...state.people, { id, name: n, fur }], caps, weekCaps };
}

/** Une personne quitte le foyer : son historique reste, elle sort de la répartition. */
/** Note sur la personne que cet appareil reçoit ses notifications, ou ne les reçoit plus : le foyer voit ainsi qui en a. */
export function setPushDevice(state: AppState, person: PersonId, device: string, on: boolean): AppState {
  const p = state.people.find((x) => x.id === person);
  if (!p || !device) return state;
  const list = p.pushDevices ?? [];
  if (list.includes(device) === on) return state;
  // Huit appareils au plus : les plus anciens (téléphone changé, app réinstallée) finissent par sortir de la liste
  const next = on ? [...list, device].slice(-8) : list.filter((d) => d !== device);
  return { ...state, people: state.people.map((x) => (x.id === person ? { ...x, pushDevices: next } : x)) };
}

export function removePerson(state: AppState, id: string, now: number): AppState {
  if (state.people.filter((p) => !p.left).length <= 1) return state;
  return {
    ...state,
    people: state.people.map((p) => (p.id === id ? { ...p, left: true } : p)),
    tasks: state.tasks.map((t) => (t.assign.kind === 'fixed' && t.assign.person === id ? { ...t, assign: { kind: 'auto' }, updatedAt: now } : t)),
    // Les dépenses récurrentes ne la comptent plus ; celles qu'elle payait attendent qu'on choisisse qui paie
    recurring: (state.recurring ?? []).map((r) => {
      if (!r.split.people.includes(id) && r.paidBy !== id) return r;
      const people = r.split.people.filter((p) => p !== id);
      const values = r.split.values ? Object.fromEntries(Object.entries(r.split.values).filter(([p]) => p !== id)) : undefined;
      return { ...r, split: { ...r.split, people, ...(values ? { values } : {}) }, ...(r.paidBy === id ? { paused: true } : {}) };
    }),
  };
}

export function setHome(state: AppState, patch: Partial<Home>): AppState {
  return { ...state, home: { ...state.home, ...patch } };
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

/** De retour plus tôt : les vacances (et chaque absence en cours) s'arrêtent la veille, le ménage reprend aujourd'hui. */
export function endHolidays(state: AppState, today: ISODate): AppState {
  return {
    ...state,
    absences: state.absences.flatMap((a) => (a.from > today || a.to < today ? [a] : a.from === today ? [] : [{ ...a, to: addDays(today, -1) }])),
  };
}

/* ---------- Échanges ---------- */

/** Propose à l'autre de prendre une tâche aujourd'hui. Remplace une proposition précédente. */
export function proposeSwap(state: AppState, taskId: string, date: ISODate, from: PersonId, to: PersonId, now: number): AppState {
  const swaps = state.swaps.filter((s) => !(s.taskId === taskId && s.date === date));
  return { ...state, swaps: [...swaps, { id: uid(), taskId, date, from, to, status: 'pending', at: now }] };
}

/**
 * Récupère pour soi une tâche prévue pour quelqu'un d'autre ce jour-là : pas besoin de son accord, c'est un coup
 * de main. L'échange est noté comme accepté, ce qui la passe dans sa liste et prévient l'autre (« Hugo prend … »).
 */
export function takeTask(state: AppState, taskId: string, date: ISODate, from: PersonId, me: PersonId, now: number): AppState {
  if (from === me) return state;
  const swaps = state.swaps.filter((s) => !(s.taskId === taskId && s.date === date));
  return { ...state, swaps: [...swaps, { id: uid(), taskId, date, from, to: me, status: 'accepted', at: now }] };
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

export function setSpread(state: AppState, on: boolean): AppState {
  return { ...state, rules: { ...state.rules, spread: on } };
}

export function setKeepLate(state: AppState, on: boolean): AppState {
  return { ...state, rules: { ...state.rules, keepLate: on } };
}

/**
 * Choisit la pièce prioritaire (null : tout l'appartement ; undefined : aucune). Ses tâches prennent d'office celles
 * du même groupe et du même nom dans les autres pièces ; le reste se choisit dans chaque tâche.
 */
export function setPriorityRoom(state: AppState, roomId: string | null | undefined, now: number): AppState {
  const { priorityRoom: _old, ...rules } = state.rules;
  const next: AppState = { ...state, rules: roomId === undefined ? { ...rules, priorityRoom: null } : roomId === null ? rules : { ...rules, priorityRoom: roomId } };
  if (roomId === undefined) return next;
  return {
    ...next,
    tasks: next.tasks.map((t) => {
      if (t.roomId !== roomId) return t;
      const more = twinsOf(next, t).filter((x) => !t.covers.includes(x));
      return more.length ? { ...t, covers: [...t.covers, ...more], updatedAt: now } : t;
    }),
  };
}

export function setMaxPerDay(state: AppState, max: number | null): AppState {
  return { ...state, rules: { ...state.rules, maxPerDay: max === null ? null : Math.max(1, Math.round(max)) } };
}

/* ---------- Import depuis une autre app ---------- */

/** Fichier d'import : les pièces et tâches d'un foyer, et la date de dernière fois de chaque tâche. */
export interface ImportFile {
  kind: 'menage-import';
  version: 1;
  home?: { name?: string };
  rooms: Room[];
  groups?: string[];
  tasks: Task[];
  history: { taskId: string; date: ISODate }[];
}

export const isImportFile = (x: unknown): x is ImportFile => {
  const f = x as ImportFile | null;
  return !!f && f.kind === 'menage-import' && Array.isArray(f.rooms) && Array.isArray(f.tasks) && Array.isArray(f.history);
};

/**
 * Remplace les pièces et les tâches par celles du fichier. Les personnes, leurs avatars,
 * les capacités et l'historique déjà là sont gardés ; les dates de dernière fois du fichier
 * s'ajoutent à l'historique, sans points et sans personne.
 */
export function mergeImport(state: AppState, file: ImportFile, now: number): AppState {
  const ids = new Set(state.people.filter((p) => !p.left).map((p) => p.id));
  const tasks = file.tasks.map((t) => {
    const never = (Array.isArray(t.never) ? t.never : t.never ? [t.never] : []).filter((p) => ids.has(p));
    const assign: Assign = t.assign.kind === 'fixed' && !ids.has(t.assign.person) ? { kind: 'auto' } : t.assign;
    const animals = (t.animals ?? []).filter((a) => state.animals.some((x) => x.id === a));
    return { ...t, assign, never: never.length ? never : null, animals: animals.length ? animals : null, updatedAt: now };
  });
  const known = new Set(tasks.map((t) => t.id));
  const imported: LogEntry[] = file.history
    .filter((h) => known.has(h.taskId))
    .map((h, i) => {
      const t = tasks.find((x) => x.id === h.taskId)!;
      return { id: 'import-' + h.taskId + '-' + h.date, taskId: h.taskId, name: t.name, roomId: t.roomId, date: h.date, at: now - 1000 + i, by: [], points: 0, minutes: null, oneOff: false, coveredBy: null, imported: true };
    });
  const groups = [...new Set([...(file.groups ?? []), ...state.groups])];
  const merged: AppState = {
    ...state,
    home: file.home?.name ? { ...state.home, name: file.home.name } : state.home,
    rooms: file.rooms,
    tasks,
    groups,
    log: [...state.log.filter((e) => !e.imported), ...imported],
    swaps: [],
    chronos: [],
  };
  return autoLink(merged, state.animals.map((a) => a.id), now);
}

/* ---------- État de départ ---------- */

export function emptyState(today: ISODate, people: { id: string; name: string }[] = [{ id: 'p1', name: 'Moi' }], home: Home = { name: 'Mon foyer', kind: 'seul' }): AppState {
  const caps: Caps = Object.fromEntries(people.map((p) => [p.id, Array(7).fill(DEFAULT_CAP)]));
  return {
    version: 1,
    createdOn: today,
    home,
    people: people.map((p, i) => ({ id: p.id, name: p.name, fur: COAT_CYCLE[i % COAT_CYCLE.length] })),
    rooms: [],
    tasks: [],
    log: [],
    caps,
    weekCaps: { [monday(today)]: copyCaps(caps) },
    chronos: [],
    absences: [],
    swaps: [],
    groups: [],
    rules: { maxPerDay: null },
    animals: [],
    shop: [],
    catSections: [],
    catItems: [],
    shopPrefs: { favCount: 10 },
    wishes: [],
    notes: [],
    expenses: [],
    health: [],
    incomes: [],
    taxes: [],
    recurring: [],
    photos: [],
    tags: [],
    finance: { currency: 'EUR' },
  };
}

/* ---------- Animaux ---------- */

export type Pet = Species;

const ANIMAL_WORDS: Record<Species, RegExp> = {
  chat: /\b(chats?|chatons?|minettes?|chatchats?|liti[eè]res?|fontaine|arbre à chat|griffoir|croquettes|p[aâ]t[ée]e)\b/i,
  chien: /\b(chiens?|chiots?|promener|promenade|balade|gamelle|croquettes)\b/i,
  lapin: /\b(lapins?|lapines?|clapier|foin)\b/i,
  rongeur: /\b(hamsters?|cochons? d'inde|rongeurs?|gerbilles?|souris|rats?|chinchillas?|foin)\b/i,
  oiseau: /\b(oiseaux?|perruches?|perroquets?|canaris?|voli[eè]re|mangeoires?|graines)\b/i,
  tortue: /\b(tortues?|terrarium)\b/i,
};

/** La tâche parle-t-elle de ce genre d'animal (repas, litière, promenade...) ? */
export const aboutSpecies = (name: string, species: Species): boolean => ANIMAL_WORDS[species].test(name);

/** Relie à ces animaux les tâches qui parlent de leur espèce (« Nourrir les chats » va à tous les chats). */
export function autoLink(state: AppState, animalIds: string[], now: number): AppState {
  const animals = state.animals.filter((a) => animalIds.includes(a.id));
  if (!animals.length) return state;
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      const already = t.animals ?? [];
      const add = animals.filter((a) => !already.includes(a.id) && aboutSpecies(t.name, a.species)).map((a) => a.id);
      if (!add.length) return t;
      return { ...t, animals: [...already, ...add], updatedAt: now };
    }),
  };
}

const ANIMAL_COATS: Coat[] = ['gris', 'roux', 'noir', 'calico', 'blanc', 'siamois', 'smoking', 'ecaille'];

export function addAnimal(state: AppState, input: Partial<Animal> & { name: string; species: Species }, now: number, id = uid()): AppState {
  const animal: Animal = { fur: ANIMAL_COATS[state.animals.length % ANIMAL_COATS.length], ...input, id, name: input.name.trim() || (input.species === 'chien' ? 'Le chien' : 'Le chat') };
  return autoLink({ ...state, animals: [...state.animals, animal] }, [id], now);
}

export function updateAnimal(state: AppState, id: string, patch: Partial<Omit<Animal, 'id'>>): AppState {
  return { ...state, animals: state.animals.map((a) => (a.id === id ? { ...a, ...patch } : a)) };
}

export function removeAnimal(state: AppState, id: string, now: number): AppState {
  return {
    ...state,
    animals: state.animals.filter((a) => a.id !== id),
    health: (state.health ?? []).filter((h) => h.animal !== id),
    tasks: state.tasks.map((t) => {
      if (!t.animals?.includes(id)) return t;
      const rest = t.animals.filter((x) => x !== id);
      return { ...t, animals: rest.length ? rest : null, updatedAt: now };
    }),
  };
}

/** Relie ou détache une tâche d'un animal. */
export function linkAnimal(state: AppState, taskId: string, animalId: string, on: boolean, now: number): AppState {
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      if (t.id !== taskId) return t;
      const cur = t.animals ?? [];
      const next = on ? (cur.includes(animalId) ? cur : [...cur, animalId]) : cur.filter((x) => x !== animalId);
      return { ...t, animals: next.length ? next : null, updatedAt: now };
    }),
  };
}

export interface SetupInput {
  kind: HomeKind;
  name: string;
  people: string[];
  pets: Pet[];
  /** Prénoms des animaux, s'ils ont été donnés. */
  animals?: { name: string; species: Species }[];
  /** Pièces et tâches de départ, ou un foyer vide. */
  examples: boolean;
}

export const HOME_KINDS: { id: HomeKind; label: string; hint: string }[] = [
  { id: 'seul', label: 'Seul', hint: 'Votre ménage, à votre rythme' },
  { id: 'couple', label: 'En couple', hint: 'Deux personnes qui se répartissent tout' },
  { id: 'coloc', label: 'Colocation', hint: 'Parties communes, chacun son tour' },
  { id: 'famille', label: 'Famille', hint: 'Adultes et enfants, avec ou sans compte' },
];

/** Crée un foyer à partir des réponses de l'écran d'accueil. */
export function setupState(today: ISODate, input: SetupInput): AppState {
  const names = input.people.map((n) => n.trim()).filter(Boolean);
  const people = (names.length ? names : ['Moi']).map((name, i) => ({ id: 'p' + (i + 1), name }));
  const base = emptyState(today, people, { name: input.name.trim() || 'Mon foyer', kind: input.kind });
  const withAnimals = (s: AppState): AppState => {
    let out = s;
    (input.animals ?? []).filter((a) => a.name.trim()).forEach((a, i) => { out = addAnimal(out, a, 0, 'a' + (i + 1)); });
    return out;
  };
  if (!input.examples) return withAnimals(base);
  const k = input.kind;
  const roomNames = ['Cuisine', 'Salon', 'Salle de bain', 'WC', 'Entrée'];
  if (k === 'seul' || k === 'couple') roomNames.splice(2, 0, 'Chambre');
  if (k === 'famille') roomNames.splice(2, 0, 'Chambre des parents', 'Chambre des enfants');
  if (k === 'coloc') roomNames.push('Couloir');
  const rooms = roomNames.map((name, i) => ({ id: 'room-' + i, name }));
  const room = (name: string) => rooms.find((r) => r.name === name)?.id ?? null;
  const bedroom = room('Chambre') ?? room('Chambre des parents');
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  const auto: Assign = { kind: 'auto' };
  // En colocation, les grosses tâches tournent ; en couple, elles alternent ; sinon, l'app répartit
  const turn: Assign = k === 'coloc' || k === 'couple' ? { kind: 'alternate' } : auto;
  const t = (
    id: string, name: string, roomId: string | null, group: string, minutes: number, hardness: number,
    cycle: Cycle, assign: Assign, startIn = 0, time: string | null = null, covers: string[] = [],
  ): Task => ({ id, name, roomId, group, minutes, hardness, cycle, time, assign, covers, measures: [], startOn: addDays(today, startIn), updatedAt: 0 });
  const tasks: Task[] = [
    t('t-vaisselle', 'Vaisselle', room('Cuisine'), 'Cuisine', 15, 3, { kind: 'weekdays', days: everyDay }, auto, 0),
    t('t-poubelle', 'Sortir la poubelle', room('Cuisine'), 'Cuisine', 5, 2, { kind: 'interval', every: 3 }, auto, 1),
    t('t-aspirateur', 'Aspirateur', room('Salon'), 'Sols', 15, 3, { kind: 'interval', every: 7 }, auto, 3),
    t('t-sdb', 'Nettoyer la salle de bain', room('Salle de bain'), 'Nettoyage', 30, 5, { kind: 'interval', every: 7 }, turn, 1),
    t('t-wc', 'Nettoyer les WC', room('WC'), 'Nettoyage', 10, 5, { kind: 'interval', every: 7 }, turn, 4),
    t('t-lessive', 'Lancer une lessive', room('Salle de bain'), 'Linge', 10, 2, { kind: 'interval', every: k === 'famille' ? 2 : 4 }, auto, 2),
  ];
  if (bedroom) {
    tasks.push(
      t('t-balai-chambre', 'Balai, chambre', bedroom, 'Sols', 8, 2, { kind: 'interval', every: 3 }, auto, 0),
      t('t-draps', 'Changer les draps', bedroom, 'Linge', 15, 3, { kind: 'interval', every: 14 }, auto, 5),
    );
  }
  tasks.push(t('t-balai-global', 'Balai, tout le logement', null, 'Sols', 25, 3, { kind: 'interval', every: 7 }, turn, 2, null, bedroom ? ['t-balai-chambre'] : []));
  if (k === 'coloc') {
    tasks.push(
      t('t-frigo', 'Nettoyer le frigo', room('Cuisine'), 'Cuisine', 20, 4, { kind: 'interval', every: 14 }, turn, 6),
      t('t-recyclage', 'Sortir le recyclage', room('Cuisine'), 'Cuisine', 5, 2, { kind: 'interval', every: 7 }, turn, 3),
    );
  }
  if (k === 'famille') {
    tasks.push(t('t-chambre-enfants', 'Ranger la chambre des enfants', room('Chambre des enfants'), 'Rangement', 15, 3, { kind: 'interval', every: 2 }, auto, 1));
  }
  if (input.pets.includes('chat')) {
    tasks.push(
      t('t-chats-matin', 'Nourrir les chats (matin)', room('Cuisine'), 'Animaux', 3, 1, { kind: 'weekdays', days: everyDay }, auto, 0, '08:00'),
      t('t-chats-soir', 'Nourrir les chats (soir)', room('Cuisine'), 'Animaux', 3, 1, { kind: 'weekdays', days: everyDay }, auto, 0, '19:00'),
      t('t-litiere', 'Litière des chats', room('Entrée'), 'Animaux', 5, 4, { kind: 'interval', every: 2 }, turn, 0),
    );
  }
  if (input.pets.includes('chien')) {
    tasks.push(
      t('t-chien-matin', 'Promener le chien (matin)', null, 'Animaux', 30, 2, { kind: 'weekdays', days: everyDay }, auto, 0, '08:30'),
      t('t-chien-soir', 'Promener le chien (soir)', null, 'Animaux', 30, 2, { kind: 'weekdays', days: everyDay }, auto, 0, '19:30'),
      t('t-chien-repas', 'Nourrir le chien', room('Cuisine'), 'Animaux', 3, 1, { kind: 'weekdays', days: everyDay }, auto, 0, '18:30'),
    );
  }
  return withAnimals({ ...base, rooms, tasks });
}

/** Exemple de départ utilisé par les tests : un couple avec des chats. */
export function seedState(today: ISODate): AppState {
  return setupState(today, { kind: 'couple', name: 'Notre foyer', people: ['Hugo', 'Jennifer'], pets: ['chat'], examples: true });
}

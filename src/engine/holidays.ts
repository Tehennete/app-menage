/*
 * Les vacances de tout le foyer : qui reste, qui passe, et la liste à envoyer à la personne qui passe.
 * Le calcul des échéances (`dueWith`) est dans engine.ts.
 */
import type { Absence, AppState, AwayMode, ISODate, Task } from './types';
import { HOUSEHOLD, type Holiday, type LogIndex, dueWith, entriesOn, holidayMode, holidaysOf, indexLog, isPaused, lastEntry, nextDue } from './engine';
import { awayModeOf, isTrash } from './awayMode';
import { addDays, diffDays, formatShort, weekday } from './dates';
import { uid } from './actions';

export const holidayOn = (state: AppState, date: ISODate): Holiday | null => holidaysOf(state).find((h) => h.from <= date && date <= h.to) ?? null;

export type HolidayPatch = Pick<Absence, 'stay' | 'visit' | 'note'>;

/** Règle les vacances qui couvrent cette date. Deux absences séparées deviennent, en plus, celle de tout le foyer. */
export function setHoliday(state: AppState, date: ISODate, patch: HolidayPatch): AppState {
  const h = holidayOn(state, date);
  if (!h) return state;
  const mine = (a: Absence) => a.person === HOUSEHOLD && a.from <= h.to && a.to >= h.from;
  if (state.absences.some(mine)) return { ...state, absences: state.absences.map((a) => (mine(a) ? { ...a, ...patch } : a)) };
  return { ...state, absences: [...state.absences, { id: uid(), person: HOUSEHOLD, from: h.from, to: h.to, ...patch }] };
}

/** Son réglage dépend des animaux : on garde ce lien quand on change le reste. */
const tiedToPets = (t: Task) => awayModeOf(t).startsWith('pets-');

/** Met une tâche sur la liste de qui passe, ou l'en retire ; le choix reste pour les prochaines vacances. */
export function setOnVisitList(state: AppState, h: Holiday, taskId: string, on: boolean, now: number): AppState {
  return {
    ...state,
    tasks: state.tasks.map((t) => {
      if (t.id !== taskId) return t;
      const away: AwayMode = on ? (tiedToPets(t) && holidayMode({ ...t, away: 'pets-do' }, h) === 'do' ? 'pets-do' : 'do') : tiedToPets(t) ? 'pets-grow' : 'grow';
      return { ...t, away, updatedAt: now };
    }),
  };
}

export interface VisitTask {
  task: Task;
  dates: ISODate[];
  daily: boolean;
}

const DAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

/** Ce qu'il y a à faire pour la personne qui passe, avec les jours, à partir d'aujourd'hui si le voyage a commencé. */
export function visitTasks(state: AppState, h: Holiday, today: ISODate, idx: LogIndex = indexLog(state.log)): VisitTask[] {
  const from = today > h.from ? today : h.from;
  const out: VisitTask[] = [];
  for (const task of state.tasks) {
    if (task.cycle.kind === 'after' || task.cycle.kind === 'ondemand' || holidayMode(task, h) !== 'do') continue;
    const last = lastEntry(idx, task.id, today)?.date ?? null;
    let d = dueWith(state, task, last, addDays(h.from, -1));
    // Commencé il y a quelques jours : on garde le rythme, sans remonter avant aujourd'hui
    if (d && d < h.from) d = h.from;
    const dates: ISODate[] = [];
    for (let i = 0; d && d <= h.to && i < 400; i++) {
      if (d >= from && !isPaused(task, d)) dates.push(d);
      const n = nextDue(task, d);
      d = n && n > d ? n : null;
    }
    // Ajoutée à la main mais pas prévue ces jours-là : elle reste sur la liste, « si besoin »
    if (dates.length || task.away === 'do') out.push({ task, dates, daily: dates.length > 1 && dates.length === diffDays(h.to, from) + 1 });
  }
  return out.sort((a, b) => b.dates.length - a.dates.length || (a.task.time ?? '99').localeCompare(b.task.time ?? '99') || a.task.name.localeCompare(b.task.name));
}

export const whenText = (v: VisitTask): string => (!v.dates.length ? 'si besoin' : v.daily ? 'chaque jour' : v.dates.map((d) => `${DAYS[weekday(d)]} ${formatShort(d)}`).join(', '));

/** Le message à envoyer. */
export function visitText(state: AppState, h: Holiday, today: ISODate): string {
  const list = visitTasks(state, h, today);
  const pets = state.animals.filter((a) => h.stay.includes(a.id)).map((a) => a.name);
  const lines = [
    `Merci de passer chez nous (${state.home.name}) ! On est absents ${h.from === h.to ? `le ${formatShort(h.from)}` : `du ${formatShort(h.from)} au ${formatShort(h.to)}`}.`,
  ];
  if (pets.length) lines.push(`À la maison : ${pets.length > 1 ? pets.slice(0, -1).join(', ') + ' et ' + pets[pets.length - 1] : pets[0]}.`);
  if (list.length) {
    lines.push('', 'À faire :');
    for (const v of list) {
      const room = v.task.roomId ? state.rooms.find((r) => r.id === v.task.roomId)?.name : null;
      lines.push(`• ${v.task.name}${room ? ` (${room})` : ''} : ${whenText(v)}${v.task.time ? `, vers ${v.task.time.replace(/^0/, '').replace(':', 'h').replace(/h00$/, 'h')}` : ''}`);
    }
  }
  if (h.note.trim()) lines.push('', h.note.trim());
  return lines.join('\n');
}

/** La veille du départ : les poubelles, et les plantes que personne n'arrosera. */
export function beforeLeaving(state: AppState, today: ISODate, idx: LogIndex = indexLog(state.log)): Task[] {
  const h = holidayOn(state, addDays(today, 1));
  if (!h || h.from !== addDays(today, 1)) return [];
  return state.tasks.filter((t) => {
    if (t.cycle.kind !== 'interval' && t.cycle.kind !== 'weekdays') return false;
    if (isPaused(t, today) || entriesOn(idx, t.id, today).length) return false;
    return isTrash(t) || (awayModeOf(t) === 'do' && !h.visit);
  });
}

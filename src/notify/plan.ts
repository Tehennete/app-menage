/*
 * Rappels : ce qu'il faut envoyer à une personne à un instant donné.
 * Code pur, partagé entre l'app (réglages) et la fonction serveur qui envoie les notifications.
 */
import type { AppState, ISODate, PersonId } from '../engine/types';
import { type PlanRow, cycleShort, dayPlan } from '../engine/engine';
import { reminderLabel, reminders } from '../engine/health';
import { unreadNotes } from '../engine/together';
import { addDays } from '../engine/dates';
import { incomeReminderOf, monthOf, reminderDay, reminderMonth } from '../engine/share';

export interface NotifyPrefs {
  /** Résumé du jour, le matin. */
  morning: boolean;
  morningAt: string;
  /** Tâches à heure fixe (repas des animaux...), à l'heure dite. */
  fixed: boolean;
  /** Résumé du soir : ce qui reste aujourd'hui, ce qui attend demain, les mots non lus. */
  evening: boolean;
  eveningAt: string;
}

export const DEFAULT_PREFS: NotifyPrefs = { morning: true, morningAt: '08:30', fixed: true, evening: false, eveningAt: '20:30' };

export interface Note {
  /** Identifiant du rappel dans la journée, pour ne jamais l'envoyer deux fois. */
  tag: string;
  title: string;
  body: string;
}

/** Fenêtres d'envoi : un rappel en retard (serveur en pause) part encore un moment, puis plus du tout. */
const SUMMARY_WINDOW = 180;
const FIXED_WINDOW = 90;

const minutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};
const inWindow = (clock: string, from: string, span: number): boolean => {
  const d = minutes(clock) - minutes(from);
  return d >= 0 && d < span;
};
const hourText = (t: string) => t.replace(/^0/, '').replace(':', 'h');

const listText = (rows: PlanRow[], max = 4): string => {
  const names = rows.map((r) => r.task.name);
  if (names.length <= max) return names.length > 1 ? names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1] : names.join('');
  return names.slice(0, max).join(', ') + ` et ${names.length - max} autre${names.length - max > 1 ? 's' : ''}`;
};
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** Date et heure locales (« 2026-12-10 », « 08:05 ») dans un fuseau horaire. */
export function localNow(at: Date, timeZone: string): { today: ISODate; clock: string } {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
  } catch {
    return localNow(at, 'Europe/Paris');
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return { today: `${get('year')}-${get('month')}-${get('day')}`, clock: `${get('hour')}:${get('minute')}` };
}

/** Les rappels à envoyer maintenant à cette personne (hors ceux déjà envoyés aujourd'hui). */
export function notesFor(state: AppState, person: PersonId, prefs: NotifyPrefs, today: ISODate, clock: string, sent: Set<string>): Note[] {
  const me = state.people.find((p) => p.id === person && !p.left);
  if (!me) return [];
  const plan = dayPlan(state, today);
  const mine = plan.rows.filter((r) => r.assigned === person);
  const open = mine.filter((r) => !r.done);
  const notes: Note[] = [];
  const add = (n: Note) => {
    if (!sent.has(n.tag)) notes.push(n);
  };

  if (prefs.morning && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW) && open.length) {
    const pts = Math.round(open.reduce((a, r) => a + r.points, 0));
    add({ tag: 'matin', title: `${me.name}, ${plural(open.length, 'tâche')} aujourd'hui (${pts} pts)`, body: listText(open) });
  }
  if (prefs.fixed) {
    for (const r of open) {
      if (r.task.time && inWindow(clock, r.task.time, FIXED_WINDOW)) {
        add({ tag: 'heure:' + r.task.id, title: `${r.task.name} · ${hourText(r.task.time)}`, body: r.late > 0 ? 'En retard, à faire dès que possible.' : "C'est l'heure !" });
      } else if (r.task.cycle.kind === 'after' && r.at && inWindow(clock, r.at, FIXED_WINDOW)) {
        // À la suite d'une autre tâche (étendre le linge 1 h 30 après la machine) : un rappel par déclenchement
        const why = cycleShort(r.task.cycle, state.tasks);
        add({ tag: `suite:${r.task.id}:${r.at}`, title: `${r.task.name} · ${hourText(r.at)}`, body: `C'est le moment : ${why}.` });
      }
    }
  }
  // Santé des animaux : une semaine avant, le jour même, puis chaque semaine de retard, avec le résumé du matin
  if (prefs.morning && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW)) {
    for (const r of reminders(state, today)) {
      const step = r.days === 7 ? 'j-7' : r.days === 0 ? 'j0' : r.days < 0 && -r.days % 7 === 0 ? 'retard' + -r.days : null;
      if (!step) continue;
      const pet = state.animals.find((a) => a.id === r.entry.animal);
      if (!pet) continue;
      const when = r.days === 7 ? 'dans une semaine' : r.days === 0 ? "c'est aujourd'hui" : `en retard de ${-r.days} jours`;
      add({ tag: `sante:${r.entry.id}:${step}`, title: `${pet.name} : ${reminderLabel(r.entry)}`, body: `Rappel ${when}.` });
    }
  }
  // Le jour du rappel « revenus » (répartition des dépenses selon les revenus), à l'heure du résumé du matin
  const rem = incomeReminderOf(state);
  if (rem && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW) && reminderMonth(rem, monthOf(today)) && reminderDay(rem, monthOf(today)) === today) {
    add({ tag: 'revenus', title: `${me.name}, revenus à mettre à jour`, body: 'C’est le jour : saisissez vos revenus (ou dites que rien n’a changé), la répartition des dépenses suivra.' });
  }
  if (prefs.evening && inWindow(clock, prefs.eveningAt, SUMMARY_WINDOW)) {
    const n = eveningSummary(state, person, today, open);
    if (n) add(n);
  }
  return notes;
}

/**
 * Le résumé du soir : ce qui reste aujourd'hui, ce qui attend demain (tâches et soins des animaux)
 * et les mots non lus. Rien à dire : pas de notification.
 */
export function eveningSummary(state: AppState, person: PersonId, today: ISODate, open: PlanRow[]): Note | null {
  const me = state.people.find((p) => p.id === person);
  if (!me) return null;
  const tomorrow = addDays(today, 1);
  // Demain : ce qui est prévu pour soi (les tâches de chaque jour reviennent, c'est normal)
  const next = dayPlan(state, tomorrow).rows.filter((r) => r.assigned === person && !r.done);
  const care = reminders(state, tomorrow).filter((r) => r.days === 0);
  const unread = unreadNotes(state, person);
  const lines: string[] = [];
  if (open.length) lines.push(`Il reste aujourd'hui : ${listText(open)}.`);
  if (next.length) {
    const pts = Math.round(next.reduce((a, r) => a + r.points, 0));
    lines.push(`Demain, ${plural(next.length, 'tâche')} (${pts} pts) : ${listText(next)}.`);
  }
  for (const r of care.slice(0, 2)) {
    const pet = state.animals.find((a) => a.id === r.entry.animal);
    if (pet) lines.push(`Demain pour ${pet.name} : ${reminderLabel(r.entry)}.`);
  }
  if (unread.length) {
    const from = [...new Set(unread.map((n) => state.people.find((p) => p.id === n.from)?.name).filter(Boolean))];
    lines.push(`${plural(unread.length, 'mot')} non lu${unread.length > 1 ? 's' : ''}${from.length ? ' de ' + from.join(' et ') : ''}.`);
  }
  if (!lines.length) return null;
  const title = !open.length && !unread.length && next.length ? `${me.name}, demain` : `${me.name}, le résumé du soir`;
  return { tag: 'soir', title, body: lines.join('\n') };
}

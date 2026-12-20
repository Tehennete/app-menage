/*
 * Rappels : ce qu'il faut envoyer à une personne à un instant donné.
 * Code pur, partagé entre l'app (réglages) et la fonction serveur qui envoie les notifications.
 */
import type { AppState, ISODate, PersonId } from '../engine/types';
import { type PlanRow, cycleShort, dayPlan } from '../engine/engine';
import { thanksOf } from '../engine/actions';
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
  /** Soins des animaux (vaccin, vermifuge...) : une semaine avant, le jour même, puis en retard. À l'heure du matin. */
  care: boolean;
  /** Le jour où les revenus sont à mettre à jour. À l'heure du matin. */
  income: boolean;
  /** Entre nous, dès que ça arrive : un petit mot laissé, une tâche proposée (ou la réponse), un merci. */
  notes: boolean;
  swaps: boolean;
  thanks: boolean;
}

export const DEFAULT_PREFS: NotifyPrefs = {
  morning: true, morningAt: '08:30', fixed: true, evening: false, eveningAt: '20:30',
  care: true, income: true, notes: true, swaps: true, thanks: true,
};

/**
 * Des préférences complètes à partir de ce qu'un appareil a enregistré, peut-être avec une ancienne version :
 * les soins des animaux suivaient alors le résumé du matin, et ce qui est nouveau est allumé.
 */
export function fullPrefs(saved: Partial<NotifyPrefs> | null | undefined): NotifyPrefs {
  const p = saved && typeof saved === 'object' ? saved : {};
  const base = { ...DEFAULT_PREFS, ...p };
  return { ...base, care: p.care ?? base.morning };
}

export interface Note {
  /** Identifiant du rappel, pour ne jamais l'envoyer deux fois. */
  tag: string;
  title: string;
  body: string;
  /** D'autres identifiants que cette notification règle aussi (plusieurs mercis annoncés en une fois). */
  covers?: string[];
}

/**
 * Ce qui se passe entre nous (mot, tâche proposée, merci) porte l'identifiant de la chose elle-même :
 * le serveur s'en souvient d'un jour sur l'autre, pour qu'un mot laissé à 23 h 55 ne sonne pas deux fois.
 */
export const isEventTag = (tag: string): boolean => /^(mot|echange|reponse|merci):/.test(tag);
/** Passé ce délai, ce qui n'a pas pu être annoncé ne l'est plus (serveur en panne, appareil abonné après coup). */
const EVENT_FRESH_MS = 12 * 3_600_000;
/** Les mercis d'une même demi-heure sont annoncés ensemble. */
const THANKS_FRESH_MS = 30 * 60_000;

/** Fenêtres d'envoi : un rappel en retard (serveur en pause) part encore un moment, puis plus du tout. */
const SUMMARY_WINDOW = 180;
const FIXED_WINDOW = 90;
/** Une suite pas encore cochée est rappelée une seconde fois, tant de minutes après son heure. */
export const CHAIN_NUDGE = 30;

/**
 * À qui rappeler une suite déclenchée : à la personne à qui elle revient. Si celle-ci n'a aucun appareil abonné,
 * la personne qui a fait la tâche d'avant est prévenue aussi : quelqu'un doit savoir que le linge attend.
 */
export function chainRecipients(state: AppState, row: PlanRow): PersonId[] {
  const reachable = (p: PersonId) => (state.people.find((x) => x.id === p && !x.left)?.pushDevices ?? []).length > 0;
  if (reachable(row.assigned)) return [row.assigned];
  return [row.assigned, ...(row.chainBy ?? []).filter((p) => p !== row.assigned && reachable(p))];
}

const minutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
};
const inWindow = (clock: string, from: string, span: number): boolean => {
  const d = minutes(clock) - minutes(from);
  return d >= 0 && d < span;
};
const hourText = (t: string) => t.replace(/^0/, '').replace(':', 'h');
/** Une heure plus tard dans la même journée (« 15:30 » + 30 → « 16:00 »), ou null si elle passe minuit. */
const plusMinutes = (hhmm: string, n: number): string | null => {
  const total = minutes(hhmm) + n;
  return total >= 1440 ? null : `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
};

const listText = (rows: PlanRow[], max = 4): string => {
  const names = rows.map((r) => r.task.name);
  if (names.length <= max) return names.length > 1 ? names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1] : names.join('');
  return names.slice(0, max).join(', ') + ` et ${names.length - max} autre${names.length - max > 1 ? 's' : ''}`;
};
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;
const quoted = (names: string[]): string => {
  const q = names.map((n) => `« ${n} »`);
  return q.length > 3 ? `${q.slice(0, 3).join(', ')} et ${plural(q.length - 3, 'autre')}` : q.length > 1 ? `${q.slice(0, -1).join(', ')} et ${q[q.length - 1]}` : q.join('');
};
/** Un texte sur une ligne, coupé proprement s'il est long. */
const clip = (text: string, max: number): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
};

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

/**
 * Les rappels à envoyer maintenant à cette personne. `sent` : ce qui est déjà parti aujourd'hui, et les
 * annonces « entre nous » parties hier ; `nowMs` : l'instant présent, pour savoir ce qui vient d'arriver.
 */
export function notesFor(state: AppState, person: PersonId, prefs: NotifyPrefs, today: ISODate, clock: string, sent: Set<string>, nowMs: number = Date.now()): Note[] {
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
      }
    }
    // À la suite d'une autre tâche (étendre le linge 1 h 30 après la machine) : un rappel par déclenchement,
    // puis une relance si elle n'est toujours pas cochée. Ce sont des tâches qu'on ne peut pas laisser passer.
    for (const r of plan.rows) {
      if (r.done || r.task.cycle.kind !== 'after' || !r.at || !chainRecipients(state, r).includes(person)) continue;
      const why = cycleShort(r.task.cycle, state.tasks);
      const first = `suite:${r.task.id}:${r.at}`;
      const forOther = r.assigned === person ? '' : ` Pour ${state.people.find((p) => p.id === r.assigned)?.name ?? "quelqu'un d'autre"}, qui n'a pas activé les notifications.`;
      const again = plusMinutes(r.at, CHAIN_NUDGE);
      if (inWindow(clock, r.at, FIXED_WINDOW) && !sent.has(first)) {
        notes.push({ tag: first, title: `${r.task.name} · ${hourText(r.at)}`, body: `C'est le moment : ${why}.${forOther}` });
      } else if (again && sent.has(first) && inWindow(clock, again, FIXED_WINDOW)) {
        add({ tag: `relance:${r.task.id}:${r.at}`, title: `${r.task.name} · toujours à faire`, body: `Prévue à ${hourText(r.at)}, ${why}.${forOther}` });
      }
    }
  }
  // Santé des animaux : une semaine avant, le jour même, puis chaque semaine de retard, à l'heure du matin
  if (prefs.care && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW)) {
    for (const r of reminders(state, today)) {
      const step = r.days === 7 ? 'j-7' : r.days === 0 ? 'j0' : r.days < 0 && -r.days % 7 === 0 ? 'retard' + -r.days : null;
      if (!step) continue;
      const pet = state.animals.find((a) => a.id === r.entry.animal);
      if (!pet) continue;
      const when = r.days === 7 ? 'dans une semaine' : r.days === 0 ? "c'est aujourd'hui" : `en retard de ${-r.days} jours`;
      add({ tag: `sante:${r.entry.id}:${step}`, title: `${pet.name} : ${reminderLabel(r.entry)}`, body: `Rappel ${when}.` });
    }
  }
  // Le jour du rappel « revenus » (répartition des dépenses selon les revenus), à l'heure du matin
  const rem = incomeReminderOf(state);
  if (prefs.income && rem && inWindow(clock, prefs.morningAt, SUMMARY_WINDOW) && reminderMonth(rem, monthOf(today)) && reminderDay(rem, monthOf(today)) === today) {
    add({ tag: 'revenus', title: `${me.name}, revenus à mettre à jour`, body: 'C’est le jour : saisissez vos revenus (ou dites que rien n’a changé), la répartition des dépenses suivra.' });
  }
  if (prefs.evening && inWindow(clock, prefs.eveningAt, SUMMARY_WINDOW)) {
    const n = eveningSummary(state, person, today, open);
    if (n) add(n);
  }
  for (const n of eventNotes(state, person, prefs, today, nowMs, sent)) add(n);
  return notes;
}

/**
 * Ce qui vient de se passer entre nous : un mot laissé pour moi, une tâche qu'on me propose (ou la réponse
 * à ma proposition), un merci. Annoncé dès que possible, tant que c'est récent et que ça compte encore.
 */
export function eventNotes(state: AppState, person: PersonId, prefs: NotifyPrefs, today: ISODate, nowMs: number, sent: Set<string>): Note[] {
  const out: Note[] = [];
  const nameOf = (id: PersonId) => state.people.find((p) => p.id === id)?.name ?? "Quelqu'un";
  // Une horloge d'appareil en avance ne doit pas faire taire l'annonce : seul le trop vieux est écarté
  const fresh = (at: number, span = EVENT_FRESH_MS) => nowMs - at < span;

  if (prefs.notes) {
    for (const n of unreadNotes(state, person)) {
      if (fresh(n.at)) out.push({ tag: 'mot:' + n.id, title: `${nameOf(n.from)} vous a laissé un mot`, body: clip(n.text, 160) });
    }
  }
  if (prefs.swaps) {
    for (const s of state.swaps) {
      const task = state.tasks.find((t) => t.id === s.taskId);
      if (!task || s.date < today || !fresh(s.at)) continue;
      const day = s.date === today ? "aujourd'hui" : s.date === addDays(today, 1) ? 'demain' : `le ${Number(s.date.slice(8))}`;
      if (s.to === person && s.status === 'pending') {
        out.push({ tag: 'echange:' + s.id, title: `${nameOf(s.from)} vous propose une tâche`, body: `« ${task.name} », ${day}. À accepter ou refuser dans l'app.` });
      } else if (s.from === person && s.status !== 'pending') {
        const yes = s.status === 'accepted';
        out.push({ tag: 'reponse:' + s.id, title: `${nameOf(s.to)} ${yes ? 'prend' : 'ne prend pas'} « ${task.name} »`, body: yes ? `C'est noté pour ${day}.` : `Elle reste pour vous, ${day}.` });
      }
    }
  }
  if (prefs.thanks) {
    // Les mercis reçus depuis peu, pas encore annoncés : une seule notification pour tous
    const got = state.log
      .filter((e) => e.by.includes(person) && !!e.thankedAt && fresh(e.thankedAt, THANKS_FRESH_MS) && thanksOf(e).some((p) => p !== person) && !sent.has('merci:' + e.id))
      .sort((a, b) => (b.thankedAt ?? 0) - (a.thankedAt ?? 0));
    if (got.length) {
      const who = [...new Set(got.flatMap((e) => thanksOf(e)).filter((p) => p !== person))].map(nameOf);
      const names = [...new Set(got.map((e) => e.name))];
      out.push({
        tag: 'merci:' + got[0].id,
        title: `${who.length > 1 ? who.slice(0, -1).join(', ') + ' et ' + who[who.length - 1] : who[0]} vous ${who.length > 1 ? 'disent' : 'dit'} merci`,
        body: `Pour ${quoted(names)}.`,
        covers: got.slice(1).map((e) => 'merci:' + e.id),
      });
    }
  }
  return out;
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

/**
 * Ce changement fait sur l'appareil doit-il être annoncé tout de suite aux autres ? Oui pour un mot qu'on
 * vient de laisser, une tâche qu'on propose, une réponse à une proposition. Les mercis attendent le passage
 * suivant, pour être annoncés ensemble.
 */
export function worthAnnouncing(prev: AppState, next: AppState): boolean {
  if (next.notes !== prev.notes) {
    const before = new Set(prev.notes.map((n) => n.id));
    if (next.notes.some((n) => !before.has(n.id))) return true;
  }
  if (next.swaps !== prev.swaps) {
    const before = new Map(prev.swaps.map((s) => [s.id, s.status]));
    if (next.swaps.some((s) => before.get(s.id) !== s.status)) return true;
  }
  return false;
}

/**
 * Ce qu'on envoie au téléphone pour une notification. Un appareil abonné dans plusieurs foyers (`shared`) voit le nom
 * du foyer devant le titre, et des étiquettes séparées par foyer (le résumé du matin de l'un ne remplace pas celui de
 * l'autre). Le foyer part toujours avec : en touchant la notification, l'app ouvre ce foyer-là.
 */
export function pushPayload(n: Note, home: { id: string; name: string; shared: boolean }): { title: string; body: string; tag: string; foyer: string } {
  return {
    title: home.shared && home.name ? `${home.name} : ${n.title}` : n.title,
    body: n.body,
    tag: home.shared ? `${home.id.slice(0, 8)}:${n.tag}` : n.tag,
    foyer: home.id,
  };
}

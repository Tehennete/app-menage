/*
 * Le carnet de santé des animaux : pesées, vaccins, visites chez le vétérinaire,
 * traitements (vermifuge, anti-puces...) et sorties dehors, avec leurs rappels.
 */
import type { AppState, HealthEntry, HealthKind, ISODate, PersonId, Species } from './types';
import { addDays, diffDays } from './dates';
import { uid } from './actions';
import { ensureTags, saveExpense } from './finance';

export const HEALTH_KINDS: { id: HealthKind; label: string; one: string }[] = [
  { id: 'poids', label: 'Poids', one: 'Pesée' },
  { id: 'vaccin', label: 'Vaccins', one: 'Vaccin' },
  { id: 'veto', label: 'Vétérinaire', one: 'Visite chez le véto' },
  { id: 'soin', label: 'Traitements', one: 'Traitement' },
  { id: 'sortie', label: 'Sorties', one: 'Sortie' },
];

/** Vaccins courants, et le délai habituel avant le rappel (en mois). */
export const VACCINS: Record<Species, { name: string; months: number }[]> = {
  chat: [
    { name: 'Typhus et coryza', months: 12 },
    { name: 'Leucose', months: 12 },
    { name: 'Rage', months: 12 },
    { name: 'Chlamydiose', months: 12 },
  ],
  chien: [
    { name: 'CHPPi (Carré, hépatite, parvovirose)', months: 12 },
    { name: 'Leptospirose', months: 12 },
    { name: 'Rage', months: 12 },
    { name: 'Toux du chenil', months: 12 },
  ],
};

/** Traitements courants, avec leur rythme habituel (en mois, 0 : pas de rappel). */
export const SOINS: { name: string; months: number }[] = [
  { name: 'Vermifuge', months: 3 },
  { name: 'Anti-puces', months: 1 },
  { name: 'Anti-tiques', months: 1 },
  { name: 'Médicament', months: 0 },
  { name: 'Griffes', months: 1 },
  { name: 'Toilettage', months: 2 },
];

export const VETO_REASONS = ['Contrôle', 'Vaccins', 'Malade', 'Blessure', 'Dents', 'Stérilisation', 'Urgence'];
export const OUTING_PLACES: Record<Species, string[]> = {
  chat: ['Jardin', 'Balcon', 'En harnais', 'Dans le quartier'],
  chien: ['Promenade', 'Parc', 'Forêt', 'Plage', 'Course'],
};

/** Un mois plus tard, à la même date (fin de mois gérée). */
export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}

/** « 4,2 kg », « 850 g ». */
export const formatWeight = (grams: number): string =>
  grams >= 1000 ? `${(grams / 1000).toLocaleString('fr-FR', { maximumFractionDigits: grams >= 10000 ? 1 : 2 })} kg` : `${Math.round(grams)} g`;

/** « 4,2 » ou « 4.25 kg » ou « 850 g » → grammes. */
export function parseWeight(text: string): number | null {
  const t = text.trim().toLowerCase().replace(',', '.');
  const m = t.match(/^(\d+(?:\.\d+)?)\s*(kg|g)?$/);
  if (!m) return null;
  const n = Number(m[1]);
  const grams = m[2] === 'g' ? n : m[2] === 'kg' ? n * 1000 : n >= 100 ? n : n * 1000;
  return grams > 0 ? Math.round(grams) : null;
}

export type HealthInput = Omit<HealthEntry, 'id' | 'by' | 'at'>;

export interface SaveOptions {
  /** Ajouter le coût dans Finances (étiquette Animaux), payé par cette personne. */
  expenseBy?: PersonId | null;
  /** Partagé entre ces personnes (toutes par défaut). */
  split?: PersonId[];
  currency?: string;
}

const clean = (e: HealthEntry): HealthEntry => {
  const out: HealthEntry = { ...e };
  for (const k of Object.keys(out) as (keyof HealthEntry)[]) if (out[k] === undefined || out[k] === '') delete out[k];
  return out;
};

/** Enregistre une entrée du carnet ; avec un coût et `expenseBy`, crée (ou met à jour) la dépense. */
export function saveHealth(state: AppState, input: HealthInput, by: PersonId | null, now: number, id?: string, opt: SaveOptions = {}): AppState {
  const before = id ? state.health.find((h) => h.id === id) : undefined;
  let entry: HealthEntry = clean({ ...input, id: id ?? uid(), by: before?.by ?? by, at: before?.at ?? now, expense: before?.expense ?? null });
  let s = state;
  const animal = state.animals.find((a) => a.id === input.animal);
  if (opt.expenseBy && input.cost && input.cost > 0) {
    const people = opt.split?.length ? opt.split : state.people.filter((p) => !p.left).map((p) => p.id);
    const label = input.kind === 'veto' ? `Véto ${animal?.name ?? ''}`.trim() : `${input.name ?? 'Soin'} ${animal?.name ?? ''}`.trim();
    const existing = entry.expense ? s.expenses.find((x) => x.id === entry.expense) : undefined;
    s = saveExpense(
      ensureTags(s),
      { kind: 'depense', name: input.kind === 'veto' && input.name ? `${label} · ${input.name}` : label, date: input.date, amount: input.cost, currency: opt.currency ?? s.finance.currency, rate: 1, paidBy: opt.expenseBy, tag: 'tag-animaux', split: existing?.split ?? { mode: 'egal', people } },
      by,
      now,
      existing?.id,
    );
    // Une nouvelle dépense arrive en fin de liste
    if (!existing) entry = { ...entry, expense: s.expenses[s.expenses.length - 1].id };
  }
  return { ...s, health: id ? s.health.map((h) => (h.id === id ? entry : h)) : [...s.health, entry] };
}

/** Supprime l'entrée (la dépense éventuelle reste dans Finances : c'est de l'argent réellement dépensé). */
export const deleteHealth = (state: AppState, id: string): AppState => ({ ...state, health: state.health.filter((h) => h.id !== id) });

export const healthOf = (state: AppState, animal: string, kind?: HealthKind): HealthEntry[] =>
  state.health.filter((h) => h.animal === animal && (!kind || h.kind === kind)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));

/** Les pesées, de la plus ancienne à la plus récente. */
export const weights = (state: AppState, animal: string): { date: ISODate; grams: number }[] =>
  healthOf(state, animal, 'poids')
    .filter((h) => h.grams)
    .map((h) => ({ date: h.date, grams: h.grams! }))
    .reverse();

/** Évolution depuis la pesée précédente, en grammes (null s'il n'y en a pas deux). */
export function weightTrend(state: AppState, animal: string): { last: number; delta: number | null; date: ISODate } | null {
  const w = weights(state, animal);
  if (!w.length) return null;
  const last = w[w.length - 1];
  return { last: last.grams, date: last.date, delta: w.length > 1 ? last.grams - w[w.length - 2].grams : null };
}

const norm = (s: string | undefined) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export interface Reminder {
  entry: HealthEntry;
  due: ISODate;
  /** Jours avant l'échéance (négatif : en retard). */
  days: number;
  level: 'urgent' | 'bientot' | 'plus-tard';
}

/**
 * Les rappels en cours : pour chaque vaccin, traitement ou contrôle, la dernière entrée qui
 * prévoit un rappel. Refaire le même vaccin (même nom) remplace le rappel précédent.
 */
export function reminders(state: AppState, today: ISODate, animal?: string): Reminder[] {
  const latest = new Map<string, HealthEntry>();
  for (const h of state.health) {
    if (animal && h.animal !== animal) continue;
    if (h.kind !== 'vaccin' && h.kind !== 'soin' && h.kind !== 'veto') continue;
    if (!state.animals.some((a) => a.id === h.animal)) continue;
    const key = `${h.animal}|${h.kind === 'veto' ? 'veto' : h.kind + ':' + norm(h.name)}`;
    const cur = latest.get(key);
    if (!cur || h.date > cur.date || (h.date === cur.date && h.at > cur.at)) latest.set(key, h);
  }
  return [...latest.values()]
    .filter((h) => h.next)
    .map((h) => {
      const days = diffDays(h.next!, today);
      return { entry: h, due: h.next!, days, level: days <= 0 ? 'urgent' : days <= 14 ? 'bientot' : 'plus-tard' } as Reminder;
    })
    .sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
}

/** Le nom d'un rappel : « Vaccin Typhus et coryza », « Vermifuge », « Contrôle chez le véto ». */
export const reminderLabel = (h: HealthEntry): string =>
  h.kind === 'vaccin' ? `Vaccin ${h.name ?? ''}`.trim() : h.kind === 'veto' ? 'Contrôle chez le véto' : h.name ?? 'Traitement';

/** « dans 12 jours », « demain », « aujourd'hui », « en retard de 3 jours ». */
export const dueText = (days: number): string =>
  days === 0 ? "aujourd'hui" : days === 1 ? 'demain' : days > 1 ? `dans ${days} jours` : days === -1 ? 'en retard d’un jour' : `en retard de ${-days} jours`;

/** Sorties des 7 derniers jours. */
export function outingsWeek(state: AppState, animal: string, today: ISODate): { count: number; minutes: number } {
  const from = addDays(today, -6);
  const list = healthOf(state, animal, 'sortie').filter((h) => h.date >= from && h.date <= today);
  return { count: list.length, minutes: list.reduce((a, h) => a + (h.minutes ?? 0), 0) };
}

/** Durée lisible : « 45 min », « 1 h 30 ». */
export const minutesText = (m: number): string => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ' ' + String(m % 60).padStart(2, '0') : ''}`);

/** Le délai habituel avant le prochain rappel, d'après le nom (vaccin ou traitement connu). */
export function usualNext(kind: HealthKind, name: string, species: Species, date: ISODate): ISODate | null {
  const n = norm(name);
  if (kind === 'vaccin') {
    const v = VACCINS[species].find((x) => norm(x.name) === n);
    return addMonths(date, v?.months ?? 12);
  }
  if (kind === 'soin') {
    const s = SOINS.find((x) => norm(x.name) === n);
    return s && s.months ? addMonths(date, s.months) : null;
  }
  return null;
}

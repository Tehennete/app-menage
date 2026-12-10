import type { ISODate } from './types';

const pad = (n: number) => (n < 10 ? '0' + n : '' + n);

export const toISO = (d: Date): ISODate =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const parseISO = (s: ISODate): Date => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const todayISO = (): ISODate => toISO(new Date());

export const addDays = (s: ISODate, n: number): ISODate => {
  const d = parseISO(s);
  d.setDate(d.getDate() + n);
  return toISO(d);
};

/** Nombre de jours entre deux dates : a - b. */
export const diffDays = (a: ISODate, b: ISODate): number =>
  Math.round((parseISO(a).getTime() - parseISO(b).getTime()) / 86400000);

/** Jour de la semaine, 0 = lundi ... 6 = dimanche. */
export const weekday = (s: ISODate): number => (parseISO(s).getDay() + 6) % 7;

export const monday = (s: ISODate): ISODate => addDays(s, -weekday(s));

export const monthStart = (s: ISODate): ISODate => s.slice(0, 8) + '01';

export const monthEnd = (s: ISODate): ISODate => {
  const d = parseISO(s);
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};

export const yearStart = (s: ISODate): ISODate => s.slice(0, 4) + '-01-01';
export const yearEnd = (s: ISODate): ISODate => s.slice(0, 4) + '-12-31';

export const DAY_NAMES = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
export const DAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export const formatLong = (s: ISODate): string => {
  const d = parseISO(s);
  const day = d.getDate() === 1 ? '1er' : String(d.getDate());
  return `${DAY_NAMES[weekday(s)]} ${day} ${MONTHS[d.getMonth()]}`;
};

export const formatShort = (s: ISODate): string => {
  const d = parseISO(s);
  const day = d.getDate() === 1 ? '1er' : String(d.getDate());
  return `${day} ${MONTHS[d.getMonth()]}`;
};

export const monthName = (s: ISODate): string => MONTHS[parseISO(s).getMonth()];

/** "Aujourd'hui", "Hier", le nom du jour pour la semaine écoulée, sinon la date. */
export const formatRelative = (s: ISODate, today: ISODate): string => {
  const n = diffDays(today, s);
  if (n === 0) return "Aujourd'hui";
  if (n === 1) return 'Hier';
  if (n > 1 && n < 7) return DAY_NAMES[weekday(s)];
  return formatShort(s);
};

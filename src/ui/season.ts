/*
 * Les thèmes de saison : pendant deux à trois semaines, l'app change de couleurs,
 * le chat du haut de page met un accessoire, de petites choses tombent derrière les cartes
 * et les pièces se décorent. Chacun peut les couper ou en garder un sur son appareil.
 */
import { useSyncExternalStore } from 'react';
import type { Accessory, ISODate } from '../engine/types';

export type Season = 'valentin' | 'printemps' | 'ete' | 'automne' | 'halloween' | 'noel';
/** Le choix sur cet appareil : selon la date, jamais, ou un thème gardé (pour l'essayer). */
export type SeasonChoice = 'auto' | 'off' | Season;

export interface SeasonDef {
  id: Season;
  label: string;
  /** Premier et dernier jour, compris : [mois, jour]. */
  from: [number, number];
  to: [number, number];
  /** L'accessoire du chat du haut de page. */
  hat: Accessory;
  /** Ce qui flotte derrière les cartes, en haut de l'écran. */
  drift: 'fall' | 'twinkle' | 'fly';
  about: string;
}

export const SEASONS: SeasonDef[] = [
  { id: 'valentin', label: 'Saint-Valentin', from: [2, 1], to: [2, 14], hat: 'noeud', drift: 'fall', about: 'Rose et lie-de-vin, des cœurs qui tombent, une guirlande de cœurs dans les pièces.' },
  { id: 'printemps', label: 'Printemps', from: [3, 20], to: [4, 9], hat: 'fleur', drift: 'fall', about: 'Vert d’eau et rose cerisier, des pétales, les arbres en fleurs.' },
  { id: 'ete', label: 'Été', from: [7, 14], to: [8, 3], hat: 'soleil', drift: 'twinkle', about: 'Bleu mer et jaune soleil, des lucioles, des lampions dans les pièces.' },
  { id: 'automne', label: 'Automne', from: [9, 22], to: [10, 12], hat: 'foulard', drift: 'fall', about: 'Brun chaud et ambre, des feuilles qui tombent, les arbres roux.' },
  { id: 'halloween', label: 'Halloween', from: [10, 15], to: [11, 1], hat: 'sorcier', drift: 'fly', about: 'Nuit violette et orange citrouille, des chauves-souris, des fantômes en guirlande.' },
  { id: 'noel', label: 'Noël', from: [12, 8], to: [12, 26], hat: 'bonnet', drift: 'fall', about: 'Nuit de sapin et or, de la neige, le jardin tout blanc, des guirlandes lumineuses.' },
];

const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const day = ([m, d]: [number, number], withMonth: boolean) => `${d === 1 ? '1er' : d}${withMonth ? ' ' + MONTHS[m - 1] : ''}`;
/** « du 8 au 26 déc. », « du 20 mars au 9 avr. » */
export const seasonDates = (s: SeasonDef): string => `du ${day(s.from, s.from[0] !== s.to[0])} au ${day(s.to, true)}`;
export const seasonDef = (id: Season): SeasonDef => SEASONS.find((s) => s.id === id)!;

/** Le thème de la date, s'il y en a un. */
export function seasonOn(date: ISODate): Season | null {
  const key = Number(date.slice(5, 7)) * 100 + Number(date.slice(8, 10));
  return SEASONS.find((s) => key >= s.from[0] * 100 + s.from[1] && key <= s.to[0] * 100 + s.to[1])?.id ?? null;
}

/** Le thème à afficher, d'après le choix de l'appareil et la date. */
export const seasonFor = (choice: SeasonChoice, date: ISODate): Season | null => (choice === 'auto' ? seasonOn(date) : choice === 'off' ? null : choice);

/* ---------- Le choix de l'appareil (et l'arène, le temps de les comparer) ---------- */

const KEY = 'menage.season';
const ARENA_KEY = 'menage.season.arena';
const isChoice = (v: unknown): v is SeasonChoice => v === 'auto' || v === 'off' || SEASONS.some((s) => s.id === v);
const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* tant pis : le choix vaudra pour cette visite */
  }
};

const stored = read(KEY);
let choice: SeasonChoice = isChoice(stored) ? stored : 'auto';
let arena = read(ARENA_KEY) === '1';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function setSeasonChoice(next: SeasonChoice) {
  choice = next;
  write(KEY, next === 'auto' ? null : next);
  emit();
}
export function setSeasonArena(on: boolean) {
  arena = on;
  write(ARENA_KEY, on ? '1' : null);
  emit();
}
export const useSeasonChoice = (): SeasonChoice => useSyncExternalStore(subscribe, () => choice);
export const useSeasonArena = (): boolean => useSyncExternalStore(subscribe, () => arena);
/** Le thème en cours sur cet appareil. */
export const useSeason = (today: ISODate): Season | null => seasonFor(useSeasonChoice(), today);

/* ---------- Le décor des cadres : ce qui se pose sur les cartes et les tâches pendant un thème ---------- */

export type DecoStyle = 'paysage' | 'touches' | 'cartes' | 'coins';
/** Le choix sur cet appareil : un des styles, ou pas de décor (les couleurs du thème restent). */
export type DecoChoice = DecoStyle | 'off';
export const DECOS: { id: DecoStyle; letter: string; label: string; about: string }[] = [
  { id: 'paysage', letter: 'A', label: 'Paysage', about: 'tous les cadres décorés' },
  { id: 'touches', letter: 'B', label: 'Touches', about: 'quelques objets, rien d’autre' },
  { id: 'cartes', letter: 'C', label: 'Cartes en fête', about: 'les cartes seulement' },
  { id: 'coins', letter: 'D', label: 'Coins', about: 'un petit tas dans un coin' },
];
export const DECO_DEFAULT: DecoStyle = 'paysage';
const DECO_KEY = 'menage.season.deco';
const isDeco = (v: unknown): v is DecoChoice => v === 'off' || DECOS.some((d) => d.id === v);
const storedDeco = read(DECO_KEY);
let deco: DecoChoice = isDeco(storedDeco) ? storedDeco : DECO_DEFAULT;
export function setDecoChoice(next: DecoChoice) {
  deco = next;
  write(DECO_KEY, next === DECO_DEFAULT ? null : next);
  emit();
}
export const useDecoChoice = (): DecoChoice => useSyncExternalStore(subscribe, () => deco);

/** L'ordre de l'arène : la date d'abord, puis les six thèmes dans l'année, puis sans thème. */
export const ARENA_ORDER: SeasonChoice[] = ['auto', ...SEASONS.map((s) => s.id), 'off'];

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AppState } from './engine/types';
import { ensureWeek, seedState } from './engine/actions';
import { todayISO } from './engine/dates';

/**
 * Stockage local de l'app : les données vivent d'abord sur l'appareil, ce qui permet
 * de s'en servir hors ligne. La synchronisation (src/sync) se branche dessus.
 */
const KEY = 'menage.v1';
let storageOk = true;

/** Complète un état venu d'une version précédente de l'app. */
export const normalize = (s: AppState): AppState =>
  Array.isArray(s.absences) && Array.isArray(s.swaps) && Array.isArray(s.groups) && s.rules
    ? s
    : { ...s, absences: s.absences ?? [], swaps: s.swaps ?? [], groups: s.groups ?? [], rules: s.rules ?? { maxPerDay: null } };

const isState = (s: unknown): s is AppState => {
  const x = s as AppState | null;
  return !!x && x.version === 1 && Array.isArray(x.tasks) && Array.isArray(x.log) && Array.isArray(x.rooms) && Array.isArray(x.people) && !!x.caps;
};

function load(): AppState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return isState(s) ? normalize(s) : null;
  } catch {
    storageOk = false;
    return null;
  }
}

function save(s: AppState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    storageOk = true;
  } catch {
    storageOk = false;
  }
}

let state: AppState = ensureWeek(load() ?? seedState(todayISO()), todayISO());
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const getState = (): AppState => state;
export const isStorageOk = (): boolean => storageOk;

type ChangeListener = (prev: AppState, next: AppState) => void;
let changeListener: ChangeListener | null = null;

/** La synchronisation s'abonne ici pour connaître chaque modification faite sur l'appareil. */
export function setChangeListener(l: ChangeListener | null) {
  changeListener = l;
}

export function update(fn: (s: AppState) => AppState) {
  const prev = state;
  const next = fn(state);
  if (next === prev) return;
  state = next;
  save(state);
  changeListener?.(prev, next);
  emit();
}

/** Remplace l'état par des données venues d'un autre appareil (pas une modification locale). */
export function applyExternal(next: AppState) {
  state = next;
  save(state);
  emit();
}

export function replaceState(s: AppState) {
  update(() => ensureWeek(s, todayISO()));
}

/** Lit une sauvegarde exportée. Renvoie null si le fichier n'est pas reconnu. */
export function parseBackup(text: string): AppState | null {
  try {
    const s = JSON.parse(text);
    return isState(s) ? normalize(s) : null;
  } catch {
    return null;
  }
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, getState);
}

// Un autre onglet a modifié les données : on se met à jour
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const s = load();
    if (s) {
      state = s;
      emit();
    }
  });
}

/** Date du jour, mise à jour au passage de minuit et au retour sur l'app. */
export function useToday(): string {
  const [today, setToday] = useState(todayISO());
  useEffect(() => {
    const check = () => setToday(todayISO());
    const timer = setInterval(check, 60000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return today;
}

/** Horloge qui avance chaque seconde tant que `active` est vrai (pour le chrono). */
export function useNow(active: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AppState, PersonId, Chrono } from './engine/types';
import { emptyState, ensureWeek } from './engine/actions';
import { migrateSorts } from './engine/catalog';
import { migrateRule } from './engine/share';
import { copyPhotos, onPhotoStoreFail, photosIn, storePhotos } from './photoStore';
import { todayISO } from './engine/dates';

/**
 * Stockage de l'app sur l'appareil : les données vivent d'abord ici, ce qui permet de s'en
 * servir hors ligne. Chaque foyer a son propre espace ("scope") : `local` pour un foyer
 * sans compte, ou l'identifiant du foyer en ligne. La synchronisation (src/sync) se branche dessus.
 */
export type Scope = string;
export const LOCAL: Scope = 'local';

const SCOPE_KEY = 'menage.scope.v1';
const stateKey = (scope: Scope) => (scope === LOCAL ? 'menage.v1' : 'menage.h.' + scope);
const meKey = (scope: Scope) => 'menage.me.' + scope;
let storageOk = true;

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    storageOk = false;
    return null;
  }
};
const write = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    storageOk = true;
  } catch {
    storageOk = false;
  }
};

/** Complète un état venu d'une version précédente de l'app. */
export const normalize = (s: AppState): AppState => migrateRule(migrateSorts({
  ...s,
  home: s.home ?? { name: 'Notre foyer', kind: s.people.length === 1 ? 'seul' : s.people.length === 2 ? 'couple' : 'coloc' },
  absences: s.absences ?? [],
  swaps: s.swaps ?? [],
  owners: s.owners ?? [],
  groups: s.groups ?? [],
  rules: s.rules ?? { maxPerDay: null },
  animals: s.animals ?? [],
  shop: s.shop ?? [],
  catSections: s.catSections ?? [],
  catItems: s.catItems ?? [],
  shopPrefs: s.shopPrefs ?? { favCount: 10 },
  expenses: s.expenses ?? [],
  tags: s.tags ?? [],
  finance: s.finance ?? { currency: 'EUR' },
  wishes: s.wishes ?? [],
  notes: s.notes ?? [],
  health: s.health ?? [],
  incomes: s.incomes ?? [],
  taxes: s.taxes ?? [],
  recurring: s.recurring ?? [],
  // Avant : un seul chrono
  chronos: s.chronos ?? legacyChrono(s),
  photos: s.photos ?? [],
}), todayISO());

function legacyChrono(s: AppState): Chrono[] {
  const old = (s as unknown as { chrono?: Omit<Chrono, 'id'> | null }).chrono;
  return old ? [{ id: 'ch-ancien', ...old }] : [];
}

const isState = (s: unknown): s is AppState => {
  const x = s as AppState | null;
  return !!x && x.version === 1 && Array.isArray(x.tasks) && Array.isArray(x.log) && Array.isArray(x.rooms) && Array.isArray(x.people) && !!x.caps;
};

function load(scope: Scope): AppState | null {
  const raw = read(stateKey(scope));
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!isState(s)) return null;
    // Les photos sont rangées à part (IndexedDB) ; celles d'avant, encore avec les données, sont gardées
    const stored = photosIn(scope);
    if (stored.length) {
      const inline = s.photos ?? [];
      const ids = new Set(inline.map((p) => p.id));
      s.photos = [...inline, ...stored.filter((p) => !ids.has(p.id))];
    }
    return ensureWeek(normalize(s), todayISO());
  } catch {
    return null;
  }
}

/** Écrit un foyer : les photos dans IndexedDB quand c'est possible, le reste dans la mémoire habituelle. */
function save(scope: Scope, s: AppState) {
  if (storePhotos(scope, s.photos ?? [])) {
    const { photos: _photos, ...rest } = s;
    write(stateKey(scope), JSON.stringify(rest));
  } else write(stateKey(scope), JSON.stringify(s));
}

/*
 * Écriture groupée : tout le foyer est réécrit d'un coup (plusieurs centaines de Ko avec un gros historique).
 * Plutôt qu'à chaque toucher, on écrit au plus toutes les 300 ms, et tout de suite quand l'app passe
 * en arrière-plan ou se ferme.
 */
const SAVE_DELAY = 300;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pending: { scope: Scope; state: AppState } | null = null;
/** Écrit maintenant ce qui attend. */
export function flushSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (pending) save(pending.scope, pending.state);
  pending = null;
}
function scheduleSave(sc: Scope, s: AppState) {
  if (pending && pending.scope !== sc) flushSave();
  pending = { scope: sc, state: s };
  if (!saveTimer) saveTimer = setTimeout(flushSave, SAVE_DELAY);
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushSave);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushSave());
}

let scope: Scope = read(SCOPE_KEY) ?? LOCAL;
// IndexedDB a refusé une écriture : on réécrit le foyer avec ses photos dans la mémoire habituelle
onPhotoStoreFail(() => save(scope, state));
let loaded = load(scope);
if (!loaded && scope !== LOCAL) {
  scope = LOCAL;
  loaded = load(LOCAL);
}
let state: AppState = loaded ?? emptyState(todayISO());
/** Le foyer en cours a-t-il des données ? Sinon : écran d'accueil (local) ou chargement (en ligne). */
let ready = !!loaded;
let info = { scope, ready };

const listeners = new Set<() => void>();
const emit = () => {
  info = { scope, ready };
  listeners.forEach((l) => l());
};

export const getState = (): AppState => state;
export const getScope = (): Scope => scope;
export const isReady = (): boolean => ready;
export const isStorageOk = (): boolean => storageOk;

type ChangeListener = (prev: AppState, next: AppState, scope: Scope) => void;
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
  ready = true;
  scheduleSave(scope, state);
  changeListener?.(prev, next, scope);
  emit();
}

/** Remplace l'état par des données venues d'un autre appareil (pas une modification locale). */
export function applyExternal(next: AppState, forScope: Scope = scope) {
  if (forScope !== scope) {
    save(forScope, next);
    return;
  }
  state = ensureWeek(normalize(next), todayISO());
  ready = true;
  scheduleSave(scope, state);
  emit();
}

export function replaceState(s: AppState) {
  update(() => ensureWeek(normalize(s), todayISO()));
}

/** Passe à un autre foyer. `initial` sert si l'appareil n'a encore rien pour ce foyer. */
export function setScope(next: Scope, initial: AppState | null = null) {
  if (next === scope && (ready || !initial)) return;
  flushSave();
  scope = next;
  write(SCOPE_KEY, next);
  const s = load(next) ?? (initial ? ensureWeek(normalize(initial), todayISO()) : null);
  if (s && !load(next)) save(next, s);
  state = s ?? emptyState(todayISO());
  ready = !!s;
  emit();
}

/** Données d'un foyer enregistrées sur l'appareil (sans changer de foyer). */
export const peekScope = (s: Scope): AppState | null => {
  flushSave();
  return load(s);
};

/** Copie les données d'un foyer vers un autre espace (rattachement d'un foyer local à un compte). */
export function copyScope(from: Scope, to: Scope) {
  flushSave();
  const raw = read(stateKey(from));
  if (raw) write(stateKey(to), raw);
  copyPhotos(from, to);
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

export function useStoreInfo(): { scope: Scope; ready: boolean } {
  return useSyncExternalStore(subscribe, () => info);
}

// Un autre onglet a modifié les données : on se met à jour
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== stateKey(scope)) return;
    const s = load(scope);
    if (s) {
      state = s;
      ready = true;
      emit();
    }
  });
}

/* ---------- Qui utilise cet appareil (sans compte) ---------- */

export const getDeviceMe = (s: Scope = scope): PersonId | null => read(meKey(s));
export function setDeviceMe(id: PersonId | null, s: Scope = scope) {
  write(meKey(s), id);
  emit();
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

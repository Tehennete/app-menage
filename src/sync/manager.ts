import { useSyncExternalStore } from 'react';
import type { AppState, HomeKind, PersonId } from '../engine/types';
import { addPerson } from '../engine/actions';
import { todayISO } from '../engine/dates';
import {
  LOCAL, type Scope, applyExternal, copyScope, getDeviceMe, getScope, getState, isReady, peekScope, setChangeListener, setScope, update,
  useStoreInfo,
} from '../store';
import { announceNow } from '../notify/client';
import { worthAnnouncing } from '../notify/plan';
import { type SyncMeta, markChanges } from './core';
import { toEntities } from './entities';
import {
  type HouseholdPeek, type Membership, createHousehold, fetchMemberships, joinHousehold, leaveHousehold, peekHousehold, renameHousehold,
  renewInviteCode, supabase, supabaseTransport,
} from './client';
import { SyncSession } from './session';

/**
 * Fait le lien entre l'app, le compte connecté, ses foyers et la synchronisation du foyer ouvert.
 * Un compte peut faire partie de plusieurs foyers ; les données de chacun restent séparées.
 */

export type SyncPhase = 'off' | 'signed-out' | 'loading' | 'local' | 'syncing' | 'choose' | 'ok' | 'offline' | 'error';

export interface SyncStatus {
  phase: SyncPhase;
  email: string | null;
  /** Foyers du compte connecté. */
  households: Membership[];
  /** Foyer ouvert, s'il est en ligne. */
  current: Membership | null;
  /** Modifications pas encore envoyées. */
  pending: number;
  lastSync: number | null;
  error: string;
}

const LEGACY_META = 'menage.sync.v1';
const metaKey = (hid: string) => 'menage.sync.v2:' + hid;
const RETRY_MS = 30000;

const readJSON = <T,>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const writeJSON = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sans stockage, la synchro repartira de zéro à la prochaine ouverture */
  }
};

let status: SyncStatus = { phase: supabase ? 'signed-out' : 'off', email: null, households: [], current: null, pending: 0, lastSync: null, error: '' };
const listeners = new Set<() => void>();
let session: SyncSession | null = null;
let sessionScope: Scope | null = null;
let uid: string | null = null;
let email: string | null = null;
let households: Membership[] | null = null;
let accountError = '';
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

const currentMembership = (): Membership | null => households?.find((h) => h.householdId === getScope()) ?? null;

function refresh() {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  let phase: SyncPhase = supabase ? 'signed-out' : 'off';
  if (uid) {
    if (households === null) phase = accountError ? (offline ? 'offline' : 'error') : 'loading';
    else if (!currentMembership()) phase = 'local';
    else if (session) phase = session.phase === 'starting' ? 'syncing' : session.phase === 'error' && offline ? 'offline' : session.phase;
    else phase = 'syncing';
  }
  status = {
    phase,
    email,
    households: households ?? [],
    current: currentMembership(),
    pending: session?.pending ?? 0,
    lastSync: session?.lastSync ?? null,
    error: session?.error || accountError,
  };
  listeners.forEach((l) => l());
  if ((phase === 'error' || phase === 'offline') && !retryTimer) {
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void check();
    }, RETRY_MS);
  }
}

function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void session?.syncNow().then(announceIfSent);
  }, 600);
}

/** Le foyer où quelque chose (un mot laissé, une tâche proposée) attend d'être annoncé aux autres. */
let announce: string | null = null;
/** Une fois la modification partie vers le serveur, on lui demande de prévenir les autres tout de suite. */
function announceIfSent() {
  if (!announce || announce !== sessionScope || !session || session.pending > 0) return;
  const hid = announce;
  announce = null;
  void announceNow(hid);
}

function stopSession() {
  session?.stop();
  session = null;
  sessionScope = null;
}

/** Ouvre la synchronisation du foyer en ligne `hid` (qui doit être le foyer affiché). */
async function startSession(hid: string, after?: () => void) {
  if (!supabase || sessionScope === hid) return;
  stopSession();
  sessionScope = hid;
  session = new SyncSession(
    {
      getState,
      setState: (next: AppState) => applyExternal(next, hid),
      loadMeta: () => readJSON<SyncMeta>(metaKey(hid)),
      saveMeta: (m) => writeJSON(metaKey(hid), m),
      now: () => Date.now(),
      onChange: refresh,
    },
    supabaseTransport(supabase, hid),
    hid,
  );
  refresh();
  await session.start();
  after?.();
  refresh();
}

/** Un foyer demandé (une notification touchée qui venait d'un autre foyer) : on l'ouvre dès qu'on sait qu'on en est. */
let wanted: string | null = null;
export function requestHousehold(id: string): void {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  wanted = id;
  openWanted();
}
function openWanted(): void {
  if (!wanted || !households) return;
  const id = wanted;
  wanted = null;
  if (households.some((h) => h.householdId === id) && getScope() !== id) void openHousehold(id);
}

/** Relit les foyers du compte, et choisit lequel afficher. */
async function loadHouseholds(): Promise<void> {
  if (!supabase || !uid) return;
  const forUid = uid;
  try {
    const list = await fetchMemberships(supabase, forUid);
    if (uid !== forUid) return;
    households = list;
    accountError = '';
  } catch (e) {
    if (uid === forUid) accountError = String((e as Error)?.message ?? e);
    refresh();
    return;
  }
  const ids = households.map((h) => h.householdId);
  const scope = getScope();
  // Appareil utilisé avec la version précédente : son foyer local était déjà relié à un foyer en ligne
  const legacy = readJSON<SyncMeta>(LEGACY_META);
  if (scope === LOCAL && legacy?.uid && ids.includes(legacy.uid) && !peekScope(legacy.uid)) {
    copyScope(LOCAL, legacy.uid);
    writeJSON(metaKey(legacy.uid), legacy);
    try {
      localStorage.removeItem(LEGACY_META);
    } catch {
      /* rien */
    }
    setScope(legacy.uid);
  } else if (scope !== LOCAL && !ids.includes(scope)) {
    setScope(LOCAL);
  } else if (scope === LOCAL && !isReady() && ids.length) {
    setScope(ids[0]);
  }
  const now = getScope();
  if (now !== LOCAL) await startSession(now);
  else stopSession();
  refresh();
  openWanted();
}

async function check() {
  if (!uid) return;
  if (households === null || households.some((h) => h.claimed.length < 2)) await loadHouseholds();
  await session?.syncNow();
  announceIfSent();
}

async function attach(userId: string | null, userEmail: string | null) {
  if (userId === uid) return; // simple renouvellement de connexion
  stopSession();
  households = null;
  accountError = '';
  uid = userId;
  email = userEmail;
  if (!userId && getScope() !== LOCAL) setScope(LOCAL);
  refresh();
  if (userId) await loadHouseholds();
}

/** À appeler une fois au démarrage de l'app. */
export function initSync() {
  if (!supabase) return;
  setChangeListener((prev, next, scope) => {
    if (scope === LOCAL) return;
    if (session && sessionScope === scope) {
      session.localChange(prev, next);
      if (worthAnnouncing(prev, next)) announce = scope;
      schedulePush();
    } else {
      // Foyer en ligne sans session ouverte : on note ce qui change, pour l'envoyer plus tard
      const meta = readJSON<SyncMeta>(metaKey(scope));
      if (meta?.uid) writeJSON(metaKey(scope), markChanges(meta, toEntities(prev), toEntities(next), Date.now()));
    }
    // Le nom et le type du foyer sont aussi connus du serveur (pour l'aperçu avant de rejoindre)
    if (supabase && (prev.home.name !== next.home.name || prev.home.kind !== next.home.kind)) {
      void renameHousehold(supabase, scope, next.home.name, next.home.kind).then(loadHouseholds).catch(() => {});
    }
  });
  supabase.auth.onAuthStateChange((_event, s) => {
    // Supabase demande de ne pas rappeler sa bibliothèque directement depuis cette fonction
    setTimeout(() => void attach(s?.user.id ?? null, s?.user.email ?? null), 0);
  });
  window.addEventListener('online', () => void check());
  window.addEventListener('offline', refresh);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void check();
  });
  // Filet de sécurité si le direct est coupé : on revérifie chaque minute tant que l'app est à l'écran
  setInterval(() => {
    if (document.visibilityState === 'visible') void check();
  }, 60000);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, () => status);
}

/** Qui utilise l'app sur cet appareil : la personne du compte connecté, sinon celle choisie sur l'appareil. */
export function useMe(): PersonId | null {
  const st = useSyncStatus();
  const { scope } = useStoreInfo();
  if (st.current) return st.current.person;
  const people = getState().people.filter((p) => !p.left);
  const chosen = getDeviceMe(scope);
  if (chosen && people.some((p) => p.id === chosen)) return chosen;
  return people.length === 1 ? people[0].id : null;
}

export const syncNow = () => void check();
export const chooseData = (which: 'remote' | 'local') => void session?.choose(which);

const translate = (message: string): string => {
  const m = message.toLowerCase();
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('not confirmed')) return 'Adresse pas encore confirmée : cliquez sur le lien reçu par e-mail, puis reconnectez-vous.';
  if (m.includes('already registered') || m.includes('already exists')) return 'Un compte existe déjà avec cette adresse : connectez-vous.';
  if (m.includes('rate limit')) return "Trop d'e-mails envoyés pour l'instant : réessayez dans un moment.";
  if (m.includes('password')) return 'Mot de passe refusé : ' + message;
  if (m.includes('fetch') || m.includes('network')) return 'Connexion impossible : vérifiez le réseau.';
  return message;
};
const errText = (e: unknown) => translate(String((e as Error)?.message ?? e));

/** Renvoie un message d'erreur, ou une chaîne vide si tout s'est bien passé. */
export async function signIn(mail: string, password: string): Promise<string> {
  if (!supabase) return '';
  const { error } = await supabase.auth.signInWithPassword({ email: mail.trim(), password });
  return error ? translate(error.message) : '';
}

/** Crée un compte. `confirm` indique qu'un e-mail de confirmation a été envoyé. */
export async function signUp(mail: string, password: string): Promise<{ error: string; confirm: boolean }> {
  if (!supabase) return { error: '', confirm: false };
  const { data, error } = await supabase.auth.signUp({
    email: mail.trim(),
    password,
    options: { emailRedirectTo: window.location.origin + window.location.pathname },
  });
  if (error) return { error: translate(error.message), confirm: false };
  return { error: '', confirm: !data.session };
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}

/**
 * Met un foyer en ligne : `initial` est son contenu (le foyer affiché, ou un nouveau foyer
 * préparé par l'écran d'accueil), `person` est qui on y est.
 */
export async function publishHousehold(initial: AppState, person: PersonId): Promise<string> {
  if (!supabase) return '';
  try {
    const hid = await createHousehold(supabase, person, initial.home.name, initial.home.kind);
    stopSession();
    setScope(hid, initial);
    await loadHouseholds();
    return '';
  } catch (e) {
    return errText(e);
  }
}

export async function previewHousehold(code: string): Promise<HouseholdPeek | string> {
  if (!supabase) return '';
  try {
    return await peekHousehold(supabase, code);
  } catch (e) {
    return errText(e);
  }
}

/** Rejoint un foyer en tant que `person`, ou en tant que nouvelle personne si `newName` est donné. */
export async function enterHousehold(code: string, person: PersonId, newName?: string): Promise<string> {
  if (!supabase) return '';
  try {
    const hid = await joinHousehold(supabase, code, person);
    stopSession();
    setScope(hid);
    await loadHouseholds();
    if (newName) {
      // Une fois les données du foyer arrivées, on s'y ajoute
      const add = () => update((s) => (s.people.some((p) => p.id === person) ? s : addPerson(s, newName, person, todayISO())));
      if (isReady()) add();
      else await startSession(hid, add);
    }
    return '';
  } catch (e) {
    return errText(e);
  }
}

/** Affiche un autre foyer. */
export async function openHousehold(scope: Scope): Promise<void> {
  if (scope === getScope()) return;
  stopSession();
  setScope(scope);
  if (scope !== LOCAL) await startSession(scope);
  refresh();
}

export async function quitHousehold(hid: string): Promise<string> {
  if (!supabase) return '';
  try {
    await leaveHousehold(supabase, hid);
  } catch (e) {
    return errText(e);
  }
  if (getScope() === hid) {
    stopSession();
    setScope(LOCAL);
  }
  await loadHouseholds();
  return '';
}

export async function newInviteCode(hid: string): Promise<string> {
  if (!supabase) return '';
  try {
    await renewInviteCode(supabase, hid);
    await loadHouseholds();
    return '';
  } catch (e) {
    return errText(e);
  }
}

export type { HomeKind };

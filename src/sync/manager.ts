import { useSyncExternalStore } from 'react';
import type { PersonId } from '../engine/types';
import { applyExternal, getState, setChangeListener } from '../store';
import { type SyncMeta, markChanges } from './core';
import { toEntities } from './entities';
import { type Membership, createHousehold, fetchMembership, joinHousehold, supabase, supabaseTransport } from './client';
import { SyncSession } from './session';

/**
 * Fait le lien entre l'app, le compte connecté, son foyer et la session de synchronisation.
 * Chacun a son compte ; les données appartiennent au foyer qui réunit les deux comptes.
 */

export type SyncPhase = 'off' | 'signed-out' | 'loading' | 'no-household' | 'syncing' | 'choose' | 'ok' | 'offline' | 'error';

export interface SyncStatus {
  phase: SyncPhase;
  email: string | null;
  /** Qui est le compte connecté dans l'app, une fois dans un foyer. */
  me: PersonId | null;
  inviteCode: string | null;
  /** Les deux comptes ont-ils rejoint le foyer ? */
  complete: boolean;
  /** Modifications pas encore envoyées. */
  pending: number;
  lastSync: number | null;
  error: string;
}

const META_KEY = 'menage.sync.v1';
const ME_KEY = 'menage.me.v1';
const RETRY_MS = 30000;

const loadMe = (): PersonId | null => {
  try {
    const v = localStorage.getItem(ME_KEY);
    return v === 'p1' || v === 'p2' ? v : null;
  } catch {
    return null;
  }
};

let status: SyncStatus = {
  phase: supabase ? 'signed-out' : 'off', email: null, me: null, inviteCode: null, complete: false, pending: 0, lastSync: null, error: '',
};
const listeners = new Set<() => void>();
let session: SyncSession | null = null;
let uid: string | null = null;
let email: string | null = null;
let membership: Membership | null = null;
let accountError = '';
let loading = false;
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function loadMeta(): SyncMeta | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? (JSON.parse(raw) as SyncMeta) : null;
  } catch {
    return null;
  }
}

function saveMeta(meta: SyncMeta) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    /* sans stockage, la synchro repartira de zéro à la prochaine ouverture */
  }
}

function refresh() {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  let phase: SyncPhase = supabase ? 'signed-out' : 'off';
  if (uid) {
    if (loading) phase = 'loading';
    else if (!membership) phase = accountError ? (offline ? 'offline' : 'error') : 'no-household';
    else if (session) phase = session.phase === 'starting' ? 'syncing' : session.phase === 'error' && offline ? 'offline' : session.phase;
  }
  status = {
    phase,
    email,
    me: membership?.person ?? (uid ? loadMe() : null),
    inviteCode: membership?.inviteCode ?? null,
    complete: membership?.complete ?? false,
    pending: session?.pending ?? 0,
    lastSync: session?.lastSync ?? null,
    error: session?.error || accountError,
  };
  listeners.forEach((l) => l());
  // En cas d'échec, on retente régulièrement
  if ((phase === 'error' || phase === 'offline') && !retryTimer) {
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void retry();
    }, RETRY_MS);
  }
}

function schedulePush() {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    pushTimer = null;
    void session?.syncNow();
  }, 600);
}

/** Relit le foyer du compte ; démarre la synchronisation s'il en a un. */
async function loadMembership(): Promise<void> {
  if (!supabase || !uid) return;
  const forUid = uid;
  loading = !membership;
  refresh();
  try {
    const m = await fetchMembership(supabase, forUid);
    if (uid !== forUid) return; // déconnecté entre-temps
    accountError = '';
    const changedHome = m?.householdId !== membership?.householdId;
    membership = m;
    if (m) {
      try {
        localStorage.setItem(ME_KEY, m.person);
      } catch {
        /* rien */
      }
    }
    if (changedHome) {
      session?.stop();
      session = null;
      if (m) {
        session = new SyncSession(
          { getState, setState: applyExternal, loadMeta, saveMeta, now: () => Date.now(), onChange: refresh },
          supabaseTransport(supabase, m.householdId),
          m.householdId,
        );
        loading = false;
        refresh();
        await session.start();
        return;
      }
    }
  } catch (e) {
    if (uid === forUid) accountError = String((e as Error)?.message ?? e);
  }
  loading = false;
  refresh();
}

async function retry() {
  if (!uid) return;
  if (!membership) await loadMembership();
  else await session?.syncNow();
}

/** Vérifie s'il y a du nouveau : modifications des deux côtés, et arrivée de l'autre compte dans le foyer. */
async function check() {
  if (!uid) return;
  if (!membership || !membership.complete) await loadMembership();
  await session?.syncNow();
}

async function attach(userId: string | null, userEmail: string | null) {
  if (userId === uid) return; // simple renouvellement de connexion
  session?.stop();
  session = null;
  membership = null;
  accountError = '';
  uid = userId;
  email = userEmail;
  if (!userId) {
    try {
      localStorage.removeItem(ME_KEY);
    } catch {
      /* rien */
    }
  }
  refresh();
  if (userId) await loadMembership();
}

/** À appeler une fois au démarrage de l'app. */
export function initSync() {
  if (!supabase) return;
  setChangeListener((prev, next) => {
    if (session) {
      session.localChange(prev, next);
      schedulePush();
      return;
    }
    // Pas de session ouverte mais appareil déjà rattaché : on note ce qui change, pour l'envoyer plus tard
    const meta = loadMeta();
    if (meta?.uid) saveMeta(markChanges(meta, toEntities(prev), toEntities(next), Date.now()));
  });
  supabase.auth.onAuthStateChange((_event, s) => {
    // Supabase demande de ne pas rappeler sa bibliothèque directement depuis cette fonction
    setTimeout(() => void attach(s?.user.id ?? null, s?.user.email ?? null), 0);
  });
  window.addEventListener('online', () => void retry());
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

/** Crée le foyer : le compte connecté est `person` dans l'app. */
export async function startHousehold(person: PersonId): Promise<string> {
  if (!supabase) return '';
  try {
    await createHousehold(supabase, person);
  } catch (e) {
    return translate(String((e as Error)?.message ?? e));
  }
  await loadMembership();
  return '';
}

/** Rejoint le foyer de l'autre avec son code d'invitation. */
export async function enterHousehold(code: string): Promise<string> {
  if (!supabase) return '';
  try {
    await joinHousehold(supabase, code);
  } catch (e) {
    return translate(String((e as Error)?.message ?? e));
  }
  await loadMembership();
  return '';
}

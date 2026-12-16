/*
 * Rappels côté appareil : permission, abonnement Web Push, préférences.
 * L'envoi lui-même est fait par la fonction « notify » sur Supabase.
 */
import { supabase } from '../sync/client';
import { DEFAULT_PREFS, type NotifyPrefs, fullPrefs } from './plan';

const PREFS_KEY = 'menage.notify.v1';
const vapidKey = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) ?? '';

export type PushSupport = 'ok' | 'no-sw' | 'ios-browser' | 'unsupported' | 'no-key';

/** Ce téléphone ou ce navigateur peut-il recevoir des rappels ? */
export function pushSupport(): PushSupport {
  if (!vapidKey) return 'no-key';
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return 'no-sw';
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  if (!('PushManager' in window) || !('Notification' in window)) return ios && !standalone ? 'ios-browser' : 'unsupported';
  return 'ok';
}

export function loadNotifyPrefs(): NotifyPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? fullPrefs(JSON.parse(raw) as Partial<NotifyPrefs>) : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}
function storePrefs(p: NotifyPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* rien */
  }
}

const toKey = (base64: string): Uint8Array<ArrayBuffer> => {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
};

async function registration(): Promise<ServiceWorkerRegistration> {
  const reg = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, rej) => setTimeout(() => rej(new Error("L'app n'est pas encore prête hors ligne. Rechargez la page et réessayez.")), 8000)),
  ]);
  return reg;
}

/** L'abonnement de cet appareil, s'il existe. */
export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null;
  try {
    const reg = await registration();
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

const timeZone = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';
  } catch {
    return 'Europe/Paris';
  }
};

async function saveOnServer(sub: PushSubscription, household: string, person: string, prefs: NotifyPrefs) {
  if (!supabase) throw new Error("La synchronisation n'est pas activée.");
  const json = sub.toJSON();
  const { error } = await supabase.rpc('save_push_subscription', {
    p_household: household,
    p_person: person,
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
    p_time_zone: timeZone(),
    p_prefs: prefs,
  });
  if (error) {
    if (/save_push_subscription|schema cache|does not exist/i.test(error.message)) {
      throw new Error("La base n'est pas à jour : relancez le script supabase/schema.sql (version 4) dans Supabase.");
    }
    throw new Error(error.message);
  }
}

/** Demande la permission, abonne l'appareil et l'enregistre pour ce foyer et cette personne. */
export async function enableReminders(household: string, person: string, prefs: NotifyPrefs): Promise<void> {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    throw new Error(perm === 'denied'
      ? "Les notifications sont bloquées pour l'app. Autorisez-les dans les réglages du téléphone (Applications > Ménage > Notifications), puis réessayez."
      : 'Il faut accepter les notifications pour recevoir les rappels.');
  }
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(vapidKey) });
    } catch {
      throw new Error("Le service de notifications du téléphone n'a pas répondu. Vérifiez la connexion internet et réessayez.");
    }
  }
  await saveOnServer(sub, household, person, prefs);
  storePrefs(prefs);
}

/** Change les préférences (heures, types de rappels) de cet appareil. */
export async function updateReminders(household: string, person: string, prefs: NotifyPrefs): Promise<void> {
  storePrefs(prefs);
  const sub = await currentSubscription();
  if (sub) await saveOnServer(sub, household, person, prefs);
}

export async function disableReminders(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  if (supabase) await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

/** Demande au serveur une notification d'essai, pour vérifier toute la chaîne. */
export async function sendTest(): Promise<void> {
  if (!supabase) throw new Error("La synchronisation n'est pas activée.");
  const sub = await currentSubscription();
  if (!sub) throw new Error("Cet appareil n'est pas abonné.");
  const { data, error } = await supabase.functions.invoke('notify', { body: { endpoint: sub.endpoint } });
  if (error) {
    const msg = String((error as Error).message ?? error);
    if (/not found|404|Failed to send|FunctionsFetchError|FunctionsRelayError/i.test(msg)) {
      throw new Error("Le serveur de rappels ne répond pas. Dans Supabase › Edge Functions › notify : vérifiez que la fonction est déployée et que « Verify JWT » est désactivé dans ses réglages.");
    }
    // Le serveur a répondu avec une erreur : on montre sa raison (secret manquant, appareil pas abonné…)
    const res = (error as { context?: Response }).context;
    let detail = '';
    try {
      const body = res && typeof res.json === 'function' ? await res.clone().json() : null;
      detail = (body as { error?: string } | null)?.error ?? '';
    } catch {
      /* réponse illisible */
    }
    const status = res && typeof res.status === 'number' ? ` (code ${res.status})` : '';
    throw new Error(detail ? `Le serveur de rappels refuse : ${detail}${status}.` : msg + status);
  }
  if ((data as { result?: string } | null)?.result !== 'ok') throw new Error("L'envoi a échoué. Désactivez puis réactivez les rappels sur cet appareil.");
}

/**
 * Demande au serveur d'annoncer tout de suite au foyer ce qui vient d'y être fait (un mot laissé, une tâche
 * proposée), sans attendre son passage toutes les 5 minutes. Sans réponse, tant pis : le passage suivant s'en charge.
 */
export async function announceNow(household: string): Promise<void> {
  if (!supabase || !vapidKey) return;
  try {
    await supabase.functions.invoke('notify', { body: { household } });
  } catch {
    /* pas de réseau, fonction pas à jour : le passage programmé prendra le relais */
  }
}

/** Un nom stable pour cet appareil, pour dire au foyer qui a activé les notifications. */
export function deviceId(): string {
  const KEY = 'menage.device';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return 'appareil';
  }
}

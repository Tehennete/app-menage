import { useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { addDays } from '../engine/dates';
import { LOCAL, getState, useStoreInfo } from '../store';

/*
 * Sauvegarde d'un foyer sans compte : rien n'est copié ailleurs que sur l'appareil.
 * On propose donc, une fois par mois, d'exporter une sauvegarde.
 */

const LAST_KEY = 'menage.lastExport';
const SNOOZE_KEY = 'menage.backupSnooze';
const EVERY_DAYS = 30;

const get = (k: string): string | null => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* rien */
  }
};

/** Télécharge le foyer dans un fichier ; vrai si le navigateur l'a permis. */
export function exportBackup(today: ISODate): boolean {
  try {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `menage-sauvegarde-${today}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    set(LAST_KEY, today);
    return true;
  } catch {
    return false;
  }
}

/** Faut-il rappeler la sauvegarde ? (foyer sans compte, utilisé depuis deux semaines, rien depuis un mois) */
export function backupDue(state: AppState, scope: string, today: ISODate): boolean {
  if (scope !== LOCAL) return false;
  if (addDays(state.createdOn, 14) > today) return false;
  const last = get(LAST_KEY);
  const snooze = get(SNOOZE_KEY);
  if (snooze && snooze > today) return false;
  return !last || addDays(last, EVERY_DAYS) <= today;
}

export function BackupReminder({ state, today }: { state: AppState; today: ISODate }) {
  const { scope } = useStoreInfo();
  const [hidden, setHidden] = useState(false);
  if (hidden || !backupDue(state, scope, today)) return null;
  return (
    <section className="card col tight backupcard" role="status">
      <span className="px">Une sauvegarde ?</span>
      <span className="sub">Ce foyer n'a pas de compte : ses données ne sont que sur cet appareil. Un fichier de sauvegarde par mois évite de tout perdre si le téléphone casse.</span>
      <div className="grid2">
        <button type="button" className="btn small ok" onClick={() => { if (exportBackup(today)) setHidden(true); }}>Exporter</button>
        <button type="button" className="btn small" onClick={() => { set(SNOOZE_KEY, addDays(today, 7)); setHidden(true); }}>Plus tard</button>
      </div>
    </section>
  );
}

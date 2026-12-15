import { useEffect, useState } from 'react';
import type { NotifyPrefs } from '../notify/plan';
import { currentSubscription, disableReminders, enableReminders, loadNotifyPrefs, pushSupport, sendTest, updateReminders } from '../notify/client';
import { useMe, useSyncStatus } from '../sync/manager';

/** Réglage des rappels (notifications) pour cet appareil. */
export function RemindersPanel() {
  const st = useSyncStatus();
  const me = useMe();
  const support = pushSupport();
  const [on, setOn] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState<NotifyPrefs>(loadNotifyPrefs);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const household = st.current?.householdId ?? null;

  useEffect(() => {
    let alive = true;
    void currentSubscription().then((s) => alive && setOn(!!s));
    return () => {
      alive = false;
    };
  }, []);

  const run = async (job: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await job();
      if (ok) setMsg({ text: ok });
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      setBusy(false);
    }
  };

  if (support === 'no-key') return null;
  if (!household) {
    return (
      <div className="card col">
        <span className="sub">
          Les rappels sont envoyés par le serveur du foyer. Connectez-vous et mettez le foyer en ligne (« Compte et foyers ») pour les activer.
        </span>
      </div>
    );
  }
  if (support !== 'ok') {
    return (
      <div className="card col">
        <span className="sub">
          {support === 'ios-browser'
            ? "Sur iPhone, ajoutez d'abord l'app à l'écran d'accueil (Partager > Sur l'écran d'accueil), puis ouvrez-la depuis l'icône."
            : 'Ce navigateur ne sait pas recevoir de notifications. Sur Android, installez l\'app depuis Chrome.'}
        </span>
      </div>
    );
  }
  if (!me) return <div className="card col"><span className="sub">Choisissez d'abord qui utilise cet appareil.</span></div>;

  const change = (patch: Partial<NotifyPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    if (on) void run(() => updateReminders(household, me, next));
  };

  return (
    <div className="card col">
      {on ? (
        <>
          <label className="checkline">
            <input type="checkbox" checked={prefs.morning} onChange={(e) => change({ morning: e.target.checked })} />
            <span className="grow">Le matin, mes tâches du jour</span>
            <input className="input small time" type="time" aria-label="Heure du résumé du matin" value={prefs.morningAt} disabled={!prefs.morning} onChange={(e) => e.target.value && change({ morningAt: e.target.value })} />
          </label>
          <label className="checkline">
            <input type="checkbox" checked={prefs.fixed} onChange={(e) => change({ fixed: e.target.checked })} />
            <span className="grow">À l'heure des tâches à heure fixe ou à la suite d'une autre qui me reviennent (repas des animaux, étendre le linge...)</span>
          </label>
          <label className="checkline">
            <input type="checkbox" checked={prefs.evening} onChange={(e) => change({ evening: e.target.checked })} />
            <span className="grow">Le résumé du soir : ce qui reste, ce qui m'attend demain, les mots non lus</span>
            <input className="input small time" type="time" aria-label="Heure du résumé du soir" value={prefs.eveningAt} disabled={!prefs.evening} onChange={(e) => e.target.value && change({ eveningAt: e.target.value })} />
          </label>
          <div className="grid2">
            <button type="button" className="btn small" disabled={busy} onClick={() => void run(sendTest, 'Essai envoyé : la notification devrait arriver dans quelques secondes.')}>
              Envoyer un essai
            </button>
            <button type="button" className="btn small" disabled={busy} onClick={() => void run(async () => { await disableReminders(); setOn(false); }, 'Rappels coupés sur cet appareil.')}>
              Couper les rappels
            </button>
          </div>
        </>
      ) : (
        <>
          <span className="sub">Une notification le matin avec vos tâches, à l'heure des repas des animaux, et un résumé le soir (ce qui reste, demain, les mots non lus). Chaque appareil se règle à part.</span>
          <button type="button" className="btn primary" disabled={busy || on === null} onClick={() => void run(async () => { await enableReminders(household, me, prefs); setOn(true); }, 'Rappels activés sur cet appareil.')}>
            Activer les rappels
          </button>
        </>
      )}
      {msg ? <span className="hint" role="status" style={msg.bad ? { color: 'var(--urgent)' } : undefined}>{msg.text}</span> : null}
    </div>
  );
}

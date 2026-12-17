import { useEffect, useState } from 'react';
import type { AppState } from '../engine/types';
import { setPushDevice } from '../engine/actions';
import { incomeReminderOf } from '../engine/share';
import type { NotifyPrefs } from '../notify/plan';
import { currentSubscription, deviceId, disableReminders, enableReminders, loadNotifyPrefs, pushSupport, sendTest, updateReminders } from '../notify/client';
import { update } from '../store';
import { useMe, useSyncStatus } from '../sync/manager';
import { Avatar, peopleOf } from './common';

/**
 * Tient à jour, pour le foyer, si cet appareil reçoit les notifications de la personne qui l'utilise :
 * les autres voient ainsi qui sera prévenu d'un petit mot. Ne montre rien.
 */
export function PushPresence() {
  const st = useSyncStatus();
  const me = useMe();
  const household = st.current?.householdId ?? null;
  useEffect(() => {
    if (!me || !household || pushSupport() !== 'ok') return;
    let alive = true;
    void currentSubscription().then((sub) => alive && update((s) => setPushDevice(s, me, deviceId(), !!sub)));
    return () => {
      alive = false;
    };
  }, [me, household]);
  return null;
}

type Toggle = 'morning' | 'fixed' | 'evening' | 'care' | 'income' | 'notes' | 'swaps' | 'thanks';

/** Réglages, onglet Notifications : tout ce que cet appareil peut recevoir, type par type, et qui en reçoit dans le foyer. */
export function NotificationsPanel({ state }: { state: AppState }) {
  const st = useSyncStatus();
  const me = useMe();
  const support = pushSupport();
  const [on, setOn] = useState<boolean | null>(null);
  const [prefs, setPrefs] = useState<NotifyPrefs>(loadNotifyPrefs);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const household = st.current?.householdId ?? null;
  const people = peopleOf(state);

  useEffect(() => {
    let alive = true;
    void currentSubscription().then((s) => alive && setOn(!!s));
    return () => {
      alive = false;
    };
  }, []);

  // Le foyer voit qui a activé les notifications : on tient cette liste à jour pour cet appareil
  useEffect(() => {
    if (on === null || !me || !household) return;
    update((s) => setPushDevice(s, me, deviceId(), on));
  }, [on, me, household]);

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

  if (support === 'no-key') return <div className="card col"><span className="sub">Les notifications ne sont pas disponibles dans cette version de l'app.</span></div>;
  if (!household) {
    return (
      <div className="card col">
        <span className="sub">
          Les notifications sont envoyées par le serveur du foyer. Connectez-vous et mettez le foyer en ligne (onglet Foyer, « Compte et foyers ») pour les activer.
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
  const check = (key: Toggle, label: string) => (
    <label className="checkline">
      <input type="checkbox" checked={prefs[key]} onChange={(e) => change({ [key]: e.target.checked })} />
      <span className="grow">{label}</span>
    </label>
  );
  const hasPets = state.animals.length > 0;
  const hasIncome = incomeReminderOf(state) !== null;
  const morningUsed = prefs.morning || (hasPets && prefs.care) || (hasIncome && prefs.income);

  return (
    <>
      <div className="card col">
        {on ? (
          <>
            <span className="px">Activées sur cet appareil</span>
            <span className="sub">Chaque appareil se règle à part : ce que vous cochez ici ne change rien pour les autres.</span>
            <div className="grid2">
              <button type="button" className="btn small" disabled={busy} onClick={() => void run(sendTest, 'Essai envoyé : la notification devrait arriver dans quelques secondes.')}>
                Envoyer un essai
              </button>
              <button type="button" className="btn small" disabled={busy} onClick={() => void run(async () => { await disableReminders(); setOn(false); }, 'Notifications coupées sur cet appareil.')}>
                Tout couper
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="sub">Vos tâches du matin, l'heure des repas des animaux, un petit mot qu'on vous laisse... Vous choisirez ensuite ce que vous voulez recevoir sur cet appareil.</span>
            <button type="button" className="btn primary" disabled={busy || on === null} onClick={() => void run(async () => { await enableReminders(household, me, prefs); setOn(true); }, 'Notifications activées sur cet appareil.')}>
              Activer les notifications
            </button>
          </>
        )}
        {msg ? <span className="hint" role="status" style={msg.bad ? { color: 'var(--urgent)' } : undefined}>{msg.text}</span> : null}
      </div>

      {on ? (
        <>
          <h3>Le matin</h3>
          <div className="card col">
            <label className="checkline">
              <span className="grow">À quelle heure</span>
              <input className="input small time" type="time" aria-label="Heure des notifications du matin" value={prefs.morningAt} disabled={!morningUsed} onChange={(e) => e.target.value && change({ morningAt: e.target.value })} />
            </label>
            {check('morning', 'Mes tâches du jour')}
            {hasPets ? check('care', 'Les soins des animaux à prévoir (vaccin, vermifuge...)') : null}
            {hasIncome ? check('income', 'Le jour où mettre à jour les revenus') : null}
          </div>

          <h3>Dans la journée</h3>
          <div className="card col">
            {check('fixed', "À l'heure des tâches à heure fixe ou à la suite d'une autre qui me reviennent (repas des animaux, étendre le linge...). Une suite pas encore cochée est rappelée une seconde fois, 30 minutes plus tard.")}
          </div>

          <h3>Le soir</h3>
          <div className="card col">
            <label className="checkline">
              <input type="checkbox" checked={prefs.evening} onChange={(e) => change({ evening: e.target.checked })} />
              <span className="grow">Le résumé : ce qui reste, ce qui m'attend demain, les mots non lus</span>
              <input className="input small time" type="time" aria-label="Heure du résumé du soir" value={prefs.eveningAt} disabled={!prefs.evening} onChange={(e) => e.target.value && change({ eveningAt: e.target.value })} />
            </label>
          </div>

          {people.length > 1 ? (
            <>
              <h3>Entre nous</h3>
              <div className="card col">
                {check('notes', "Un petit mot qu'on me laisse")}
                {check('swaps', "Une tâche qu'on me propose, et la réponse à mes propositions")}
                {check('thanks', 'Un merci')}
                <span className="sub">Annoncé dans la minute en général, au plus tard cinq minutes après.</span>
              </div>
            </>
          ) : null}
        </>
      ) : null}

      {people.length > 1 ? (
        <>
          <h3>Dans le foyer</h3>
          <div className="card col">
            {people.map((p) => {
              const active = (p.pushDevices ?? []).length > 0;
              return (
                <span key={p.id} className="checkline">
                  <Avatar person={p} size={24} />
                  <span className="grow">{p.name}{p.id === me ? ' (vous)' : ''}</span>
                  {active ? <span className="tag" style={{ color: 'var(--ok)', marginRight: 0 }}>Activées</span> : <span className="sub">Pas encore activées</span>}
                </span>
              );
            })}
            {people.some((p) => !(p.pushDevices ?? []).length) ? (
              <span className="sub">Sans notifications activées sur son téléphone, une personne ne reçoit ni rappels ni petits mots : c'est à régler sur son appareil, dans Réglages, onglet Notifications.</span>
            ) : null}
          </div>
        </>
      ) : null}
    </>
  );
}

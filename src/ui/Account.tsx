import { useState } from 'react';
import type { AppState, PersonId } from '../engine/types';
import { HOME_KINDS, uid } from '../engine/actions';
import { LOCAL, getState, peekScope, useStoreInfo } from '../store';
import {
  chooseData, enterHousehold, newInviteCode, openHousehold, previewHousehold, publishHousehold, quitHousehold, signIn, signOut, signUp, syncNow,
  useMe, useSyncStatus,
} from '../sync/manager';
import type { HouseholdPeek } from '../sync/client';
import { Field, peopleOf } from './common';
import { Cat, type Fur } from './sprites';

const kindLabel = (k: string) => HOME_KINDS.find((x) => x.id === k)?.label ?? '';
const prettyCode = (c: string) => c.slice(0, 4) + '-' + c.slice(4);

/** Connexion ou création de compte. */
export function AccountForm({ intro }: { intro?: string }) {
  const [mail, setMail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (mode: 'in' | 'up') => {
    if (!mail.trim() || !password) {
      setMessage("Renseignez l'e-mail et le mot de passe.");
      return;
    }
    setBusy(true);
    setMessage('');
    if (mode === 'in') setMessage(await signIn(mail, password));
    else {
      const res = await signUp(mail, password);
      setMessage(res.error || (res.confirm ? 'Un e-mail de confirmation vient de partir. Cliquez sur son lien, puis connectez-vous ici.' : ''));
    }
    setBusy(false);
  };
  return (
    <form className="col" onSubmit={(e) => { e.preventDefault(); void run('in'); }}>
      {intro ? <span className="sub">{intro}</span> : null}
      <Field label="E-mail">
        <input className="input" type="email" autoComplete="username" value={mail} onChange={(e) => setMail(e.target.value)} />
      </Field>
      <Field label="Mot de passe" hint="6 caractères au moins.">
        <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </Field>
      <div className="grid2">
        <button type="submit" className="btn primary" disabled={busy}>Se connecter</button>
        <button type="button" className="btn" disabled={busy} onClick={() => void run('up')}>Créer mon compte</button>
      </div>
      {message ? <p className="note" role="status">{message}</p> : null}
    </form>
  );
}

/** Rejoindre un foyer avec son code : on voit son nom et ses personnes, puis on choisit qui on est. */
export function JoinForm({ onDone }: { onDone?: () => void }) {
  const [code, setCode] = useState('');
  const [peek, setPeek] = useState<HouseholdPeek | null>(null);
  const [newName, setNewName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const look = async () => {
    setBusy(true);
    setMessage('');
    const res = await previewHousehold(code);
    if (typeof res === 'string') setMessage(res);
    else setPeek(res);
    setBusy(false);
  };
  const join = async (person: PersonId, name?: string) => {
    setBusy(true);
    const err = await enterHousehold(code, person, name);
    setBusy(false);
    if (err) setMessage(err);
    else onDone?.();
  };
  if (!peek) {
    return (
      <form className="col" onSubmit={(e) => { e.preventDefault(); if (code.trim()) void look(); }}>
        <div className="roomedit">
          <input className="input code" aria-label="Code du foyer" placeholder="ABCD-EFGH" autoCapitalize="characters" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
          <button type="submit" className="btn primary" disabled={busy || !code.trim()}>Voir</button>
        </div>
        {message ? <p className="note" role="status">{message}</p> : null}
      </form>
    );
  }
  const free = peek.people.filter((p) => !p.taken);
  // Un pseudo qui correspond à une personne déjà prévue dans le foyer : c'est elle
  const norm = (t: string) => t.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const joinAs = () => {
    const name = newName.trim();
    if (!name) return;
    const same = free.find((p) => norm(p.name) === norm(name));
    if (same) void join(same.id);
    else void join(uid().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32), name);
  };
  return (
    <div className="col">
      <span className="px">{peek.name}</span>
      <span className="sub">{kindLabel(peek.kind)} · {peek.people.length} personne{peek.people.length > 1 ? 's' : ''}.</span>
      <form className="roomedit" onSubmit={(e) => { e.preventDefault(); joinAs(); }}>
        <input className="input" aria-label="Votre pseudo" placeholder="Votre pseudo" autoComplete="nickname" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="btn primary" disabled={busy || !newName.trim()}>Rejoindre</button>
      </form>
      <span className="hint">Votre nom dans l'app : prénom, surnom, ce que vous voulez.</span>
      {free.length ? (
        <>
          <span className="sub">Déjà prévu dans ce foyer ? Choisissez-vous :</span>
          {free.map((p) => (
            <button key={p.id} type="button" className="btn" disabled={busy} onClick={() => void join(p.id)}>
              <Cat fur={(p.fur as Fur) || 'gris'} size={24} />
              <span>Je suis {p.name}</span>
            </button>
          ))}
        </>
      ) : null}
      {peek.people.filter((p) => p.taken).length ? (
        <span className="hint">Déjà un compte : {peek.people.filter((p) => p.taken).map((p) => p.name).join(', ')}.</span>
      ) : null}
      <button type="button" className="linkbtn" onClick={() => { setPeek(null); setMessage(''); }}>Autre code</button>
      {message ? <p className="note" role="status">{message}</p> : null}
    </div>
  );
}

/** Comptes, foyers et synchronisation, dans les réglages. */
export function HouseholdsPanel({ state, onNewHome }: { state: AppState; onNewHome: () => void }) {
  const st = useSyncStatus();
  const me = useMe();
  const { scope } = useStoreInfo();
  const [joining, setJoining] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    setMessage(await fn());
    setBusy(false);
  };

  if (st.phase === 'off') {
    return <p className="sub">La synchronisation n'est pas activée dans cette version : les données restent sur cet appareil.</p>;
  }
  if (st.phase === 'signed-out') {
    return <AccountForm intro="Avec un compte, vos données se synchronisent entre vos appareils et avec les autres personnes du foyer. Chacun son compte ; les plus jeunes peuvent s'en passer." />;
  }

  const account = (
    <div className="spread wrap">
      <span className="sub">Connecté : {st.email}</span>
      <button type="button" className="btn small" onClick={() => void signOut()}>Se déconnecter</button>
    </div>
  );
  if (st.phase === 'loading') return <div className="col">{account}<span className="sub">Chargement de vos foyers...</span></div>;

  const cur = st.current;
  const others = st.households.filter((h) => h.householdId !== scope);
  const local = scope !== LOCAL ? peekScope(LOCAL) : null;
  const waiting = st.pending > 0 ? `${st.pending} modification${st.pending > 1 ? 's' : ''} en attente` : '';
  const time = st.lastSync ? new Date(st.lastSync).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  let text = 'À jour' + (time ? `, dernière synchronisation à ${time}.` : '.');
  let color = 'var(--ok)';
  if (st.phase === 'syncing') { text = 'Synchronisation en cours...'; color = 'var(--muted)'; }
  else if (st.phase === 'offline') { text = 'Hors ligne' + (waiting ? ` : ${waiting}, envoi au retour du réseau.` : '.'); color = 'var(--todo)'; }
  else if (st.phase === 'error') { text = `La synchronisation a échoué${waiting ? ` (${waiting})` : ''}. Nouvel essai automatique dans quelques instants.`; color = 'var(--urgent)'; }

  return (
    <div className="col">
      {account}

      {st.phase === 'choose' ? (
        <div className="col">
          <p className="note warn">Ce foyer contient déjà des données, et cet appareil aussi. Lesquelles garder ? Les autres seront remplacées.</p>
          <div className="grid2">
            <button type="button" className="btn" onClick={() => chooseData('remote')}>Celles du foyer</button>
            <button type="button" className="btn" onClick={() => chooseData('local')}>Celles de cet appareil</button>
          </div>
        </div>
      ) : cur ? (
        <div className="card col">
          <div className="spread">
            <span className="px">{cur.name}</span>
            <span className="sub">{kindLabel(cur.kind)}</span>
          </div>
          <b style={{ color, fontSize: 13 }} role="status">{text}</b>
          {st.phase === 'error' && st.error ? <span className="hint">Détail : {st.error}</span> : null}
          <div className="invite">
            <span className="sub">Code pour rejoindre ce foyer :</span>
            <span className="px invite-code">{prettyCode(cur.inviteCode)}</span>
            <span className="hint">À donner à qui doit rejoindre le foyer. Chacun choisit ensuite qui il est.</span>
          </div>
          <div className="grid2">
            <button type="button" className="btn small" onClick={syncNow}>Synchroniser</button>
            <button type="button" className="btn small" disabled={busy} onClick={() => void act(() => newInviteCode(cur.householdId))}>Nouveau code</button>
          </div>
          {confirmLeave ? (
            <div className="confirm-row">
              <span className="sub grow">Quitter « {cur.name} » sur ce compte ? Le foyer reste pour les autres.</span>
              <button type="button" className="btn small danger" onClick={() => { setConfirmLeave(false); void act(() => quitHousehold(cur.householdId)); }}>Quitter</button>
              <button type="button" className="btn small" onClick={() => setConfirmLeave(false)}>Annuler</button>
            </div>
          ) : (
            <button type="button" className="linkbtn" onClick={() => setConfirmLeave(true)}>Quitter ce foyer</button>
          )}
        </div>
      ) : (
        <div className="card col">
          <span className="px">{state.home.name}</span>
          <span className="sub">Ce foyer n'existe que sur cet appareil.</span>
          <button
            type="button"
            className="btn primary"
            disabled={busy}
            onClick={() => void act(() => publishHousehold(getState(), me ?? peopleOf(state)[0].id))}
          >
            Mettre ce foyer en ligne
          </button>
          <span className="hint">Il sera synchronisé, et vous aurez un code pour inviter les autres.</span>
        </div>
      )}

      {others.length || local ? (
        <div className="col">
          <span className="field-label">Vos autres foyers</span>
          {others.map((h) => (
            <div className="histrow" key={h.householdId}>
              <div className="col tight grow">
                <span>{h.name}</span>
                <span className="sub">{kindLabel(h.kind)}</span>
              </div>
              <button type="button" className="btn small" onClick={() => void openHousehold(h.householdId)}>Ouvrir</button>
            </div>
          ))}
          {local ? (
            <div className="histrow">
              <div className="col tight grow">
                <span>{local.home.name}</span>
                <span className="sub">Sur cet appareil seulement</span>
              </div>
              <button type="button" className="btn small" onClick={() => void openHousehold(LOCAL)}>Ouvrir</button>
            </div>
          ) : null}
        </div>
      ) : null}

      {joining ? (
        <div className="card col">
          <b>Rejoindre un foyer</b>
          <JoinForm onDone={() => setJoining(false)} />
          <button type="button" className="btn small" onClick={() => setJoining(false)}>Annuler</button>
        </div>
      ) : (
        <div className="grid2">
          <button type="button" className="btn small" onClick={() => setJoining(true)}>Rejoindre un foyer</button>
          <button type="button" className="btn small" onClick={onNewHome}>Créer un autre foyer</button>
        </div>
      )}
      {message ? <p className="note" role="status">{message}</p> : null}
    </div>
  );
}

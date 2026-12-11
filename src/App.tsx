import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { indexLog } from './engine/engine';
import { ensureWeek, pruneSwaps } from './engine/actions';
import { LOCAL, setDeviceMe, setScope, update, useAppState, useStoreInfo, useToday } from './store';
import { publishHousehold, signOut, useMe, useSyncStatus } from './sync/manager';
import { supabase } from './sync/client';
import { type Modal } from './ui/common';
import { Cat, Icon, type IconName } from './ui/sprites';
import { Today } from './ui/Today';
import { Rooms } from './ui/Rooms';
import { Week } from './ui/Week';
import { Onboarding } from './ui/Onboarding';
import { AccountForm, JoinForm } from './ui/Account';
import { AnimalSheet } from './ui/Animals';
import { MedalCeremony } from './ui/Ceremony';
import { Together, togetherLabel } from './ui/Together';
import { Courses } from './ui/Courses';
import { Overview } from './ui/Overview';
import { ExpenseSheet, Finances, TagSheet } from './ui/Finances';
import { unreadNotes } from './engine/together';
import { OneOffSheet, SettingsSheet, TaskEditor, TaskSheet } from './ui/Sheets';

type Tab = 'menage' | 'courses' | 'finances' | 'nous' | 'bilan';
type Sub = 'today' | 'rooms' | 'week';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'menage', label: 'Ménage', icon: 'broom' },
  { id: 'courses', label: 'Courses', icon: 'cart' },
  { id: 'finances', label: 'Finances', icon: 'coin' },
  { id: 'nous', label: 'Nous', icon: 'us' },
  { id: 'bilan', label: 'Bilan', icon: 'bilan' },
];

const PAGE_ORDER = ['menage:today', 'menage:rooms', 'menage:week', 'courses', 'finances', 'nous', 'bilan'];

const SUBS: { id: Sub; label: string; icon: IconName }[] = [
  { id: 'today', label: "Aujourd'hui", icon: 'today' },
  { id: 'rooms', label: 'Pièces', icon: 'rooms' },
  { id: 'week', label: 'Semaine', icon: 'week' },
];

/** Premier lancement : rejoindre un foyer existant avec son code. */
function JoinScreen({ onBack }: { onBack: () => void }) {
  const st = useSyncStatus();
  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">Bienvenue</span>
          <h1>Rejoindre un foyer</h1>
        </div>
        <button type="button" className="iconbtn" aria-label="Retour" onClick={onBack}><Icon name="close" size={16} /></button>
      </header>
      {st.phase === 'signed-out' ? (
        <AccountForm intro="Connectez-vous, ou créez votre compte, puis saisissez le code reçu." />
      ) : (
        <>
          <span className="sub">Connecté : {st.email}</span>
          <JoinForm />
        </>
      )}
    </div>
  );
}

/** Foyer en ligne dont les données ne sont pas encore arrivées sur l'appareil. */
function Loading() {
  const st = useSyncStatus();
  return (
    <div className="screen">
      <div className="card cat-scene">
        <Cat fur="gris" mood="sleep" size={56} />
        <div className="col tight grow">
          <span className="px">Chargement du foyer...</span>
          <span className="sub">{st.phase === 'error' || st.phase === 'offline' ? 'Connexion impossible pour le moment. Nouvel essai dans quelques instants.' : 'Les données arrivent.'}</span>
        </div>
      </div>
      <button type="button" className="btn" onClick={() => setScope(LOCAL)}>Revenir à cet appareil</button>
      {st.email ? <button type="button" className="linkbtn" onClick={() => void signOut()}>Se déconnecter</button> : null}
    </div>
  );
}

export function App() {
  const state = useAppState();
  const { scope, ready } = useStoreInfo();
  const st = useSyncStatus();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('menage');
  const [sub, setSub] = useState<Sub>('today');
  // Transition entre les pages : la nouvelle arrive du côté de son onglet
  const page = tab === 'menage' ? 'menage:' + sub : tab;
  const prevPage = useRef(page);
  const dir = useRef<'from-right' | 'from-left'>('from-right');
  if (prevPage.current !== page) {
    dir.current = PAGE_ORDER.indexOf(page) > PAGE_ORDER.indexOf(prevPage.current) ? 'from-right' : 'from-left';
    prevPage.current = page;
  }
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [page]);
  const [modal, setModal] = useState<Modal | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const idx = useMemo(() => indexLog(state.log), [state.log]);
  const close = useCallback(() => setModal(null), []);
  const me = useMe();
  const unread = me ? unreadNotes(state, me).length : 0;

  // Nouvelle semaine : on fige ce que chacun avait prévu, pour les médailles
  useEffect(() => {
    if (ready) update((s) => pruneSwaps(ensureWeek(s, today), today));
  }, [today, ready, scope]);

  if (!ready) {
    if (scope !== LOCAL) return <Loading />;
    if (joining) return <JoinScreen onBack={() => setJoining(false)} />;
    return (
      <Onboarding
        onJoin={supabase ? () => setJoining(true) : undefined}
        onDone={(s, me) => {
          setScope(LOCAL, s);
          setDeviceMe(me, LOCAL);
        }}
      />
    );
  }

  if (modal?.kind === 'newHome') {
    // Un foyer de plus : il faut un compte, chaque foyer vit alors en ligne
    if (st.phase === 'signed-out' || st.phase === 'off') {
      return (
        <div className="screen">
          <header className="head">
            <div className="head-text"><h1>Un autre foyer</h1></div>
            <button type="button" className="iconbtn" aria-label="Annuler" onClick={close}><Icon name="close" size={16} /></button>
          </header>
          <p className="sub">Pour avoir plusieurs foyers (par exemple un enfant entre deux maisons), connectez-vous : chaque foyer vit alors en ligne, avec ses propres membres.</p>
          {st.phase === 'signed-out' ? <AccountForm /> : null}
        </div>
      );
    }
    return (
      <>
        <Onboarding
          onCancel={close}
          onDone={(s, me) => {
            setError('');
            void publishHousehold(s, me).then((err) => (err ? setError(err) : close()));
          }}
        />
        {error ? <p className="note warn">{error}</p> : null}
      </>
    );
  }

  return (
    <div className="app">
      <main>
        {tab === 'menage' ? (
          <>
            <div className="subnav" role="tablist" aria-label="Ménage">
              {SUBS.map((s) => (
                <button type="button" role="tab" key={s.id} className={'subbtn' + (s.id === sub ? ' on' : '')} aria-selected={s.id === sub} onClick={() => setSub(s.id)}>
                  <Icon name={s.icon} size={16} />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
            <div key={page} className={'page ' + dir.current}>
              {sub === 'today' ? <Today state={state} today={today} idx={idx} open={setModal} /> : null}
              {sub === 'rooms' ? <Rooms state={state} today={today} idx={idx} open={setModal} /> : null}
              {sub === 'week' ? <Week state={state} today={today} idx={idx} /> : null}
            </div>
          </>
        ) : (
          <div key={page} className={'page ' + dir.current}>
            {tab === 'courses' ? <Courses state={state} /> : null}
            {tab === 'finances' ? <Finances state={state} today={today} open={setModal} /> : null}
            {tab === 'nous' ? <Together state={state} /> : null}
            {tab === 'bilan' ? <Overview state={state} today={today} usLabel={togetherLabel(state)} /> : null}
          </div>
        )}
      </main>

      {modal ? null : <MedalCeremony state={state} today={today} />}

      <nav className="nav" aria-label="Navigation">
        {TABS.map((t) => (
          <button type="button" key={t.id} className={'navbtn' + (t.id === tab ? ' on' : '')} aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={24} />
            <span>{t.id === 'nous' ? togetherLabel(state) : t.label}</span>
            {t.id === 'nous' && unread ? <span className="navdot" aria-label={`${unread} mot${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}`}>{unread}</span> : null}
          </button>
        ))}
      </nav>

      {modal?.kind === 'task' ? <TaskSheet state={state} today={today} idx={idx} id={modal.id} open={setModal} close={close} /> : null}
      {modal?.kind === 'edit' ? <TaskEditor key={modal.id ?? 'new'} state={state} today={today} id={modal.id} roomId={modal.roomId} close={close} /> : null}
      {modal?.kind === 'oneoff' ? <OneOffSheet state={state} today={today} close={close} /> : null}
      {modal?.kind === 'expense' ? <ExpenseSheet key={modal.id ?? 'new-' + modal.type} state={state} today={today} id={modal.id} type={modal.type} open={setModal} close={close} /> : null}
      {modal?.kind === 'tags' ? <TagSheet state={state} close={close} /> : null}
      {modal?.kind === 'animal' ? <AnimalSheet key={modal.id ?? 'new'} state={state} today={today} idx={idx} id={modal.id} open={setModal} close={close} /> : null}
      {modal?.kind === 'settings' ? <SettingsSheet state={state} today={today} open={setModal} close={close} /> : null}
    </div>
  );
}


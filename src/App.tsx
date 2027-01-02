import { type CSSProperties, Suspense, lazy, useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { indexLog, rememberDay, roomsState } from './engine/engine';
import { materializeRecurring } from './engine/share';
import { ensureWeek, pruneSwaps } from './engine/actions';
import { LOCAL, setDeviceMe, setScope, update, useAppState, useStoreInfo, useToday } from './store';
import { publishHousehold, signOut, useMe, useSyncStatus } from './sync/manager';
import { supabase } from './sync/client';
import { type Modal, leaveBlocked, useWide } from './ui/common';
import { Cat, Icon, type IconName } from './ui/sprites';
import { NavIcon } from './ui/navAnim';
import { Today } from './ui/Today';
import { HolidaySheet } from './ui/Holidays';
import { AddSheet } from './ui/AddSheet';
import { FreshSheet } from './ui/Late';
import { Rooms } from './ui/Rooms';
import { warmRooms } from './ui/Apartment';
import { decoMix, useSeason } from './ui/season';
import { PushPresence } from './ui/Reminders';
import { SeasonArena, SeasonSky } from './ui/SeasonUI';
import { Week } from './ui/Week';
import { Onboarding } from './ui/Onboarding';
import { AccountForm, JoinForm } from './ui/Account';
import { AnimalSheet } from './ui/Animals';
import { MedalCeremony } from './ui/Ceremony';
import { UpdateBar } from './ui/UpdateBar';
import { Together, togetherLabel } from './ui/Together';
import { Courses } from './ui/Courses';
// Pages moins visitées : chargées à la première visite (démarrage plus léger)
const Overview = lazy(() => import('./ui/Overview').then((m) => ({ default: m.Overview })));
const Finances = lazy(() => import('./ui/Finances').then((m) => ({ default: m.Finances })));
const ExpenseSheet = lazy(() => import('./ui/Finances').then((m) => ({ default: m.ExpenseSheet })));
const TagSheet = lazy(() => import('./ui/Finances').then((m) => ({ default: m.TagSheet })));
const TricountSheet = lazy(() => import('./ui/Finances').then((m) => ({ default: m.TricountSheet })));
const IncomeSheet = lazy(() => import('./ui/Share').then((m) => ({ default: m.IncomeSheet })));
const RecurringSheet = lazy(() => import('./ui/Share').then((m) => ({ default: m.RecurringSheet })));
import { unreadNotes } from './engine/together';
import { OneOffSheet, SettingsSheet, TaskEditor, TaskSheet, TimeSheet, WhenSheet } from './ui/Sheets';
import { useSwipe } from './ui/swipe';
import { Tour, initTour, useTourWanted } from './ui/tour';

type Tab = 'menage' | 'courses' | 'finances' | 'nous' | 'bilan';
type Sub = 'today' | 'rooms' | 'week';
/** Les onglets du bas (leurs icônes animées sont dans ui/navAnim). */
const TABS: { id: Tab; label: string }[] = [
  { id: 'menage', label: 'Ménage' },
  { id: 'courses', label: 'Courses' },
  { id: 'finances', label: 'Finances' },
  { id: 'nous', label: 'Nous' },
  { id: 'bilan', label: 'Bilan' },
];

const PAGE_ORDER = ['menage:today', 'menage:rooms', 'menage:week', 'courses', 'finances', 'nous', 'bilan'];
/** Rang d'une page pour le sens de la transition (une pièce ouverte vient juste après la liste des pièces). */
const pageRank = (page: string) => (page.startsWith('menage:rooms:') ? 1.5 : PAGE_ORDER.indexOf(page));

/* ---------- Navigation : chaque page et chaque fenêtre ouverte est une étape de l'historique ---------- */

interface Nav {
  tab: Tab;
  sub: Sub;
  /** Pièce ouverte (« global » pour tout le logement), undefined pour la liste. */
  room?: string;
  modal: Modal | null;
}
const ROOT: Nav = { tab: 'menage', sub: 'today', modal: null };

/**
 * Le bouton ou le geste « retour » d'Android (et le retour du navigateur) ferme la fenêtre ouverte,
 * revient à la page précédente, et ne quitte l'app qu'à la deuxième pression depuis l'accueil.
 */
function useNav() {
  // Au rechargement, on retrouve la page, mais pas une fenêtre restée ouverte
  const read = (): Nav => {
    const n = (history.state as { nav?: Nav } | null)?.nav;
    return n ? { ...n, modal: null } : ROOT;
  };
  const [nav, setNav] = useState<Nav>(read);
  const navRef = useRef(nav);
  navRef.current = nav;
  const [exitHint, setExitHint] = useState(false);

  useEffect(() => {
    // Une entrée « garde » sous l'accueil : y revenir prévient avant de quitter
    const first = history.state as { nav?: Nav; guard?: boolean } | null;
    if (!first?.nav) {
      history.replaceState({ nav: ROOT, guard: true }, '');
      history.pushState({ nav: ROOT }, '');
    } else if (first.nav.modal) history.replaceState({ ...first, nav: { ...first.nav, modal: null } }, '');
    let timer: number | undefined;
    const onPop = (e: PopStateEvent) => {
      const st = e.state as { nav?: Nav; guard?: boolean } | null;
      // Une fenêtre avec des modifications non enregistrées : on reste, elle demande quoi faire
      if (navRef.current.modal && !st?.nav?.modal && leaveBlocked(() => history.back())) {
        history.pushState({ nav: navRef.current }, '');
        return;
      }
      setNav(st?.nav ?? ROOT);
      if (st?.guard) {
        setExitHint(true);
        window.clearTimeout(timer);
        // Sans deuxième pression, on remet la garde en place
        timer = window.setTimeout(() => {
          setExitHint(false);
          if ((history.state as { guard?: boolean } | null)?.guard) history.pushState({ nav: ROOT }, '');
        }, 2500);
      } else setExitHint(false);
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.clearTimeout(timer);
    };
  }, []);

  const go = useCallback((patch: Partial<Nav>, replace = false) => {
    const cur = navRef.current;
    const next: Nav = { ...cur, ...patch };
    if ('room' in patch && patch.room === undefined) delete next.room;
    if (JSON.stringify(next) === JSON.stringify(cur)) return;
    // Passer d'une fenêtre à une autre remplace l'étape : « retour » ferme la fenêtre
    // (sauf sur l'entrée « garde », qu'on laisse toujours en dessous).
    // La visite guidée remplace aussi : elle tient en une seule étape de l'historique.
    const st = history.state as { guard?: boolean } | null;
    if ((replace || (cur.modal && patch.modal)) && !st?.guard) history.replaceState({ ...(replace ? st : null), nav: next }, '');
    else history.pushState({ nav: next }, '');
    navRef.current = next;
    setNav(next);
    setExitHint(false);
  }, []);

  const openModal = useCallback((m: Modal | null) => go({ modal: m }), [go]);
  const closeModal = useCallback(() => {
    if (!navRef.current.modal) return;
    if ((history.state as { nav?: Nav } | null)?.nav?.modal) history.back();
    else go({ modal: null });
  }, [go]);
  /** Retour dans l'app (bouton « retour » d'une page). */
  const back = useCallback(() => {
    const st = history.state as { nav?: Nav; guard?: boolean } | null;
    if (st?.nav && !st.guard) history.back();
    else go({ room: undefined });
  }, [go]);
  return { nav, go, openModal, closeModal, back, exitHint };
}

const SUBS: { id: Sub; label: string; icon: IconName }[] = [
  { id: 'today', label: "Aujourd'hui", icon: 'today' },
  { id: 'rooms', label: 'Pièces', icon: 'rooms' },
  { id: 'week', label: 'Semaine', icon: 'week' },
];
/** Sur grand écran, Aujourd'hui et Pièces s'affichent ensemble. */
const SUBS_WIDE: { id: Sub; label: string; icon: IconName }[] = [
  { id: 'today', label: "Aujourd'hui et pièces", icon: 'today' },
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
  const { nav, go, openModal, closeModal, back, exitHint } = useNav();
  const { tab, sub, modal } = nav;
  // La visite guidée : au premier lancement sur cet appareil, ou relancée depuis les réglages
  useState(() => initTour(ready));
  const tour = useTourWanted() && ready && !modal;
  const room = nav.room === undefined ? undefined : nav.room === 'global' ? null : nav.room;
  // Arriver sur Ménage (ou toucher Ménage) montre toujours Aujourd'hui
  const setTab = (t: Tab) => go({ tab: t, room: undefined, modal: null, ...(t === 'menage' ? { sub: 'today' as Sub } : {}) });
  // Balayer : le tiers bas change de page, le haut change d'onglet dans la page (voir swipe.ts)
  useSwipe(
    {
      has: (step) => !!TABS[TABS.findIndex((x) => x.id === tab) + step],
      go: (step) => {
        const next = TABS[TABS.findIndex((x) => x.id === tab) + step];
        if (next) setTab(next.id);
      },
    },
    !modal && !tour,
  );
  const setSub = (x: Sub) => go({ sub: x, room: undefined, modal: null });
  const setModal = openModal;
  // Transition entre les pages : la nouvelle arrive du côté de son onglet
  const page = tab === 'menage' ? 'menage:' + sub + (sub === 'rooms' && nav.room !== undefined ? ':' + nav.room : '') : tab;
  // Le décor de saison des cadres change un peu d'une page à l'autre
  const deco = decoMix(page);
  const prevPage = useRef(page);
  const dir = useRef<'from-right' | 'from-left'>('from-right');
  if (prevPage.current !== page) {
    dir.current = pageRank(page) > pageRank(prevPage.current) ? 'from-right' : 'from-left';
    prevPage.current = page;
  }
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [page]);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const idx = useMemo(() => indexLog(state.log), [state.log]);
  const wide = useWide();
  // Les dépenses récurrentes arrivées à échéance s'ajoutent (une fois chacune)
  useEffect(() => {
    if (state.recurring?.length) update((s) => materializeRecurring(s, today, Date.now()));
  }, [today, state.recurring]);
  // Le thème de saison de cet appareil (ou celui qu'on essaie dans l'arène)
  const season = useSeason(today);
  // Les dessins des pièces sont préparés au repos : la page Pièces s'ouvre sans attendre
  useEffect(() => {
    const t = setTimeout(() => { const r = roomsState(state, today, idx); warmRooms(state, [...r.rooms, r.global], season); }, 1500);
    return () => clearTimeout(t);
  }, [state, today, idx, season]);
  const close = closeModal;
  const me = useMe();
  const unread = me ? unreadNotes(state, me).length : 0;

  // Nouvelle semaine : on fige ce que chacun avait prévu, pour les médailles
  useEffect(() => {
    if (ready) update((s) => pruneSwaps(ensureWeek(s, today), today));
  }, [today, ready, scope]);

  // Qui a quoi aujourd'hui, noté une fois l'écran stable : demain, ce qui n'est pas fait reste à la même personne.
  // (au plus trois fois la même réponse par ouverture : deux versions de l'app ne peuvent pas se répondre sans fin)
  const notedDays = useRef(new Map<string, number>());
  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(() => {
      update((s) => {
        const next = rememberDay(s, today);
        if (next === s) return s;
        const key = JSON.stringify(next.owners?.find((o) => o.date === today) ?? today);
        const n = notedDays.current.get(key) ?? 0;
        notedDays.current.set(key, n + 1);
        return n < 3 ? next : s;
      });
    }, 1500);
    return () => clearTimeout(t);
  }, [state, ready, today]);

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
      <SeasonSky season={season} />
      <PushPresence />
      <main>
        {tab === 'menage' ? (
          <>
            <div
              className={'subnav' + (wide ? ' two' : '')}
              role="tablist"
              aria-label="Ménage"
              style={{ '--n': (wide ? SUBS_WIDE : SUBS).length, '--i': Math.max(0, (wide ? SUBS_WIDE : SUBS).findIndex((s) => s.id === sub || (wide && s.id === 'today' && sub === 'rooms'))) } as CSSProperties}
            >
              <span className="subpill" aria-hidden="true" />
              {(wide ? SUBS_WIDE : SUBS).map((s) => {
                const on = s.id === sub || (wide && s.id === 'today' && sub === 'rooms');
                return (
                  <button type="button" role="tab" key={s.id} className={'subbtn' + (on ? ' on' : '')} aria-selected={on} onClick={() => setSub(s.id)}>
                    <Icon name={s.icon} size={16} />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
            {wide && sub !== 'week' ? (
              // Grand écran : la journée et l'appartement côte à côte
              <div key="split" className="wide2 menage-split">
                <Today state={state} today={today} idx={idx} open={setModal} />
                <Rooms state={state} today={today} idx={idx} open={setModal} room={room} openRoom={(id) => go({ room: id ?? 'global' })} back={back} />
              </div>
            ) : (
              <div key={page} className={'page ' + dir.current} data-mix={deco.mix} style={{ '--d-shift': deco.shift } as CSSProperties}>
                {sub === 'today' ? <Today state={state} today={today} idx={idx} open={setModal} /> : null}
                {sub === 'rooms' ? <Rooms state={state} today={today} idx={idx} open={setModal} room={room} openRoom={(id) => go({ room: id ?? 'global' })} back={back} /> : null}
                {sub === 'week' ? <Week state={state} today={today} idx={idx} open={setModal} /> : null}
              </div>
            )}
          </>
        ) : (
          <div key={page} className={'page ' + dir.current} data-mix={deco.mix} style={{ '--d-shift': deco.shift } as CSSProperties}>
            <Suspense fallback={null}>
              {tab === 'courses' ? <Courses state={state} open={setModal} /> : null}
              {tab === 'finances' ? <Finances state={state} today={today} open={setModal} /> : null}
              {tab === 'nous' ? <Together state={state} today={today} open={setModal} /> : null}
              {tab === 'bilan' ? <Overview state={state} today={today} usLabel={state.home.kind === 'couple' ? 'Nous' : 'Ensemble'} open={setModal} /> : null}
            </Suspense>
          </div>
        )}
      </main>

      {modal || tour ? null : <MedalCeremony state={state} today={today} />}
      <SeasonArena today={today} />
      <UpdateBar />

      <nav className="nav" aria-label="Navigation" style={{ '--i': Math.max(0, TABS.findIndex((t) => t.id === tab)) } as CSSProperties}>
        <span className="navears" aria-hidden="true">
          {/* Recréées à chaque changement de page : elles se dressent en arrivant */}
          <i key={tab + '-g'} className="ear l" />
          <i key={tab + '-d'} className="ear r" />
        </span>
        {TABS.map((t) => (
          <button type="button" key={t.id} className={'navbtn' + (t.id === tab ? ' on' : '')} aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <NavIcon tab={t.id} on={t.id === tab} size={30} />
            <span>{t.id === 'nous' ? togetherLabel(state) : t.label}</span>
            {t.id === 'nous' && unread ? <span className="navdot" aria-label={`${unread} mot${unread > 1 ? 's' : ''} non lu${unread > 1 ? 's' : ''}`}>{unread}</span> : null}
          </button>
        ))}
      </nav>

      {tour ? <Tour state={state} go={(t, x) => go({ tab: t, ...(x ? { sub: x } : {}), room: undefined, modal: null }, true)} /> : null}
      {exitHint ? <div className="toast" role="status">Encore « retour » pour quitter l'app</div> : null}
      {modal?.kind === 'task' ? <TaskSheet state={state} today={today} idx={idx} id={modal.id} open={setModal} close={close} /> : null}
      {modal?.kind === 'when' ? <WhenSheet state={state} today={today} id={modal.id} close={close} /> : null}
      {modal?.kind === 'time' ? <TimeSheet state={state} today={today} idx={idx} id={modal.id} close={close} /> : null}
      {modal?.kind === 'edit' ? <TaskEditor key={modal.id ?? 'new'} state={state} today={today} id={modal.id} roomId={modal.roomId} close={close} /> : null}
      {modal?.kind === 'vacances' ? <HolidaySheet state={state} today={today} idx={idx} date={modal.date} close={close} /> : null}
      {modal?.kind === 'add' ? <AddSheet state={state} today={today} idx={idx} open={setModal} close={close} /> : null}
      {modal?.kind === 'fresh' ? <FreshSheet state={state} today={today} idx={idx} close={close} /> : null}
      {modal?.kind === 'oneoff' ? <OneOffSheet state={state} today={today} close={close} /> : null}
<Suspense fallback={null}>
            {modal?.kind === 'expense' ? <ExpenseSheet key={modal.id ?? 'new-' + modal.type + (modal.fromCart ? '-panier' : '')} state={state} today={today} id={modal.id} type={modal.type} fromCart={modal.fromCart} open={setModal} close={close} /> : null}
      {modal?.kind === 'tags' ? <TagSheet state={state} close={modal.fromSettings ? () => setModal({ kind: 'settings', tab: 'finances' }) : close} /> : null}
      {modal?.kind === 'tricount' ? <TricountSheet state={state} close={close} /> : null}
      {modal?.kind === 'incomes' ? <IncomeSheet state={state} today={today} close={modal.fromSettings ? () => setModal({ kind: 'settings', tab: 'finances' }) : close} /> : null}
      {modal?.kind === 'recurring' ? <RecurringSheet key={modal.id ?? 'new'} state={state} today={today} id={modal.id} close={modal.fromSettings ? () => setModal({ kind: 'settings', tab: 'finances' }) : close} /> : null}
      </Suspense>
      {modal?.kind === 'animal' ? <AnimalSheet key={modal.id ?? 'new'} state={state} today={today} idx={idx} id={modal.id} open={setModal} close={close} /> : null}
      {modal?.kind === 'settings' ? <SettingsSheet key={modal.tab ?? 'moi'} state={state} today={today} tab={modal.tab} open={setModal} close={close} /> : null}
    </div>
  );
}



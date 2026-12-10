import { useCallback, useEffect, useMemo, useState } from 'react';
import { indexLog } from './engine/engine';
import { ensureWeek, pruneSwaps } from './engine/actions';
import { update, useAppState, useToday } from './store';
import { type Modal } from './ui/common';
import { Icon, type IconName } from './ui/sprites';
import { Today } from './ui/Today';
import { Rooms } from './ui/Rooms';
import { Week } from './ui/Week';
import { Bilan } from './ui/Bilan';
import { OneOffSheet, SettingsSheet, TaskEditor, TaskSheet } from './ui/Sheets';

type Tab = 'today' | 'rooms' | 'week' | 'bilan';
const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'today', label: "Aujourd'hui", icon: 'today' },
  { id: 'rooms', label: 'Pièces', icon: 'rooms' },
  { id: 'week', label: 'Semaine', icon: 'week' },
  { id: 'bilan', label: 'Bilan', icon: 'bilan' },
];

export function App() {
  const state = useAppState();
  const today = useToday();
  const [tab, setTab] = useState<Tab>('today');
  const [modal, setModal] = useState<Modal | null>(null);
  const idx = useMemo(() => indexLog(state.log), [state.log]);
  const close = useCallback(() => setModal(null), []);

  // Nouvelle semaine : on fige ce que chacun avait prévu, pour les médailles
  useEffect(() => {
    update((s) => pruneSwaps(ensureWeek(s, today), today));
  }, [today]);

  return (
    <div className="app">
      <main>
        {tab === 'today' ? <Today state={state} today={today} idx={idx} open={setModal} goRooms={() => setTab('rooms')} /> : null}
        {tab === 'rooms' ? <Rooms state={state} today={today} idx={idx} open={setModal} /> : null}
        {tab === 'week' ? <Week state={state} today={today} idx={idx} /> : null}
        {tab === 'bilan' ? <Bilan state={state} today={today} /> : null}
      </main>

      <nav className="nav" aria-label="Navigation">
        {TABS.map((t) => (
          <button type="button" key={t.id} className={'navbtn' + (t.id === tab ? ' on' : '')} aria-current={t.id === tab ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <Icon name={t.icon} size={24} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>

      {modal?.kind === 'task' ? <TaskSheet state={state} today={today} idx={idx} id={modal.id} open={setModal} close={close} /> : null}
      {modal?.kind === 'edit' ? <TaskEditor key={modal.id ?? 'new'} state={state} today={today} id={modal.id} roomId={modal.roomId} close={close} /> : null}
      {modal?.kind === 'oneoff' ? <OneOffSheet state={state} today={today} close={close} /> : null}
      {modal?.kind === 'settings' ? <SettingsSheet state={state} today={today} close={close} /> : null}
    </div>
  );
}

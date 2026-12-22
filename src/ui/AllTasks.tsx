import { useMemo, useState } from 'react';
import type { AppState, Assign, ISODate, Task } from '../engine/types';
import { GLOBAL_NAME, type LogIndex, type RoomState, type TaskGauge, isPaused, lastEntry, sinceLabel, taskCycleShort } from '../engine/engine';
import { allGroups } from '../engine/actions';
import { Bar, LEVEL_COLOR, LEVEL_LABEL, type Modal } from './common';
import { peopleOf } from '../ui/common';

/* Toutes les tâches du logement, sous les pièces : rangées par pièce, par groupe ou selon qui doit les faire. */

export type TaskSort = 'piece' | 'groupe' | 'qui';

export interface TaskItem {
  task: Task;
  /** Absente pour les tâches à la demande, ou à la suite d'une autre qui n'a pas encore été faite. */
  gauge?: TaskGauge;
}

export interface TaskSection {
  key: string;
  title: string;
  items: TaskItem[];
}

const NO_GROUP = 'Sans groupe';

/** Qui doit la faire, en court : « Auto », « Alternance », « Hugo ». */
export const whoLabel = (state: AppState, a: Assign): string => {
  if (a.kind === 'fixed') return state.people.find((p) => p.id === a.person)?.name ?? 'Personne partie';
  if (a.kind === 'alternate') return peopleOf(state).length > 2 ? 'Chacun son tour' : 'Alternance';
  if (a.kind === 'same') return 'Comme la tâche d’avant';
  return 'Auto';
};

/** Range les tâches (dans l'ordre des pièces, des groupes ou des personnes) ; dans chaque partie, les plus pressées d'abord. */
export function sectionsOf(state: AppState, rooms: RoomState[], sort: TaskSort): TaskSection[] {
  const items: TaskItem[] = rooms.flatMap((r) => [...r.tasks.map((g) => ({ task: g.task, gauge: g })), ...r.onDemand.map((task) => ({ task }))]);
  const order =
    sort === 'piece'
      ? rooms.map((r) => r.name)
      : sort === 'groupe'
        ? allGroups(state)
        : [whoLabel(state, { kind: 'auto' }), whoLabel(state, { kind: 'alternate' }), ...peopleOf(state).map((p) => p.name), whoLabel(state, { kind: 'same' })];
  const known = new Set(state.rooms.map((r) => r.id));
  // La clé garde à part deux pièces ou deux personnes du même nom
  const place = ({ task }: TaskItem): [string, string] => {
    if (sort === 'piece') {
      const id = task.roomId && known.has(task.roomId) ? task.roomId : '';
      return [id, rooms.find((r) => (r.id ?? '') === id)?.name ?? GLOBAL_NAME];
    }
    if (sort === 'groupe') return [task.group, task.group || NO_GROUP];
    return [task.assign.kind === 'fixed' ? 'p:' + task.assign.person : task.assign.kind, whoLabel(state, task.assign)];
  };
  const out = new Map<string, TaskSection>();
  for (const it of items) {
    const [key, title] = place(it);
    const s = out.get(key) ?? { key, title, items: [] };
    s.items.push(it);
    out.set(key, s);
  }
  const rank = (t: string) => (order.includes(t) ? order.indexOf(t) : order.length);
  const list = [...out.values()].sort((a, b) => rank(a.title) - rank(b.title) || a.title.localeCompare(b.title));
  for (const s of list) s.items.sort((a, b) => (a.gauge?.pct ?? 101) - (b.gauge?.pct ?? 101) || a.task.name.localeCompare(b.task.name));
  return list;
}

const KEY = 'menage.alltasks';
const read = (): { open: boolean; sort: TaskSort } => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return { open: v.open === true, sort: ['piece', 'groupe', 'qui'].includes(v.sort) ? v.sort : 'piece' };
  } catch {
    return { open: false, sort: 'piece' };
  }
};

export function AllTasks({ state, today, idx, rooms, open: openModal }: {
  state: AppState; today: ISODate; idx: LogIndex; rooms: RoomState[]; open: (m: Modal) => void;
}) {
  const [{ open, sort }, setPrefs] = useState(read);
  const change = (patch: Partial<{ open: boolean; sort: TaskSort }>) => {
    const next = { open, sort, ...patch };
    setPrefs(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* rien */
    }
  };
  const sections = useMemo(() => (open ? sectionsOf(state, rooms, sort) : []), [open, state, rooms, sort]);
  const total = rooms.reduce((n, r) => n + r.tasks.length + r.onDemand.length, 0);
  if (!total) return null;
  const roomName = (t: Task) => state.rooms.find((r) => r.id === t.roomId)?.name ?? GLOBAL_NAME;

  return (
    <>
      <button type="button" className="btn" aria-expanded={open} onClick={() => change({ open: !open })}>
        {open ? 'Masquer toutes les tâches' : `Voir toutes les tâches (${total})`}
      </button>
      {open ? (
        <>
          <div className="grid3" role="group" aria-label="Classer les tâches">
            {([['piece', 'Par pièce'], ['groupe', 'Par groupe'], ['qui', 'Par qui']] as [TaskSort, string][]).map(([v, label]) => (
              <button key={v} type="button" className={'pill tab' + (sort === v ? ' on' : '')} aria-pressed={sort === v} onClick={() => change({ sort: v })}>{label}</button>
            ))}
          </div>
          {sections.map((s) => (
            <section key={s.key} className="card col alltasks" aria-label={s.title}>
              <div className="spread">
                <h2 className="light">{s.title}</h2>
                <span className="sub">{s.items.length} tâche{s.items.length > 1 ? 's' : ''}</span>
              </div>
              {s.items.map(({ task: t, gauge: g }) => {
                const paused = isPaused(t, today);
                const sub = [
                  sort === 'piece' ? '' : roomName(t),
                  taskCycleShort(t, state.tasks),
                  sort === 'qui' ? '' : whoLabel(state, t.assign),
                  g ? sinceLabel(lastEntry(idx, t.id, today)?.date ?? null, today) : '',
                ].filter(Boolean).join(' · ');
                return (
                  <button type="button" key={t.id} className="gaugerow" onClick={() => openModal({ kind: 'task', id: t.id })}>
                    <span className={'gauge-name' + (g ? '' : ' wide')}>
                      {t.name}
                      <span className="gauge-sub">{sub}</span>
                    </span>
                    {g ? <Bar pct={g.pct} color={LEVEL_COLOR[g.level]} height={8} /> : null}
                    {g ? <span className="gauge-label" style={{ color: paused ? 'var(--muted)' : LEVEL_COLOR[g.level] }}>{paused ? 'En pause' : LEVEL_LABEL[g.level]}</span> : null}
                  </button>
                );
              })}
            </section>
          ))}
        </>
      ) : null}
    </>
  );
}

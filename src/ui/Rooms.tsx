import { useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { type LogIndex, type RoomState, cycleLabel, isPaused, lastEntry, roomsState, sinceLabel, taskCycleShort } from '../engine/engine';
import { Bar, LEVEL_COLOR, LEVEL_LABEL, type Modal } from './common';
import { BlinkCat, Cat, moodOf } from './sprites';
import { AnimalsStrip } from './Animals';
import { Apartment } from './Apartment';

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;

interface Props {
  state: AppState;
  today: ISODate;
  idx: LogIndex;
  open: (m: Modal) => void;
}

export function Rooms({ state, today, idx, open }: Props) {
  const rs = useMemo(() => roomsState(state, today, idx), [state, today, idx]);
  const all: RoomState[] = [...rs.rooms, rs.global];
  const [sel, setSel] = useState<string | null | undefined>(undefined);
  // Par défaut, on ouvre la pièce qui a le plus besoin d'attention
  const worst = [...all].filter((r) => r.pct !== null).sort((a, b) => (a.pct ?? 0) - (b.pct ?? 0))[0];
  const selected = all.find((r) => r.id === sel) ?? worst ?? all[0];
  const count = (level: string) => rs.rooms.filter((r) => r.level === level).length;
  const overall = rs.overall;
  const [view, setView] = useState<'plan' | 'liste'>(() => {
    try {
      return localStorage.getItem('menage.rooms.view') === 'liste' ? 'liste' : 'plan';
    } catch {
      return 'plan';
    }
  });
  const changeView = (v: 'plan' | 'liste') => {
    setView(v);
    try {
      localStorage.setItem('menage.rooms.view', v);
    } catch {
      /* rien */
    }
  };

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">Touchez une pièce pour voir ses tâches</span>
          <h1>L'appartement</h1>
        </div>
      </header>

      <section className="card overall">
        <BlinkCat fur="gris" mood={moodOf(rs.overallLevel)} size={64} />
        <div className="col tight grow">
          <div className="spread">
            <span className="sub">Propreté globale</span>
            <span className="px big" style={{ color: rs.overallLevel ? LEVEL_COLOR[rs.overallLevel] : 'var(--muted)' }}>
              {overall === null ? '-' : overall + ' %'}
            </span>
          </div>
          <Bar pct={overall ?? 0} color={rs.overallLevel ? LEVEL_COLOR[rs.overallLevel] : 'var(--muted)'} />
          <span className="sub">
            {plural(count('urgent'), 'urgente')}, {count('todo')} à faire, {plural(count('ok'), 'propre')}
          </span>
        </div>
      </section>

      <AnimalsStrip state={state} today={today} idx={idx} open={open} />

      <div className="grid2" role="group" aria-label="Affichage">
        <button type="button" className={'pill tab' + (view === 'plan' ? ' on' : '')} aria-pressed={view === 'plan'} onClick={() => changeView('plan')}>Plan</button>
        <button type="button" className={'pill tab' + (view === 'liste' ? ' on' : '')} aria-pressed={view === 'liste'} onClick={() => changeView('liste')}>Liste</button>
      </div>

      {view === 'plan' ? (
        <Apartment rooms={all} selectedId={selected?.id} onSelect={setSel} animals={state.animals} today={today} />
      ) : (
      <div className="grid2">
        {all.map((r) => {
          const color = r.level ? LEVEL_COLOR[r.level] : 'var(--muted)';
          const isSel = selected && r.id === selected.id;
          return (
            <button type="button" key={r.id ?? 'global'} className={'roomcard' + (isSel ? ' sel' : '')} aria-pressed={!!isSel} onClick={() => setSel(r.id)}>
              <span className="spread">
                <span className="px room-name">{r.name}</span>
                <Cat fur="gris" mood={moodOf(r.level)} size={24} />
              </span>
              <Bar pct={r.pct ?? 0} color={color} height={10} />
              <span className="room-status" style={{ color }}>
                {r.pct === null ? 'Aucune tâche' : `${r.level === 'ok' ? 'Propre' : LEVEL_LABEL[r.level!]} · ${r.pct} %`}
              </span>
            </button>
          );
        })}
      </div>
      )}

      {selected ? (
        <section className="card col">
          <h2 className="light">{selected.name}</h2>
          {selected.tasks.length === 0 && selected.onDemand.length === 0 ? <span className="sub">Aucune tâche ici pour l'instant.</span> : null}
          {selected.tasks.map((g) => (
            <button type="button" key={g.task.id} className="gaugerow" onClick={() => open({ kind: 'task', id: g.task.id })}>
              <span className="gauge-name">
                {g.task.name}
                <span className="gauge-sub">{taskCycleShort(g.task)} · {sinceLabel(lastEntry(idx, g.task.id, today)?.date ?? null, today)}</span>
              </span>
              <Bar pct={g.pct} color={LEVEL_COLOR[g.level]} height={8} />
              <span className="gauge-label" style={{ color: isPaused(g.task, today) ? 'var(--muted)' : LEVEL_COLOR[g.level] }}>{isPaused(g.task, today) ? 'En pause' : LEVEL_LABEL[g.level]}</span>
            </button>
          ))}
          {selected.onDemand.map((t) => (
            <button type="button" key={t.id} className="gaugerow" onClick={() => open({ kind: 'task', id: t.id })}>
              <span className="gauge-name">{t.name}</span>
              <span className="sub span2">{cycleLabel(t.cycle)}</span>
            </button>
          ))}
          <button type="button" className="btn" onClick={() => open({ kind: 'edit', id: null, roomId: selected.id })}>+ Nouvelle tâche</button>
        </section>
      ) : null}
    </div>
  );
}

import { useMemo } from 'react';
import type { AppState, ISODate, LogEntry } from '../engine/types';
import { type LogIndex, type PlanRow, dayPlan, roomsState } from '../engine/engine';
import { checkTask, removeEntry, stopChrono } from '../engine/actions';
import { formatLong } from '../engine/dates';
import { update, useNow } from '../store';
import { Bar, Cats, type Modal, chronoMinutes, formatClock, formatTime, personOf, pts } from './common';
import { Cat, Icon, furColor, moodOf } from './sprites';
import { useSyncStatus } from '../sync/manager';

interface Props {
  state: AppState;
  today: ISODate;
  idx: LogIndex;
  open: (m: Modal) => void;
  goRooms: () => void;
}

export function Today({ state, today, idx, open, goRooms }: Props) {
  const plan = useMemo(() => dayPlan(state, today, idx), [state, today, idx]);
  const overall = useMemo(() => roomsState(state, today, idx), [state, today, idx]);
  const chrono = state.chrono;
  const now = useNow(!!chrono);
  const chronoTask = chrono ? state.tasks.find((t) => t.id === chrono.taskId) : null;
  const roomName = (id: string | null) => (id ? state.rooms.find((r) => r.id === id)?.name ?? 'Pièce supprimée' : 'Global');

  const toggle = (row: PlanRow) => {
    if (row.done) {
      const id = row.done.id;
      update((s) => removeEntry(s, id));
      return;
    }
    const minutes = chrono && chrono.taskId === row.task.id ? chronoMinutes(chrono.startedAt, Date.now()) : null;
    update((s) => checkTask(s, row.task.id, [row.assigned], today, Date.now(), minutes));
  };

  const chip = (row: PlanRow): { text: string; color: string } => {
    if (row.done) return { text: row.done.coveredBy ? 'Fait avec le global' : 'Fait', color: 'var(--ok)' };
    if (row.late > 0) return { text: (row.urgent ? 'Urgent' : 'En retard') + ` (${row.late} j)`, color: 'var(--urgent)' };
    if (row.task.time) return { text: formatTime(row.task.time), color: 'var(--muted)' };
    return { text: 'À faire', color: 'var(--todo)' };
  };

  const nothing = plan.rows.length === 0 && plan.extras.length === 0;
  const allDone = plan.rows.length > 0 && plan.rows.every((r) => r.done);
  const me = useSyncStatus().me;

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">{formatLong(today)}</span>
          <h1>Aujourd'hui</h1>
        </div>
        <div className="head-actions">
          <button type="button" className="iconbtn" aria-label="Réglages" onClick={() => open({ kind: 'settings' })}>
            <Icon name="gear" size={24} />
          </button>
          <button type="button" className="iconbtn" aria-label="Voir l'état de l'appartement" onClick={goRooms}>
            <Cat fur="gris" mood={moodOf(overall.overallLevel)} size={40} />
          </button>
        </div>
      </header>

      <section className="card sumgrid">
        {state.people.map((p) => {
          const done = plan.done[p.id];
          const planned = plan.planned[p.id];
          return (
            <div className="sumrow" key={p.id}>
              <Cat fur={p.fur} acc={p.acc} size={28} />
              <span className="px sum-name">{p.name}{p.id === me ? <span className="me-tag">vous</span> : null}</span>
              <Bar pct={planned ? (done / planned) * 100 : done ? 100 : 0} color={furColor(p.fur)} paw />
              <span className="px sum-pts">{pts(done)} / {pts(planned)} pts</span>
            </div>
          );
        })}
      </section>

      {chrono && chronoTask ? (
        <section className="card chrono-banner">
          <div className="col tight grow">
            <span className="sub">Chrono en cours</span>
            <span className="px">{chronoTask.name}</span>
          </div>
          <span className="px chrono-time">{formatClock(now - chrono.startedAt)}</span>
          <button type="button" className="btn small" onClick={() => update(stopChrono)}>Annuler</button>
        </section>
      ) : null}

      {state.log.length === 0 && state.tasks.some((t) => t.id.startsWith('t-')) ? (
        <p className="note">
          Les pièces et les tâches affichées sont un exemple de départ. Adaptez-les depuis l'onglet Pièces, ou repartez de zéro dans les réglages.
        </p>
      ) : null}

      <section className="col">
        <h2 className="paw-title">Tâches du jour</h2>
        {nothing ? (
          <div className="card cat-scene">
            <Cat fur="gris" mood="sleep" size={56} />
            <span className="zz">z z z</span>
            <span className="sub grow">Rien de prévu aujourd'hui. Profitez-en, ou ajoutez une tâche depuis l'onglet Pièces.</span>
          </div>
        ) : null}
        {allDone ? (
          <div className="card cat-scene done-card" role="status">
            <Cats state={state} ids={['p1', 'p2']} size={36} />
            <div className="col tight grow">
              <span className="px">Tout est fait pour aujourd'hui !</span>
              <span className="sub">Les chats sont fiers de vous.</span>
            </div>
          </div>
        ) : null}
        {plan.rows.map((row) => {
          const c = chip(row);
          const doers = row.done ? row.done.by : [row.assigned];
          return (
            <div className="row" key={row.task.id}>
              <button
                type="button"
                className="checkbtn"
                aria-pressed={!!row.done}
                aria-label={(row.done ? 'Décocher : ' : 'Cocher : ') + row.task.name}
                onClick={() => toggle(row)}
              >
                <span className={'box' + (row.done ? ' on' : '')}>{row.done ? <Icon name="paw" size={16} /> : null}</span>
              </button>
              <button type="button" className="row-main" onClick={() => open({ kind: 'task', id: row.task.id })}>
                <span className={'px row-name' + (row.done ? ' done' : '')}>{row.task.name}</span>
                <span className="row-meta">
                  <b style={{ color: c.color }}>{c.text}</b> · {roomName(row.task.roomId)}
                </span>
              </button>
              <div className="row-side">
                <Cats state={state} ids={doers} size={doers.length > 1 ? 18 : 24} />
                <span className="px row-pts">{row.done ? '+' + pts(row.done.points) : row.points + ' pts'}</span>
              </div>
            </div>
          );
        })}
        {plan.extras.map((e) => (
          <ExtraRow key={e.id} state={state} entry={e} />
        ))}
      </section>

      {plan.skipped.map((s) => (
        <p className="note" key={s.task.id}>
          {s.task.name} : sautée aujourd'hui, car « {s.by.name} » est prévue.
        </p>
      ))}

      <div className="paw-trail" aria-hidden="true" />

      <button type="button" className="btn primary cat-btn" onClick={() => open({ kind: 'oneoff' })}>
        + Tâche ponctuelle
      </button>
    </div>
  );
}

/** Ce qui a été fait aujourd'hui hors planning : imprévu, ou tâche faite en avance. */
function ExtraRow({ state, entry }: { state: AppState; entry: LogEntry }) {
  const who = entry.by.map((id) => personOf(state, id).name).join(' et ');
  return (
    <div className="row">
      <button type="button" className="checkbtn" aria-pressed={true} aria-label={'Retirer : ' + entry.name} onClick={() => update((s) => removeEntry(s, entry.id))}>
        <span className="box on"><Icon name="paw" size={16} /></span>
      </button>
      <div className="row-main static">
        <span className="px row-name done">{entry.name}</span>
        <span className="row-meta">
          <b style={{ color: 'var(--ok)' }}>{entry.oneOff ? 'Ponctuelle' : 'Faite en avance'}</b> · {who}
        </span>
      </div>
      <div className="row-side">
        <Cats state={state} ids={entry.by} size={entry.by.length > 1 ? 18 : 24} />
        <span className="px row-pts">+{pts(entry.points)}</span>
      </div>
    </div>
  );
}

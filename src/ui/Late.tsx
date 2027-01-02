import { useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { type DayPlan, GLOBAL_NAME, type LogIndex, dayPlan, taskCycleShort } from '../engine/engine';
import { answerPace, freshPlan, isEssential, lateList, paceIdea, startFresh } from '../engine/late';
import { diffDays, formatShort } from '../engine/dates';
import { update } from '../store';
import { type Modal, Sheet } from './common';

/* Aider quand le retard s'accumule : repartir à neuf, et ajuster un rythme qui ne colle pas à la réalité. */

/** À partir de combien de tâches en retard on propose de repartir à neuf. */
const MANY = 6;
const PACE_DAY = 'menage.rythme.jour';
const readDay = () => {
  try {
    return localStorage.getItem(PACE_DAY);
  } catch {
    return null;
  }
};

export function LateHelp({ state, plan, today, idx, open }: { state: AppState; plan: DayPlan; today: ISODate; idx: LogIndex; open: (m: Modal) => void }) {
  const late = useMemo(() => lateList(state, plan, today, idx), [state, plan, today, idx]);
  // Une seule question de rythme par jour, pas une liste à trier
  const [asked, setAsked] = useState(readDay);
  const idea = useMemo(() => (asked === today ? null : paceIdea(state, today, idx)), [asked, state, today, idx]);
  const answer = (every: number | null) => {
    if (!idea) return;
    update((s) => answerPace(s, idea.task.id, every, today, Date.now()));
    setAsked(today);
    try {
      localStorage.setItem(PACE_DAY, today);
    } catch {
      /* rien */
    }
  };
  const now = idea ? taskCycleShort(idea.task) : '';
  const real = idea ? taskCycleShort({ ...idea.task, cycle: { kind: 'interval', every: idea.every } }) : '';
  return (
    <>
      {late.length >= MANY ? (
        <div className="note waitnote">
          <p>{late.length} tâches sont en retard. Ça arrive : gardez l'essentiel, le reste trouvera sa place dans les jours qui viennent.</p>
          <button type="button" className="btn small" onClick={() => open({ kind: 'fresh' })}>Repartir à neuf</button>
        </div>
      ) : null}
      {idea ? (
        <div className="note waitnote" role="group" aria-label="Ajuster un rythme">
          <p>« {idea.task.name} » est prévue {now}, mais en vrai vous la faites plutôt {real}. On ajuste ?</p>
          <div className="choice latechoice">
            <button type="button" className="btn small primary" onClick={() => answer(idea.every)}>Oui, {real}</button>
            <button type="button" className="btn small" onClick={() => answer(null)}>Non, garder</button>
          </div>
        </div>
      ) : null}
    </>
  );
}

export function FreshSheet({ state, today, idx, close }: { state: AppState; today: ISODate; idx: LogIndex; close: () => void }) {
  const late = useMemo(() => lateList(state, dayPlan(state, today, idx), today, idx), [state, today, idx]);
  const [keep, setKeep] = useState<Set<string>>(() => new Set(late.filter((x) => isEssential(x.task)).map((x) => x.task.id)));
  const move = late.filter((x) => !keep.has(x.task.id));
  const days = useMemo(() => freshPlan(state, move.map((x) => x.task.id), today, idx), [state, today, idx, keep]); // eslint-disable-line react-hooks/exhaustive-deps
  const roomOf = (id: string | null) => (id ? state.rooms.find((r) => r.id === id)?.name ?? 'Pièce supprimée' : GLOBAL_NAME);
  const toggle = (id: string) => setKeep((k) => {
    const n = new Set(k);
    if (!n.delete(id)) n.add(id);
    return n;
  });
  const when = (d: ISODate | undefined) => (!d ? '' : diffDays(d, today) === 1 ? 'demain' : 'le ' + formatShort(d));
  return (
    <Sheet title="Repartir à neuf" onClose={close}>
      <span className="sub">Cochées : elles restent à faire aujourd'hui. Les autres ne sont plus en retard et attendent le jour indiqué, chacun gardant les siennes.</span>
      <div className="col tight">
        {late.map(({ task: t, late: n }) => (
          <label className="checkline" key={t.id}>
            <input type="checkbox" checked={keep.has(t.id)} onChange={() => toggle(t.id)} />
            <span>
              {t.name} <span className="muted">({roomOf(t.roomId)})</span>
              <span className="sub freshday">{keep.has(t.id) ? `On garde, ${n} j de retard` : `Replanifiée ${when(days.get(t.id))}`}</span>
            </span>
          </label>
        ))}
        {!late.length ? <span className="hint">Rien en retard, tout va bien.</span> : null}
      </div>
      <button type="button" className="btn primary" disabled={!move.length} onClick={() => { update((s) => startFresh(s, move.map((x) => x.task.id), today, Date.now())); close(); }}>
        {move.length ? `Replanifier ${move.length} tâche${move.length > 1 ? 's' : ''}` : 'Rien à replanifier'}
      </button>
    </Sheet>
  );
}

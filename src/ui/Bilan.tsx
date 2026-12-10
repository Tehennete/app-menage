import { useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { type PeriodKind, PERIODS, keptPct, medals } from '../engine/engine';
import { removeEntry } from '../engine/actions';
import { formatRelative } from '../engine/dates';
import { update } from '../store';
import { Cats, personOf, pts } from './common';
import { ThanksButton } from './Today';
import { useSyncStatus } from '../sync/manager';
import { Icon, Medal, furColor } from './sprites';

const LABEL: Record<PeriodKind, string> = { week: 'Semaine', month: 'Mois', year: 'Année' };

export function Bilan({ state, today }: { state: AppState; today: ISODate }) {
  const m = useMemo(() => medals(state, today), [state, today]);
  const [period, setPeriod] = useState<PeriodKind>('week');
  const [shown, setShown] = useState(15);
  const cur = m.current[period].stats;
  const [p1, p2] = state.people;
  const totalDone = cur.p1.done + cur.p2.done;
  const pct1 = totalDone ? Math.round((cur.p1.done / totalDone) * 100) : 50;
  const history = useMemo(() => state.log.filter((e) => !e.coveredBy).sort((a, b) => b.at - a.at), [state.log]);
  const won = m.tally.p1 + m.tally.p2 > 0;
  const me = useSyncStatus().me;

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">Médailles et historique</span>
          <h1>Bilan</h1>
        </div>
      </header>

      <div className="grid3">
        {PERIODS.map((k) => (
          <button type="button" key={k} className={'pill tab' + (k === period ? ' on' : '')} aria-pressed={k === period} onClick={() => setPeriod(k)}>
            {LABEL[k]}
          </button>
        ))}
      </div>

      <div className="grid3">
        {PERIODS.map((k) => {
          const r = m.current[k];
          const scores = r.leaders.length
            ? [keptPct(r.stats.p1), keptPct(r.stats.p2)].filter((x): x is number => x !== null).sort((a, b) => b - a).map((x) => x + ' %').join(' à ')
            : 'Pas encore de points';
          return (
            <div key={k} className={'card medalcard' + (k === period ? ' sel' : '')}>
              <span className="px muted">{LABEL[k]}</span>
              <Medal size={44} label="Médaille" />
              {r.leaders.length ? (
                <span className="px with-icon">
                  <Cats state={state} ids={r.leaders} size={18} />
                  {r.leaders.length === 1 ? personOf(state, r.leaders[0]).name : 'Égalité'}
                </span>
              ) : (
                <span className="px muted">En attente</span>
              )}
              <span className="sub center">{scores}</span>
            </div>
          );
        })}
      </div>
      <p className="sub">
        En tête sur la période en cours. La médaille va à celui qui a tenu la plus grande part de ce qu'il avait prévu, et à chacun en cas d'égalité.
      </p>

      {won ? (
        <div className="tally">
          <Icon name="paw" size={22} />
          <span>Médailles gagnées : {p1.name} {m.tally.p1}, {p2.name} {m.tally.p2}</span>
        </div>
      ) : null}

      <section className="card col">
        <span className="sub">Équilibre des points réalisés ({LABEL[period].toLowerCase()})</span>
        <div className="bar split" style={{ height: 14 }}>
          <div style={{ width: (totalDone ? pct1 : 0) + '%', background: furColor(p1.fur) }} />
          <div style={{ width: (totalDone ? 100 - pct1 : 0) + '%', background: furColor(p2.fur) }} />
        </div>
        <div className="spread wrap px">
          <span style={{ color: furColor(p1.fur) }}>{p1.name} {pts(cur.p1.done)} ({totalDone ? pct1 : 0} %)</span>
          <span style={{ color: furColor(p2.fur) }}>{p2.name} {pts(cur.p2.done)} ({totalDone ? 100 - pct1 : 0} %)</span>
        </div>
        <span className="sub">
          Prévu sur la période : {p1.name} {pts(cur.p1.planned)} pts, {p2.name} {pts(cur.p2.planned)} pts.
        </span>
      </section>

      <section className="col">
        <h2 className="paw-title">Historique</h2>
        {history.length === 0 ? <p className="note">Rien pour l'instant. Les tâches cochées apparaîtront ici.</p> : null}
        {history.slice(0, shown).map((e) => (
          <div className="histrow" key={e.id}>
            <Cats state={state} ids={e.by} size={e.by.length > 1 ? 18 : 24} />
            <div className="col tight grow">
              <span>{e.name}</span>
              <span className="sub">
                {formatRelative(e.date, today)}
                {e.oneOff ? ' · tâche ponctuelle' : ''}
                {e.by.length > 1 ? ' · fait à deux' : ''}
                {e.minutes ? ` · chrono ${e.minutes} min` : ''}
              </span>
            </div>
            <ThanksButton state={state} entry={e} me={me} />
            <span className="px accent">+{pts(e.points)}</span>
            <button type="button" className="sq small" aria-label={'Retirer de l\'historique : ' + e.name} onClick={() => update((s) => removeEntry(s, e.id))}>
              <Icon name="close" size={12} />
            </button>
          </div>
        ))}
        {history.length > shown ? (
          <button type="button" className="btn" onClick={() => setShown(shown + 30)}>Voir plus</button>
        ) : null}
      </section>
    </div>
  );
}

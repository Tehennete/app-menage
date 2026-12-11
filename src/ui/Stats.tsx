import { useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { formatShort } from '../engine/dates';
import { type Bucket, type StatUnit, durationLabel, lateTasks, pointsSeries, timeByRoom, topTasks, totals } from '../engine/statistics';
import { Avatar, peopleOf, personOf } from './common';

type Range = '8w' | '6m' | '12m';
const RANGES: { id: Range; label: string; unit: StatUnit; count: number }[] = [
  { id: '8w', label: '8 semaines', unit: 'week', count: 8 },
  { id: '6m', label: '6 mois', unit: 'month', count: 6 },
  { id: '12m', label: '12 mois', unit: 'month', count: 12 },
];

const monthShort = (d: ISODate) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
const bucketTick = (b: Bucket, unit: StatUnit) => (unit === 'week' ? String(Number(b.from.slice(8, 10))) : monthShort(b.from).slice(0, 3));
const bucketName = (b: Bucket, unit: StatUnit) =>
  unit === 'week' ? `Semaine du ${formatShort(b.from)}` : new Date(b.from + 'T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

export function Stats({ state, today }: { state: AppState; today: ISODate }) {
  const [range, setRange] = useState<Range>('8w');
  const r = RANGES.find((x) => x.id === range)!;
  const series = useMemo(() => pointsSeries(state, today, r.unit, r.count), [state, today, r.unit, r.count]);
  const from = series[0].from < state.createdOn ? state.createdOn : series[0].from;
  const t = useMemo(() => totals(state, from, today), [state, from, today]);
  const rooms = useMemo(() => timeByRoom(state, from, today), [state, from, today]);
  const late = useMemo(() => lateTasks(state, from, today), [state, from, today]);
  const top = useMemo(() => topTasks(state, from, today), [state, from, today]);
  const [pick, setPick] = useState<number | null>(null);
  const people = peopleOf(state);
  const sel = pick ?? series.length - 1;
  // Une seule échelle pour tout le monde, pour pouvoir comparer les rangées
  const max = Math.max(1, ...series.flatMap((b) => people.flatMap((p) => [b.done[p.id] ?? 0, b.planned[p.id] ?? 0])));
  const roomMax = Math.max(1, ...rooms.map((x) => x.minutes));
  const days = Math.max(1, Math.round((new Date(today).getTime() - new Date(from).getTime()) / 86_400_000) + 1);

  return (
    <div className="col">
      <div className="grid3" role="group" aria-label="Période">
        {RANGES.map((x) => (
          <button type="button" key={x.id} className={'pill tab' + (x.id === range ? ' on' : '')} aria-pressed={x.id === range} onClick={() => { setRange(x.id); setPick(null); }}>
            {x.label}
          </button>
        ))}
      </div>

      <div className="grid3">
        <div className="card stattile"><span className="px stat-num">{t.tasks}</span><span className="sub">tâches faites</span></div>
        <div className="card stattile"><span className="px stat-num">{durationLabel(t.minutes)}</span><span className="sub">de ménage</span></div>
        <div className="card stattile"><span className="px stat-num">{durationLabel(t.minutes / days)}</span><span className="sub">par jour en moyenne</span></div>
      </div>

      <section className="card col">
        <div className="spread">
          <h2 className="light">Points {r.unit === 'week' ? 'par semaine' : 'par mois'}</h2>
          <span className="chart-key" aria-hidden="true"><span className="key-done" /> fait <span className="key-plan" /> prévu</span>
        </div>
        {people.map((p) => (
          <div key={p.id} className="chartrow">
            <span className="chartrow-who">
              <Avatar person={p} size={26} />
              <span className="px">{p.name}</span>
            </span>
            <div className="bars" role="list" aria-label={`Points de ${p.name}`}>
              {series.map((b, i) => {
                const done = b.done[p.id] ?? 0;
                const plan = b.planned[p.id] ?? 0;
                return (
                  <button
                    type="button"
                    role="listitem"
                    key={b.from}
                    className={'barcol' + (i === sel ? ' sel' : '')}
                    aria-label={`${bucketName(b, r.unit)} : ${done} points faits sur ${plan} prévus`}
                    onClick={() => setPick(i)}
                  >
                    <span className="bar-area">
                      {plan ? <span className="bar-plan" style={{ height: `${(plan / max) * 100}%` }} /> : null}
                      {done ? <span className="bar-done" style={{ height: `${Math.max(2, (done / max) * 100)}%` }} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="bars ticks" aria-hidden="true">
          <span className="chartrow-who" />
          {series.map((b, i) => <span key={b.from} className={'tick' + (i === sel ? ' sel' : '')}>{bucketTick(b, r.unit)}</span>)}
        </div>
        <div className="readout" role="status">
          <span className="px">{bucketName(series[sel], r.unit)}{series[sel].to >= today && series[sel].from <= today ? ' (en cours)' : ''}</span>
          {people.map((p) => {
            const done = series[sel].done[p.id] ?? 0;
            const plan = series[sel].planned[p.id] ?? 0;
            return (
              <span key={p.id} className="sub">
                {p.name} : {done} pts{plan ? ` sur ${plan} prévus (${Math.round((done / plan) * 100)} %)` : ''}
              </span>
            );
          })}
        </div>
      </section>

      <section className="card col">
        <h2 className="light">Temps par pièce</h2>
        {rooms.length ? (
          rooms.map((x) => (
            <div key={x.roomId ?? 'global'} className="hbar">
              <span className="hbar-name">{x.name}</span>
              <span className="hbar-track"><span className="hbar-fill" style={{ width: `${Math.max(2, (x.minutes / roomMax) * 100)}%` }} /></span>
              <span className="px hbar-val">{durationLabel(x.minutes)}</span>
            </div>
          ))
        ) : (
          <span className="sub">Rien de fait sur cette période.</span>
        )}
        <span className="hint">Durée chronométrée quand il y en a une, sinon la durée prévue de la tâche.</span>
      </section>

      <section className="card col">
        <h2 className="light">Souvent en retard</h2>
        {late.length ? (
          late.map((l) => (
            <div key={l.task.id} className="spread statline">
              <span className="grow">{l.task.name}</span>
              <span className="sub">{l.avgLate.toLocaleString('fr-FR')} j de retard en moyenne ({l.times} fois)</span>
            </div>
          ))
        ) : (
          <span className="sub">Aucune tâche n'est régulièrement en retard. Bravo !</span>
        )}
      </section>

      <section className="card col">
        <h2 className="light">Les plus faites</h2>
        {top.length ? (
          top.map((x, i) => (
            <div key={x.name + i} className="spread statline">
              <span className="grow">{x.name}</span>
              {x.mostBy && people.length > 1 ? <Avatar person={personOf(state, x.mostBy)} size={20} label={'Surtout ' + personOf(state, x.mostBy).name} /> : null}
              <span className="px">{x.count} fois</span>
            </div>
          ))
        ) : (
          <span className="sub">Rien de fait sur cette période.</span>
        )}
      </section>
      <span className="hint">Depuis le {formatShort(from)}{from === state.createdOn ? ", début de l'app" : ''}. Les dates reprises d'une ancienne app ne comptent pas.</span>
    </div>
  );
}


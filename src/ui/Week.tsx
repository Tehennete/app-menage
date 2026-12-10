import { useMemo, useState } from 'react';
import type { AppState, ISODate, PersonId } from '../engine/types';
import { type LogIndex, typicalWeekNeed, weekNeed, weekOneOffs } from '../engine/engine';
import { setCap } from '../engine/actions';
import { DAY_LETTERS, DAY_NAMES, addDays, formatShort, monday, weekday } from '../engine/dates';
import { update } from '../store';
import { Stepper, pts } from './common';
import { Cat, Icon, furColor } from './sprites';

interface Props {
  state: AppState;
  today: ISODate;
  idx: LogIndex;
}

export function Week({ state, today, idx }: Props) {
  const need = useMemo(() => weekNeed(state, today, idx), [state, today, idx]);
  const [day, setDay] = useState(weekday(today));
  const ws = monday(today);
  const total = (p: PersonId) => state.caps[p].reduce((a, b) => a + b, 0);
  const [p1, p2] = state.people;
  const t1 = total('p1');
  const t2 = total('p2');
  const needTotal = useMemo(() => typicalWeekNeed(state), [state]);
  const rest = needTotal - t1 - t2;
  const scale = Math.max(needTotal, t1 + t2, 1);
  const statusColor = rest > 0 ? 'var(--urgent)' : 'var(--ok)';
  const statusText = rest > 0 ? `Il manque ${rest} pts pour tout couvrir.` : rest < 0 ? `Tout est couvert, avec ${-rest} pts de marge.` : 'Tout est couvert.';
  const oneOffs = weekOneOffs(state, today);
  const extra = state.people.filter((p) => oneOffs[p.id] > 0);

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">Du {formatShort(ws)} au {formatShort(addDays(ws, 6))}</span>
          <h1>La semaine</h1>
        </div>
      </header>

      <section className="card col">
        <div className="spread">
          <span className="sub">Besoin d'une semaine type</span>
          <span className="px big accent with-icon"><Icon name="paw" size={22} />{needTotal} pts</span>
        </div>
        <div className="bar split" style={{ height: 14 }}>
          <div style={{ width: (t1 / scale) * 100 + '%', background: furColor(p1.fur) }} />
          <div style={{ width: (t2 / scale) * 100 + '%', background: furColor(p2.fur) }} />
        </div>
        <div className="grid3">
          {[p1, p2].map((p) => (
            <div className="col tight" key={p.id}>
              <span className="sub with-icon"><Cat fur={p.fur} acc={p.acc} size={16} />{p.name}</span>
              <span className="px mid" style={{ color: furColor(p.fur) }}>{total(p.id)}</span>
            </div>
          ))}
          <div className="col tight">
            <span className="sub">{rest < 0 ? 'Marge' : 'Reste'}</span>
            <span className="px mid" style={{ color: statusColor }}>{Math.abs(rest)}</span>
          </div>
        </div>
        <b className="status" style={{ color: statusColor }}>{statusText}</b>
      </section>

      <section className="col">
        <h2 className="paw-title">Ce que chacun prend, jour par jour</h2>
        <div className="grid7">
          {DAY_LETTERS.map((letter, i) => (
            <button
              type="button"
              key={i}
              className={'daycell' + (i === day ? ' sel' : '')}
              aria-pressed={i === day}
              aria-label={`${DAY_NAMES[i]} : besoin ${Math.round(need.perDay[i])}, ${p1.name} ${state.caps.p1[i]}, ${p2.name} ${state.caps.p2[i]}`}
              onClick={() => setDay(i)}
            >
              <span className="px day-letter">{letter}</span>
              <span className="day-need">{Math.round(need.perDay[i])}</span>
              <span className="px" style={{ color: furColor(p1.fur) }}>{state.caps.p1[i]}</span>
              <span className="px" style={{ color: furColor(p2.fur) }}>{state.caps.p2[i]}</span>
            </button>
          ))}
        </div>
        <span className="sub">Sous chaque jour : le besoin estimé cette semaine (retards compris), puis les points que prend chacun.</span>
      </section>

      <section className="card col">
        <div className="spread">
          <h2 className="light">{DAY_NAMES[day]}</h2>
          <span className="sub">Besoin : {Math.round(need.perDay[day])} pts</span>
        </div>
        {[p1, p2].map((p) => (
          <div className="caprow" key={p.id}>
            <Cat fur={p.fur} acc={p.acc} size={28} />
            <span className="grow">{p.name}</span>
            <Stepper
              value={state.caps[p.id][day]}
              label={state.caps[p.id][day] + ' pts'}
              color={furColor(p.fur)}
              onChange={(v) => update((s) => setCap(s, p.id, day, v, today))}
            />
          </div>
        ))}
      </section>

      {extra.length ? (
        <p className="note">
          Imprévus de la semaine : {extra.map((p) => `${p.name} +${pts(oneOffs[p.id])} pts`).join(', ')}. Les tâches en attribution automatique des jours suivants en tiennent compte.
        </p>
      ) : null}
    </div>
  );
}

import { useMemo, useState } from 'react';
import type { AppState, ISODate, PersonId } from '../engine/types';
import { type LogIndex, HOUSEHOLD, isAbsent, typicalWeekNeed, weekNeed, weekOneOffs } from '../engine/engine';
import { addAbsence, removeAbsence, setCap } from '../engine/actions';
import { DAY_LETTERS, DAY_NAMES, addDays, formatShort, monday, weekday } from '../engine/dates';
import { update } from '../store';
import { Avatar, Field, Stepper, peopleOf, personOf, pts, HeadCat, type Modal } from './common';
import { Icon, furColor } from './sprites';

interface Props {
  state: AppState;
  today: ISODate;
  idx: LogIndex;
  open: (m: Modal) => void;
}

export function Week({ state, today, idx, open }: Props) {
  const need = useMemo(() => weekNeed(state, today, idx), [state, today, idx]);
  const [day, setDay] = useState(weekday(today));
  const ws = monday(today);
  const people = peopleOf(state);
  const cap = (p: PersonId, d: number) => state.caps[p]?.[d] ?? 0;
  const total = (p: PersonId) => (state.caps[p] ?? []).reduce((a, b) => a + b, 0);
  const sumCaps = people.reduce((a, p) => a + total(p.id), 0);
  const needTotal = useMemo(() => typicalWeekNeed(state), [state]);
  const rest = needTotal - sumCaps;
  const scale = Math.max(needTotal, sumCaps, 1);
  const statusColor = rest > 0 ? 'var(--urgent)' : 'var(--ok)';
  const statusText = rest > 0 ? `Il manque ${rest} pts pour tout couvrir.` : rest < 0 ? `Tout est couvert, avec ${-rest} pts de marge.` : 'Tout est couvert.';
  const oneOffs = weekOneOffs(state, today);
  const extra = people.filter((p) => (oneOffs[p.id] ?? 0) > 0);

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">Du {formatShort(ws)} au {formatShort(addDays(ws, 6))}</span>
          <h1>La semaine</h1>
        </div>
        <HeadCat state={state} fur="noir" open={open} index={2} tab="menage" />
      </header>

      <section className="card col">
        <div className="spread">
          <span className="sub">Besoin d'une semaine type</span>
          <span className="px big accent with-icon"><Icon name="paw" size={22} />{needTotal} pts</span>
        </div>
        <div className="bar split" style={{ height: 14 }}>
          {people.map((p) => <div key={p.id} style={{ width: (total(p.id) / scale) * 100 + '%', background: furColor(p.fur) }} />)}
        </div>
        <div className="takes">
          {people.map((p) => (
            <div className="col tight" key={p.id}>
              <span className="sub with-icon"><Avatar person={p} size={16} />{p.name}</span>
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
        <h2 className="paw-title">{people.length === 1 ? 'Ce que vous prenez, jour par jour' : 'Ce que chacun prend, jour par jour'}</h2>
        <div className="grid7">
          {DAY_LETTERS.map((letter, i) => (
            <button
              type="button"
              key={i}
              className={'daycell' + (i === day ? ' sel' : '')}
              aria-pressed={i === day}
              onClick={() => setDay(i)}
            >
              {/* Lu par un lecteur d'écran à la place des chiffres seuls */}
              <span className="sr-only">{`${DAY_NAMES[i]} : besoin ${Math.round(need.perDay[i])}, ` + people.map((p) => `${p.name} ${cap(p.id, i)}`).join(', ')}</span>
              <span className="px day-letter" aria-hidden="true">{letter}</span>
              <span className="day-need" aria-hidden="true">{Math.round(need.perDay[i])}</span>
              {people.map((p) => (
                <span key={p.id} className="px" aria-hidden="true" style={{ color: furColor(p.fur) }}>{isAbsent(state, p.id, addDays(ws, i)) ? 'abs' : cap(p.id, i)}</span>
              ))}
            </button>
          ))}
        </div>
        <span className="sub">En haut, le besoin du jour (retards compris). En dessous, ce que {people.length === 1 ? 'vous prenez' : 'chacun prend'}.</span>
      </section>

      <section className="card col">
        <div className="spread">
          <h2 className="light">{DAY_NAMES[day]}</h2>
          <span className="sub">Besoin : {Math.round(need.perDay[day])} pts</span>
        </div>
        {people.map((p) => (
          <div className="caprow" key={p.id}>
            <Avatar person={p} size={28} />
            <span className="grow">{p.name}</span>
            <Stepper
              value={cap(p.id, day)}
              label={cap(p.id, day) + ' pts'}
              color={furColor(p.fur)}
              onChange={(v) => update((s) => setCap(s, p.id, day, v, today))}
            />
          </div>
        ))}
      </section>

      <Absences state={state} today={today} open={open} />

      {extra.length && people.length > 1 ? (
        <p className="note">
          Imprévus de la semaine : {extra.map((p) => `${p.name} +${pts(oneOffs[p.id])} pts`).join(', ')}. Les tâches en attribution automatique des jours suivants en tiennent compte.
        </p>
      ) : null}
    </div>
  );
}

/** Absences : les tâches d'une personne passent aux autres ; pour tout le foyer (vacances), le ménage est en pause. */
function Absences({ state, today, open }: { state: AppState; today: ISODate; open: (m: Modal) => void }) {
  const people = peopleOf(state);
  const [who, setWho] = useState<PersonId>(people.length > 1 ? people[0].id : HOUSEHOLD);
  const all = people.length > 1 ? 'Tout le foyer' : 'Vacances';
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, 2));
  const list = state.absences.filter((a) => a.to >= today);
  return (
    <section className="col">
      <h2 className="paw-title">Absences et vacances</h2>
      <span className="sub">
        {people.length > 1 ? `Pendant une absence, les tâches passent ${people.length === 2 ? "à l'autre" : 'aux autres'}. Si tout le foyer part, le ménage est en pause.` : 'Pendant les vacances, le ménage est en pause.'} Ces jours-là ne comptent pas pour les médailles.
      </span>
      {list.map((a) => {
        const home = a.person === HOUSEHOLD;
        const p = personOf(state, a.person);
        const name = home ? all : p.name;
        return (
          <div className="histrow" key={a.id}>
            {home ? <Icon name="today" size={24} /> : <Avatar person={p} size={24} />}
            <div className="col tight grow">
              <span>{name}</span>
              <span className="sub">{a.from === a.to ? 'Le ' + formatShort(a.from) : `Du ${formatShort(a.from)} au ${formatShort(a.to)}`}</span>
            </div>
            {home ? <button type="button" className="btn small" onClick={() => open({ kind: 'vacances', date: a.from })}>Préparer</button> : null}
            <button type="button" className="sq small" aria-label={home ? 'Supprimer les vacances' : 'Supprimer l\'absence de ' + p.name} onClick={() => update((s) => removeAbsence(s, a.id))}>
              <Icon name="close" size={12} />
            </button>
          </div>
        );
      })}
      <div className="card col">
        {people.length > 1 ? <div className="choice">
          {[...people, { id: HOUSEHOLD, name: all }].map((p) => (
            <button key={p.id} type="button" className={'pill' + (who === p.id ? ' on' : '')} aria-pressed={who === p.id} onClick={() => setWho(p.id)}>
              {p.name}
            </button>
          ))}
        </div> : null}
        <div className="grid2">
          <Field label="Du"><input className="input" type="date" aria-label="Absence : du" value={from} onChange={(e) => setFrom(e.target.value || today)} /></Field>
          <Field label="Au"><input className="input" type="date" aria-label="Absence : au" value={to} onChange={(e) => setTo(e.target.value || from)} /></Field>
        </div>
        <button type="button" className="btn" onClick={() => {
          update((s) => addAbsence(s, who, from, to));
          // Animaux, visites : une seule fenêtre, facultative, juste après
          if (who === HOUSEHOLD) open({ kind: 'vacances', date: from <= to ? from : to });
        }}>{who === HOUSEHOLD ? 'Partir en vacances' : "Ajouter l'absence"}</button>
      </div>
    </section>
  );
}

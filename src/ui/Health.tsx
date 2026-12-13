/*
 * Le carnet de santé d'un animal, dans sa fiche : rappels, poids, visites, traitements, sorties.
 */
import { useMemo, useRef, useState } from 'react';
import type { Animal, AnimalActivity, AppState, HealthEntry, HealthKind, ISODate, PersonId } from '../engine/types';
import {
  ACTIVITY_IDEAS, type ActivityStatus, activityStatus, addActivity, doActivity, everyText, removeActivity, updateActivity,
  HEALTH_KINDS, OUTING_PLACES, SOINS, VACCINS, VETO_REASONS, type Reminder, deleteHealth, dueText, formatWeight, healthOf, minutesText, outingsWeek,
  parseWeight, reminderLabel, reminders, saveHealth, usualNext, weightTrend, weights, addMonths,
} from '../engine/health';
import { formatMoney, moneyInput, parseMoney } from '../engine/finance';
import { diffDays, formatShort } from '../engine/dates';
import { update } from '../store';
import { useMe } from '../sync/manager';
import { Field, LEVEL_COLOR, peopleOf, personOf, useLeave } from './common';
import { TagIcon } from './sprites';

export const KIND_ICON: Record<HealthKind, { icon: string; color: string }> = {
  poids: { icon: 'scale', color: '#8cc8ff' },
  vaccin: { icon: 'syringe', color: '#7fd38a' },
  veto: { icon: 'cross', color: '#ff8fab' },
  soin: { icon: 'pill', color: '#e3a3ff' },
  sortie: { icon: 'tree', color: '#ffd34d' },
  activite: { icon: 'scissors', color: '#7fd4ff' },
};

const REMINDER_COLOR: Record<Reminder['level'], string> = { urgent: LEVEL_COLOR.urgent, bientot: LEVEL_COLOR.todo, 'plus-tard': 'var(--muted)' };

export type Editing = { kind: HealthKind; id: string | null; preset?: Partial<HealthEntry> };

/* ---------- Onglet Santé ---------- */

export function HealthPanel({ state, animal, today, edit }: { state: AppState; animal: Animal; today: ISODate; edit: (e: Editing) => void }) {
  const rem = reminders(state, today, animal.id);
  const trend = weightTrend(state, animal.id);
  const history = healthOf(state, animal.id).filter((h) => h.kind !== 'sortie' && h.kind !== 'poids' && h.kind !== 'activite');
  const [all, setAll] = useState(false);
  return (
    <div className="col">
      <div className="healthbtns">
        {HEALTH_KINDS.filter((k) => k.id !== 'sortie' && k.id !== 'activite').map((k) => (
          <button key={k.id} type="button" className="healthbtn" onClick={() => edit({ kind: k.id, id: null })}>
            <TagIcon icon={KIND_ICON[k.id].icon} color={KIND_ICON[k.id].color} size={22} />
            <span>{k.id === 'poids' ? 'Peser' : k.one}</span>
          </button>
        ))}
      </div>

      <section className="card col tight">
        <h3 className="section-title">Rappels</h3>
        {rem.length ? (
          rem.map((r) => (
            <div key={r.entry.id} className="row reminder">
              <TagIcon icon={KIND_ICON[r.entry.kind].icon} color={KIND_ICON[r.entry.kind].color} size={20} />
              <span className="row-main">
                <span>{reminderLabel(r.entry)}</span>
                <span className="sub" style={{ color: REMINDER_COLOR[r.level] }}>
                  Le {formatShort(r.due)}, {dueText(r.days)}
                </span>
              </span>
              {r.days <= 30 ? (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => edit({ kind: r.entry.kind, id: null, preset: { name: r.entry.kind === 'veto' ? 'Contrôle' : r.entry.name, where: r.entry.where } })}
                >
                  Fait
                </button>
              ) : null}
            </div>
          ))
        ) : (
          <span className="sub">Aucun rappel prévu. Notez un vaccin ou un vermifuge : l'app calcule le prochain.</span>
        )}
      </section>

      <section className="card col tight">
        <div className="spread">
          <h3 className="section-title">Poids</h3>
          {trend ? (
            <span className="px">
              {formatWeight(trend.last)}
              {trend.delta ? <span className="sub"> ({trend.delta > 0 ? '+' : '−'}{formatWeight(Math.abs(trend.delta))})</span> : null}
            </span>
          ) : null}
        </div>
        <WeightChart points={weights(state, animal.id)} onPick={(id) => edit({ kind: 'poids', id })} ids={healthOf(state, animal.id, 'poids').map((h) => h.id).reverse()} />
      </section>

      <section className="col tight">
        <h3 className="section-title">Historique</h3>
        {history.length ? (
          <>
            {(all ? history : history.slice(0, 6)).map((h) => <HistoryRow key={h.id} state={state} h={h} onClick={() => edit({ kind: h.kind, id: h.id })} />)}
            {history.length > 6 ? <button type="button" className="linkbtn" onClick={() => setAll(!all)}>{all ? 'Moins' : `Tout voir (${history.length})`}</button> : null}
          </>
        ) : (
          <span className="sub">Les vaccins, visites et traitements notés apparaîtront ici.</span>
        )}
      </section>
    </div>
  );
}

function HistoryRow({ state, h, onClick }: { state: AppState; h: HealthEntry; onClick: () => void }) {
  const title = h.kind === 'activite' ? h.name ?? 'Activité' : h.kind === 'vaccin' ? `Vaccin ${h.name ?? ''}` : h.kind === 'veto' ? `Véto${h.name ? ' · ' + h.name : ''}` : h.kind === 'sortie' ? `${h.where ?? 'Sortie'}${h.minutes ? ' · ' + minutesText(h.minutes) : ''}` : h.name ?? 'Traitement';
  const details = [formatShort(h.date), h.kind === 'veto' && h.where ? h.where : '', h.cost ? formatMoney(h.cost, state.finance.currency) : '', h.by && peopleOf(state).length > 1 ? personOf(state, h.by).name : ''].filter(Boolean);
  return (
    <button type="button" className="row healthrow" onClick={onClick}>
      <TagIcon icon={KIND_ICON[h.kind].icon} color={KIND_ICON[h.kind].color} size={20} />
      <span className="row-main">
        <span>{title}</span>
        <span className="sub">{details.join(' · ')}{h.note ? ` · ${h.note}` : ''}</span>
      </span>
    </button>
  );
}

/* ---------- La courbe de poids ---------- */

/** Une seule série : un trait de 2 px, des points de 8 px, la dernière valeur écrite ; toucher un point le modifie. */
function WeightChart({ points, ids, onPick }: { points: { date: ISODate; grams: number }[]; ids: string[]; onPick: (id: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  if (!points.length) return <span className="sub">Pas encore de pesée.</span>;
  const W = 300;
  const H = 110;
  const pad = { l: 8, r: 8, t: 22, b: 20 };
  const t0 = Date.parse(points[0].date);
  const t1 = Date.parse(points[points.length - 1].date);
  const lo = Math.min(...points.map((p) => p.grams));
  const hi = Math.max(...points.map((p) => p.grams));
  const span = Math.max(hi - lo, Math.max(200, hi * 0.08));
  const mid = (hi + lo) / 2;
  const x = (d: ISODate) => (t1 === t0 ? W / 2 : pad.l + ((Date.parse(d) - t0) / (t1 - t0)) * (W - pad.l - pad.r));
  const y = (g: number) => pad.t + (1 - (g - (mid - span / 2)) / span) * (H - pad.t - pad.b);
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.grams).toFixed(1)}`).join(' ');
  const shown = hover ?? points.length - 1;
  const sp = points[shown];
  const labelX = Math.min(W - 40, Math.max(40, x(sp.date)));
  return (
    <div className="weightchart">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Poids : ${points.map((p) => `${formatShort(p.date)} ${formatWeight(p.grams)}`).join(', ')}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b + 4} y2={H - pad.b + 4} stroke="var(--line)" strokeWidth="1" />
        {points.length > 1 ? <path d={path} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" /> : null}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={x(p.date)} cy={y(p.grams)} r={i === shown ? 5 : 4} fill={i === shown ? 'var(--accent)' : 'var(--card)'} stroke="var(--accent)" strokeWidth="2" />
            {/* Zone de toucher plus grande que le point */}
            <rect
              x={x(p.date) - 12}
              y={0}
              width={24}
              height={H}
              fill="transparent"
              style={{ cursor: 'pointer' }}
              onPointerEnter={() => setHover(i)}
              onPointerLeave={() => setHover(null)}
              onClick={() => onPick(ids[i])}
            >
              <title>{`${formatShort(p.date)} : ${formatWeight(p.grams)}`}</title>
            </rect>
          </g>
        ))}
        <text x={labelX} y={Math.max(12, y(sp.grams) - 10)} textAnchor="middle" className="chart-label">{formatWeight(sp.grams)}</text>
        <text x={pad.l} y={H - 4} className="chart-axis">{formatShort(points[0].date)}</text>
        {points.length > 1 ? <text x={W - pad.r} y={H - 4} textAnchor="end" className="chart-axis">{formatShort(points[points.length - 1].date)}</text> : null}
      </svg>
    </div>
  );
}

/* ---------- Onglet Sorties ---------- */

export function OutingsPanel({ state, animal, today, edit }: { state: AppState; animal: Animal; today: ISODate; edit: (e: Editing) => void }) {
  const me = useMe();
  const week = outingsWeek(state, animal.id, today);
  const list = healthOf(state, animal.id, 'sortie');
  const places = OUTING_PLACES[animal.species];
  const [place, setPlace] = useState(list[0]?.where ?? places[0]);
  const quick = (minutes: number) => update((s) => saveHealth(s, { animal: animal.id, kind: 'sortie', date: today, minutes, where: place }, me, Date.now()));
  return (
    <div className="col">
      <section className="card col tight">
        <span className="px">{week.count ? `${week.count} sortie${week.count > 1 ? 's' : ''} cette semaine · ${minutesText(week.minutes)}` : 'Pas de sortie ces 7 derniers jours'}</span>
        <WeekDots state={state} animal={animal} today={today} />
      </section>
      <section className="card col tight">
        <h3 className="section-title">Noter une sortie maintenant</h3>
        <div className="chips" role="group" aria-label="Où">
          {places.map((p) => (
            <button key={p} type="button" className={'chip' + (place === p ? ' on' : '')} aria-pressed={place === p} onClick={() => setPlace(p)}>{p}</button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Durée">
          {[10, 20, 30, 45, 60].map((m) => (
            <button key={m} type="button" className="chip big" onClick={() => quick(m)}>{minutesText(m)}</button>
          ))}
          <button type="button" className="chip" onClick={() => edit({ kind: 'sortie', id: null, preset: { where: place } })}>Autre…</button>
        </div>
      </section>
      <section className="col tight">
        {list.slice(0, 12).map((h) => <HistoryRow key={h.id} state={state} h={h} onClick={() => edit({ kind: 'sortie', id: h.id })} />)}
      </section>
    </div>
  );
}

/** Les 7 derniers jours, un rond plein par jour avec sortie. */
function WeekDots({ state, animal, today }: { state: AppState; animal: Animal; today: ISODate }) {
  const days = useMemo(() => {
    const out: { date: ISODate; minutes: number }[] = [];
    const list = healthOf(state, animal.id, 'sortie');
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.parse(today + 'T12:00:00Z') - i * 86_400_000).toISOString().slice(0, 10);
      out.push({ date: d, minutes: list.filter((h) => h.date === d).reduce((a, h) => a + (h.minutes ?? 15), 0) });
    }
    return out;
  }, [state, animal.id, today]);
  const max = Math.max(30, ...days.map((d) => d.minutes));
  return (
    <div className="weekdots" role="img" aria-label={days.map((d) => `${formatShort(d.date)} : ${d.minutes ? minutesText(d.minutes) : 'pas de sortie'}`).join(', ')}>
      {days.map((d) => (
        <span key={d.date} className="weekdot" title={`${formatShort(d.date)} : ${d.minutes ? minutesText(d.minutes) : 'pas de sortie'}`}>
          <span className="weekdot-bar" style={{ height: `${d.minutes ? 6 + (d.minutes / max) * 30 : 3}px`, opacity: d.minutes ? 1 : 0.35 }} />
          <span className="sub">{new Date(d.date + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'narrow' })}</span>
        </span>
      ))}
    </div>
  );
}

/* ---------- Saisie ---------- */

export function HealthEditor({ state, animal, today, editing, done }: { state: AppState; animal: Animal; today: ISODate; editing: Editing; done: () => void }) {
  const me = useMe();
  const existing = editing.id ? state.health.find((h) => h.id === editing.id) : undefined;
  const kind = existing?.kind ?? editing.kind;
  const start = { ...editing.preset, ...existing };
  const home = state.finance.currency;
  const [date, setDate] = useState<ISODate>(start.date ?? today);
  const [name, setName] = useState(start.name ?? (kind === 'veto' ? 'Contrôle' : ''));
  const [weightText, setWeightText] = useState(start.grams ? String(start.grams / 1000).replace('.', ',') : weightTrend(state, animal.id) ? '' : '');
  const [next, setNext] = useState<ISODate | null>(start.next !== undefined ? start.next ?? null : existing ? null : kind === 'vaccin' || kind === 'soin' ? usualNext(kind, start.name ?? '', animal.species, start.date ?? today) : null);
  const [nextTouched, setNextTouched] = useState(!!existing);
  const [minutes, setMinutes] = useState(start.minutes ?? 30);
  const [where, setWhere] = useState(start.where ?? (kind === 'sortie' ? OUTING_PLACES[animal.species][0] : ''));
  const [costText, setCostText] = useState(start.cost ? moneyInput(start.cost, home) : '');
  const [toFinance, setToFinance] = useState(existing ? !!existing.expense : true);
  const [payer, setPayer] = useState<PersonId>(me ?? peopleOf(state)[0].id);
  const [note, setNote] = useState(start.note ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const grams = parseWeight(weightText);
  const cost = costText.trim() ? parseMoney(costText, home) : null;
  const pickName = (n: string) => {
    setName(n);
    if (!nextTouched && (kind === 'vaccin' || kind === 'soin')) setNext(usualNext(kind, n, animal.species, date));
  };
  const changeDate = (d: ISODate) => {
    setDate(d);
    if (!nextTouched && (kind === 'vaccin' || kind === 'soin')) setNext(usualNext(kind, name, animal.species, d));
  };
  const valid = (kind !== 'poids' || !!grams) && (kind !== 'vaccin' || !!name.trim()) && (kind !== 'soin' || !!name.trim()) && (kind !== 'sortie' || minutes > 0) && (cost === null || !Number.isNaN(cost));
  const presets = kind === 'vaccin' ? VACCINS[animal.species].map((v) => v.name) : kind === 'soin' ? SOINS.map((s) => s.name) : kind === 'veto' ? VETO_REASONS : [];
  const label = HEALTH_KINDS.find((k) => k.id === kind)!.one;

  const snap = JSON.stringify({ date, name, weightText, next, minutes, where, costText, toFinance, payer, note });
  const first = useRef(snap);
  const leave = useLeave(snap !== first.current, () => persist(), { what: existing ? 'Cette entrée a été modifiée sans être enregistrée.' : 'Cette entrée n’est pas encore enregistrée.', canSave: valid });
  const save = () => {
    leave.release();
    persist();
    done();
  };
  const persist = () => {
    update((s) =>
      saveHealth(
        s,
        {
          animal: animal.id,
          kind,
          date,
          grams: kind === 'poids' ? grams! : undefined,
          name: kind === 'vaccin' || kind === 'soin' || kind === 'veto' || kind === 'activite' ? name.trim() || undefined : undefined,
          activity: kind === 'activite' ? existing?.activity ?? editing.preset?.activity : undefined,
          next: kind === 'vaccin' || kind === 'soin' || kind === 'veto' ? next : undefined,
          minutes: kind === 'sortie' ? minutes : undefined,
          where: kind === 'sortie' || kind === 'veto' ? where.trim() || undefined : undefined,
          cost: (kind === 'veto' || kind === 'soin') && cost ? cost : undefined,
          note: note.trim() || undefined,
        },
        me,
        Date.now(),
        existing?.id,
        { expenseBy: toFinance && cost ? (existing?.expense ? s.expenses.find((x) => x.id === existing.expense)?.paidBy ?? payer : payer) : null },
      ),
    );
  };

  return (
    <div className="col">
      {leave.prompt}
      <div className="spread">
        <span className="px big">
          <TagIcon icon={KIND_ICON[kind].icon} color={KIND_ICON[kind].color} size={24} /> {existing ? `Modifier : ${label.toLowerCase()}` : label}
        </span>
      </div>

      <Field label="Date">
        <input className="input" type="date" aria-label="Date" value={date} max={kind === 'sortie' || kind === 'poids' ? today : undefined} onChange={(e) => e.target.value && changeDate(e.target.value)} />
      </Field>

      {kind === 'poids' ? (
        <Field label="Poids" hint="En kilos (4,2) ou en grammes (850 g).">
          <input className="input money-input" inputMode="decimal" aria-label="Poids" placeholder={weightTrend(state, animal.id) ? formatWeight(weightTrend(state, animal.id)!.last) : 'Par exemple 4,2'} value={weightText} autoFocus onChange={(e) => setWeightText(e.target.value)} />
        </Field>
      ) : null}

      {presets.length ? (
        <Field label={kind === 'veto' ? 'Motif' : kind === 'vaccin' ? 'Vaccin' : 'Traitement'}>
          <div className="chips" role="group" aria-label="Suggestions">
            {presets.map((p) => (
              <button key={p} type="button" className={'chip' + (name === p ? ' on' : '')} aria-pressed={name === p} onClick={() => pickName(p)}>{p}</button>
            ))}
          </div>
          <input className="input" aria-label="Nom" placeholder="Ou un autre nom" value={name} onChange={(e) => pickName(e.target.value)} />
        </Field>
      ) : null}

      {kind === 'activite' ? (
        <Field label="Activité">
          <input className="input" aria-label="Nom" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      ) : null}

      {kind === 'sortie' ? (
        <>
          <Field label="Durée">
            <div className="chips" role="group" aria-label="Durée">
              {[10, 20, 30, 45, 60, 90, 120].map((m) => (
                <button key={m} type="button" className={'chip' + (minutes === m ? ' on' : '')} aria-pressed={minutes === m} onClick={() => setMinutes(m)}>{minutesText(m)}</button>
              ))}
            </div>
          </Field>
          <Field label="Où">
            <div className="chips" role="group" aria-label="Où">
              {OUTING_PLACES[animal.species].map((p) => (
                <button key={p} type="button" className={'chip' + (where === p ? ' on' : '')} aria-pressed={where === p} onClick={() => setWhere(p)}>{p}</button>
              ))}
            </div>
            <input className="input" aria-label="Lieu" value={where} onChange={(e) => setWhere(e.target.value)} />
          </Field>
        </>
      ) : null}

      {kind === 'veto' ? (
        <Field label="Cabinet ou vétérinaire (facultatif)">
          <input className="input" aria-label="Vétérinaire" placeholder="Clinique du Vieux-Port" value={where} onChange={(e) => setWhere(e.target.value)} />
        </Field>
      ) : null}

      {kind === 'vaccin' || kind === 'soin' || kind === 'veto' ? (
        <Field label={kind === 'veto' ? 'Prochain contrôle' : 'Prochain rappel'}>
          <div className="chips" role="group" aria-label="Rappel">
            {(kind === 'vaccin' ? [12, 36] : kind === 'soin' ? [1, 3, 6] : [1, 6, 12]).map((m) => {
              const d = addMonths(date, m);
              return (
                <button key={m} type="button" className={'chip' + (next === d ? ' on' : '')} aria-pressed={next === d} onClick={() => { setNext(d); setNextTouched(true); }}>
                  {m % 12 === 0 ? `${m / 12} an${m > 12 ? 's' : ''}` : `${m} mois`}
                </button>
              );
            })}
            <button type="button" className={'chip' + (!next ? ' on' : '')} aria-pressed={!next} onClick={() => { setNext(null); setNextTouched(true); }}>Aucun</button>
          </div>
          <input className="input" type="date" aria-label="Date du rappel" value={next ?? ''} min={date} onChange={(e) => { setNext(e.target.value || null); setNextTouched(true); }} />
        </Field>
      ) : null}

      {kind === 'veto' || kind === 'soin' ? (
        <Field label="Coût (facultatif)">
          <input className="input money-input" inputMode="decimal" aria-label="Coût" placeholder={`0,00 ${home}`} value={costText} onChange={(e) => setCostText(e.target.value)} />
          {cost ? (
            <>
              <label className="checkline">
                <input type="checkbox" checked={toFinance} onChange={(e) => setToFinance(e.target.checked)} />
                <span>{existing?.expense ? 'Mettre à jour la dépense dans Finances' : 'Ajouter aux dépenses (étiquette Animaux)'}</span>
              </label>
              {toFinance && !existing?.expense && peopleOf(state).length > 1 ? (
                <div className="chips" role="group" aria-label="Payé par">
                  {peopleOf(state).map((p) => (
                    <button key={p.id} type="button" className={'chip' + (payer === p.id ? ' on' : '')} aria-pressed={payer === p.id} onClick={() => setPayer(p.id)}>Payé par {p.name}</button>
                  ))}
                </div>
              ) : null}
            </>
          ) : null}
        </Field>
      ) : null}

      <Field label="Note (facultatif)">
        <input className="input" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      <button type="button" className="btn primary" disabled={!valid} onClick={save}>{existing ? 'Enregistrer' : 'Ajouter'}</button>
      <button type="button" className="btn" onClick={done}>Annuler</button>
      {existing ? (
        confirmDelete ? (
          <div className="confirm-row">
            <span className="sub grow">Supprimer cette entrée ?{existing.expense ? ' La dépense reste dans Finances.' : ''}</span>
            <button type="button" className="btn small danger" onClick={() => { update((s) => deleteHealth(s, existing.id)); done(); }}>Supprimer</button>
          </div>
        ) : (
          <button type="button" className="linkbtn danger" onClick={() => setConfirmDelete(true)}>Supprimer</button>
        )
      ) : null}
    </div>
  );
}

/* ---------- Onglet Activités ---------- */

const RHYTHMS: [string, number | null][] = [['Quand on veut', null], ['1 sem.', 7], ['2 sem.', 14], ['3 sem.', 21], ['1 mois', 30], ['2 mois', 60], ['3 mois', 90]];

const statusText = (st: ActivityStatus, today: ISODate): string => {
  if (!st.last) return 'Jamais noté';
  const ago = diffDays(today, st.last);
  const when = ago === 0 ? "fait aujourd'hui" : ago === 1 ? 'fait hier' : `fait il y a ${ago} jours`;
  if (st.days === null) return when;
  return `${when} · ${st.days <= 0 ? (st.days === 0 ? "à refaire aujourd'hui" : `à refaire (${-st.days} j de retard)`) : st.days === 1 ? 'à refaire demain' : `à refaire dans ${st.days} jours`}`;
};

export function ActivitiesPanel({ state, animal, today }: { state: AppState; animal: Animal; today: ISODate }) {
  const me = useMe();
  const list = activityStatus(state, animal, today).sort((a, b) => (a.days ?? 999) - (b.days ?? 999));
  const [adding, setAdding] = useState(!list.length);
  const [editing, setEditing] = useState<string | null>(null);
  const [justDone, setJustDone] = useState<string | null>(null);
  const history = healthOf(state, animal.id, 'activite').slice(0, 8);
  const color = (st: ActivityStatus) => (st.level === 'urgent' ? LEVEL_COLOR.urgent : st.level === 'bientot' ? LEVEL_COLOR.todo : undefined);
  return (
    <div className="col">
      {list.map((st) =>
        editing === st.activity.id ? (
          <ActivityEditor key={st.activity.id} state={state} animal={animal} activity={st.activity} done={() => setEditing(null)} />
        ) : (
          <div key={st.activity.id} className="row activity">
            <TagIcon icon="scissors" color={KIND_ICON.activite.color} size={20} />
            <button type="button" className="row-main" onClick={() => setEditing(st.activity.id)}>
              <span>{st.activity.name}</span>
              <span className="sub" style={{ color: color(st) }}>{statusText(st, today)}</span>
              <span className="sub">{everyText(st.activity.every)}</span>
            </button>
            <button
              type="button"
              className={'btn small' + (st.level === 'urgent' || st.level === 'jamais' ? ' primary' : '')}
              disabled={st.last === today && justDone === st.activity.id}
              onClick={() => { update((s) => doActivity(s, animal.id, st.activity.id, today, me, Date.now())); setJustDone(st.activity.id); }}
            >
              {st.last === today && justDone === st.activity.id ? 'Noté' : 'Fait'}
            </button>
          </div>
        ),
      )}

      {adding ? <NewActivity state={state} animal={animal} done={() => setAdding(false)} /> : <button type="button" className="btn small" onClick={() => setAdding(true)}>+ Nouvelle activité</button>}

      {history.length ? (
        <section className="col tight">
          <h3 className="section-title">Dernières fois</h3>
          {history.map((h) => (
            <div key={h.id} className="row healthrow">
              <span className="row-main">
                <span>{h.name}</span>
                <span className="sub">{formatShort(h.date)}{h.by && peopleOf(state).length > 1 ? ` · ${personOf(state, h.by).name}` : ''}</span>
              </span>
              <button type="button" className="iconbtn small" aria-label={`Annuler : ${h.name} le ${formatShort(h.date)}`} onClick={() => update((s) => deleteHealth(s, h.id))}>×</button>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  );
}

function NewActivity({ state, animal, done }: { state: AppState; animal: Animal; done: () => void }) {
  const [name, setName] = useState('');
  const [every, setEvery] = useState<number | null>(null);
  const [custom, setCustom] = useState('');
  const same = state.animals.filter((a) => a.species === animal.species && a.id !== animal.id);
  const [all, setAll] = useState(same.length > 0);
  const have = new Set((animal.activities ?? []).map((a) => a.name.toLowerCase()));
  const ideas = ACTIVITY_IDEAS[animal.species].filter((i) => !have.has(i.name.toLowerCase()));
  const days = custom.trim() ? Math.max(1, Math.round(Number(custom))) : every;
  const persist = () => update((s) => addActivity(s, [animal.id, ...(all ? same.map((a) => a.id) : [])], name, Number.isFinite(days as number) ? days : null));
  const leave = useLeave(!!name.trim() || every !== null || !!custom, persist, { what: 'La nouvelle activité n’est pas encore ajoutée.', canSave: !!name.trim() });
  const save = () => {
    if (!name.trim()) return;
    leave.release();
    persist();
    setName('');
    setEvery(null);
    setCustom('');
    done();
  };
  return (
    <section className="card col tight">
      {leave.prompt}
      <h3 className="section-title">Nouvelle activité</h3>
      {ideas.length ? (
        <div className="chips" role="group" aria-label="Idées">
          {ideas.map((i) => (
            <button key={i.name} type="button" className={'chip' + (name === i.name ? ' on' : '')} aria-pressed={name === i.name} onClick={() => { setName(i.name); setEvery(i.every); setCustom(''); }}>{i.name}</button>
          ))}
        </div>
      ) : null}
      <input className="input" aria-label="Nom de l'activité" placeholder="Ou la vôtre : jouer à la canne à pêche..." value={name} onChange={(e) => setName(e.target.value)} />
      <span className="sub">Revient</span>
      <div className="chips" role="group" aria-label="Rythme">
        {RHYTHMS.map(([label, d]) => (
          <button key={label} type="button" className={'chip' + (!custom && every === d ? ' on' : '')} aria-pressed={!custom && every === d} onClick={() => { setEvery(d); setCustom(''); }}>{label}</button>
        ))}
      </div>
      <input className="input small" inputMode="numeric" aria-label="Tous les combien de jours" placeholder="Ou tous les … jours" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} />
      {same.length ? (
        <label className="checkline">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          <span>Aussi pour {same.map((a) => a.name).join(', ')}</span>
        </label>
      ) : null}
      <div className="grid2">
        <button type="button" className="btn small primary" disabled={!name.trim()} onClick={save}>Ajouter</button>
        <button type="button" className="btn small" onClick={done}>Annuler</button>
      </div>
    </section>
  );
}

function ActivityEditor({ state, animal, activity, done }: { state: AppState; animal: Animal; activity: AnimalActivity; done: () => void }) {
  const [name, setName] = useState(activity.name);
  const [every, setEvery] = useState<number | null>(activity.every);
  const [custom, setCustom] = useState(activity.every && !RHYTHMS.some(([, d]) => d === activity.every) ? String(activity.every) : '');
  const [confirm, setConfirm] = useState(false);
  const days = custom.trim() ? Math.max(1, Math.round(Number(custom))) : every;
  void state;
  const persist = () => update((s) => updateActivity(s, animal.id, activity.id, { name: name.trim(), every: days }));
  const leave = useLeave(name !== activity.name || days !== activity.every, persist, { what: 'L’activité a été modifiée sans être enregistrée.', canSave: !!name.trim() });
  return (
    <section className="card col tight">
      {leave.prompt}
      <input className="input" aria-label="Nom de l'activité" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="chips" role="group" aria-label="Rythme">
        {RHYTHMS.map(([label, d]) => (
          <button key={label} type="button" className={'chip' + (!custom && every === d ? ' on' : '')} aria-pressed={!custom && every === d} onClick={() => { setEvery(d); setCustom(''); }}>{label}</button>
        ))}
      </div>
      <input className="input small" inputMode="numeric" aria-label="Tous les combien de jours" placeholder="Ou tous les … jours" value={custom} onChange={(e) => setCustom(e.target.value.replace(/\D/g, ''))} />
      <div className="grid3">
        <button type="button" className="btn small primary" disabled={!name.trim()} onClick={() => { leave.release(); persist(); done(); }}>OK</button>
        <button type="button" className="btn small" onClick={done}>Annuler</button>
        {confirm ? (
          <button type="button" className="btn small danger" onClick={() => { update((s) => removeActivity(s, animal.id, activity.id)); done(); }}>Vraiment ?</button>
        ) : (
          <button type="button" className="btn small danger" onClick={() => setConfirm(true)}>Retirer</button>
        )}
      </div>
    </section>
  );
}

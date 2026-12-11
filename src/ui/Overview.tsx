import { type ReactNode, useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { formatShort } from '../engine/dates';
import { formatMoney } from '../engine/finance';
import { courseStats, moneyStats, periodStart, usStats } from '../engine/overview';
import { Avatar, peopleOf } from './common';
import { Bilan } from './Bilan';
import { BlinkCat, TagIcon } from './sprites';

type Part = 'menage' | 'courses' | 'finances' | 'nous';
type Range = 1 | 3 | 12;
const RANGES: { id: Range; label: string }[] = [
  { id: 1, label: 'Ce mois' },
  { id: 3, label: '3 mois' },
  { id: 12, label: '12 mois' },
];

const monthShort = (m: string) => new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
const monthLong = (m: string) => new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

/** L'onglet Bilan : ménage, courses, finances et vie à plusieurs, au même endroit. */
export function Overview({ state, today, usLabel }: { state: AppState; today: ISODate; usLabel: string }) {
  const [part, setPart] = useState<Part>('menage');
  const [range, setRange] = useState<Range>(1);
  const from = periodStart(today, range);
  const parts: { id: Part; label: string }[] = [
    { id: 'menage', label: 'Ménage' },
    { id: 'courses', label: 'Courses' },
    { id: 'finances', label: 'Finances' },
    { id: 'nous', label: usLabel },
  ];
  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">{state.home.name}</span>
          <h1>Bilan</h1>
        </div>
        <BlinkCat fur="blanc" mood="ok" size={40} />
      </header>
      <div className="grid4" role="tablist" aria-label="Rubriques du bilan">
        {parts.map((p) => (
          <button type="button" role="tab" key={p.id} className={'pill tab small' + (p.id === part ? ' on' : '')} aria-selected={p.id === part} onClick={() => setPart(p.id)}>{p.label}</button>
        ))}
      </div>
      {part === 'menage' ? (
        <Bilan state={state} today={today} />
      ) : (
        <>
          <div className="grid3" role="group" aria-label="Période">
            {RANGES.map((r) => (
              <button type="button" key={r.id} className={'pill tab' + (r.id === range ? ' on' : '')} aria-pressed={r.id === range} onClick={() => setRange(r.id)}>{r.label}</button>
            ))}
          </div>
          {part === 'courses' ? <CoursesBilan state={state} from={from} today={today} /> : null}
          {part === 'finances' ? <MoneyBilan state={state} from={from} today={today} /> : null}
          {part === 'nous' ? <UsBilan state={state} from={from} today={today} /> : null}
          <span className="hint">Du {formatShort(from)} au {formatShort(today)}.</span>
        </>
      )}
    </div>
  );
}

function Tile({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="card stattile">
      <span className="px stat-num">{value}</span>
      <span className="sub">{label}</span>
    </div>
  );
}

/** Barres horizontales, une couleur, une valeur au bout de chaque barre. */
function HBars({ rows }: { rows: { key: string; label: ReactNode; value: number; shown: string; color?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <>
      {rows.map((r) => (
        <div key={r.key} className="hbar">
          <span className="hbar-name with-icon">{r.label}</span>
          <span className="hbar-track"><span className="hbar-fill" style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.color }} /></span>
          <span className="px hbar-val">{r.shown}</span>
        </div>
      ))}
    </>
  );
}

/* ---------- Courses ---------- */

function CoursesBilan({ state, from, today }: { state: AppState; from: ISODate; today: ISODate }) {
  const c = useMemo(() => courseStats(state, from, today), [state, from, today]);
  const people = peopleOf(state);
  if (!c.bought) return <Empty text="Aucun achat coché sur cette période. Les articles cochés dans la liste de courses comptent ici." />;
  return (
    <>
      <div className="grid3">
        <Tile value={c.bought} label="articles achetés" />
        <Tile value={c.trips} label={c.trips > 1 ? 'jours de courses' : 'jour de courses'} />
        <Tile value={Math.round((c.bought / Math.max(1, c.trips)) * 10) / 10} label="articles par fois" />
      </div>
      <section className="card col">
        <h2 className="light">Les plus achetés</h2>
        <HBars rows={c.topItems.map((x) => ({ key: x.key, label: x.label, value: x.count, shown: `${x.count} fois` }))} />
      </section>
      <section className="card col">
        <h2 className="light">Par rayon</h2>
        <HBars rows={c.bySection.map((x) => ({ key: x.key, label: x.label, value: x.count, shown: String(x.count) }))} />
      </section>
      {people.length > 1 ? (
        <section className="card col">
          <h2 className="light">Qui a fait les courses</h2>
          <HBars rows={people.map((p) => ({ key: p.id, label: <><Avatar person={p} size={18} /> {p.name}</>, value: c.byPerson[p.id] ?? 0, shown: `${c.byPerson[p.id] ?? 0} article${(c.byPerson[p.id] ?? 0) > 1 ? 's' : ''}` }))} />
        </section>
      ) : null}
    </>
  );
}

/* ---------- Finances ---------- */

function MoneyBilan({ state, from, today }: { state: AppState; from: ISODate; today: ISODate }) {
  const m = useMemo(() => moneyStats(state, from, today), [state, from, today]);
  const home = state.finance.currency;
  const people = peopleOf(state);
  const [pick, setPick] = useState<number | null>(null);
  if (!m.total) return <Empty text="Aucune dépense sur cette période." />;
  const sel = pick ?? m.months.length - 1;
  const max = Math.max(1, ...m.months.map((x) => x.total));
  const avg = Math.round(m.total / m.months.length);
  return (
    <>
      <div className={m.months.length > 1 ? 'grid2' : 'col'}>
        <Tile value={formatMoney(m.total, home)} label="dépensés" />
        {m.months.length > 1 ? <Tile value={formatMoney(avg, home)} label="par mois en moyenne" /> : null}
      </div>
      {m.months.length > 1 ? (
        <section className="card col">
          <h2 className="light">Par mois</h2>
          <div className="bars tall" role="list" aria-label="Dépenses par mois">
            {m.months.map((x, i) => (
              <button type="button" role="listitem" key={x.month} className={'barcol' + (i === sel ? ' sel' : '')} aria-label={`${monthLong(x.month)} : ${formatMoney(x.total, home)}`} onClick={() => setPick(i)}>
                <span className="bar-area">{x.total ? <span className="bar-done" style={{ height: `${Math.max(2, (x.total / max) * 100)}%` }} /> : null}</span>
              </button>
            ))}
          </div>
          <div className="bars ticks" aria-hidden="true">
            {m.months.map((x, i) => <span key={x.month} className={'tick' + (i === sel ? ' sel' : '')}>{monthShort(x.month).slice(0, 3)}</span>)}
          </div>
          <div className="readout" role="status">
            <span className="px">{monthLong(m.months[sel].month)} : {formatMoney(m.months[sel].total, home)}</span>
          </div>
        </section>
      ) : null}
      <section className="card col">
        <h2 className="light">Par étiquette</h2>
        <HBars
          rows={m.byTag.map(({ tag, total }) => {
            const t = state.tags.find((x) => x.id === tag);
            return { key: tag ?? 'none', label: <>{t ? <TagIcon icon={t.icon} color={t.color} size={16} /> : null}{t?.name ?? 'Sans étiquette'}</>, value: total, shown: formatMoney(total, home), color: t?.color };
          })}
        />
      </section>
      {people.length > 1 ? (
        <section className="card col">
          <h2 className="light">Payé et consommé</h2>
          {people.map((p) => {
            const v = m.byPerson[p.id] ?? { paid: 0, share: 0 };
            return (
              <div key={p.id} className="col tight">
                <span className="with-icon"><Avatar person={p} size={20} /> <span className="px">{p.name}</span></span>
                <HBars
                  rows={[
                    { key: 'paid', label: 'a payé', value: v.paid, shown: formatMoney(v.paid, home) },
                    { key: 'share', label: 'sa part', value: v.share, shown: formatMoney(v.share, home), color: 'var(--muted)' },
                  ]}
                />
              </div>
            );
          })}
          <span className="hint">L'écart entre les deux se règle dans Finances, Soldes.</span>
        </section>
      ) : null}
    </>
  );
}

/* ---------- Nous ---------- */

function UsBilan({ state, from, today }: { state: AppState; from: ISODate; today: ISODate }) {
  const u = useMemo(() => usStats(state, from, today), [state, from, today]);
  const people = peopleOf(state);
  const notes = Object.values(u.notesBy).reduce((a, b) => a + b, 0);
  if (!u.wishesAdded && !u.wishesDone.length && !notes && !u.waiting.length) return <Empty text="Rien de noté sur cette période : ni envie, ni petit mot." />;
  return (
    <>
      <div className="grid3">
        <Tile value={u.wishesDone.length} label={u.wishesDone.length > 1 ? 'envies réalisées' : 'envie réalisée'} />
        <Tile value={u.wishesAdded} label={u.wishesAdded > 1 ? 'nouvelles envies' : 'nouvelle envie'} />
        <Tile value={notes} label={notes > 1 ? 'petits mots' : 'petit mot'} />
      </div>
      {u.wishesDone.length ? (
        <section className="card col">
          <h2 className="light">Ce qu'on a fait</h2>
          {u.wishesDone.map((w, i) => (
            <div key={w.text + i} className="spread statline">
              <span>{w.text}</span>
              <span className="sub">{formatShort(w.date)}</span>
            </div>
          ))}
        </section>
      ) : null}
      {u.waiting.length ? (
        <section className="card col">
          <h2 className="light">Envies qui attendent</h2>
          {u.waiting.map((w, i) => (
            <div key={w.text + i} className="spread statline">
              <span>{w.text}</span>
              {people.length > 1 && w.likes > 1 ? <span className="sub">{w.likes} « moi aussi »</span> : null}
            </div>
          ))}
        </section>
      ) : null}
      {people.length > 1 && notes ? (
        <section className="card col">
          <h2 className="light">Petits mots</h2>
          {people.map((p) => (
            <div key={p.id} className="spread statline">
              <span className="with-icon"><Avatar person={p} size={20} /> {p.name}</span>
              <span className="sub">{u.notesBy[p.id] ?? 0} écrit{(u.notesBy[p.id] ?? 0) > 1 ? 's' : ''} · {u.heartsTo[p.id] ?? 0} cœur{(u.heartsTo[p.id] ?? 0) > 1 ? 's' : ''} reçu{(u.heartsTo[p.id] ?? 0) > 1 ? 's' : ''}</span>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <div className="empty">
      <BlinkCat fur="gris" mood="sleep" size={56} />
      <span className="sub">{text}</span>
    </div>
  );
}

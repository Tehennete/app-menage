import { type ReactNode, useMemo, useState } from 'react';
import type { AppState, ISODate } from '../engine/types';
import { formatShort } from '../engine/dates';
import { formatMoney } from '../engine/finance';
import { courseStats, moneyStats, periodStart, usStats } from '../engine/overview';
import { monthName, monthSummary, shiftMonth, summaryText } from '../engine/summary';
import { formatWeight, minutesText } from '../engine/health';
import { durationLabel } from '../engine/statistics';
import { AnimalAvatar, Avatar, HeadCat, type Modal, peopleOf, personOf } from './common';
import { Bilan } from './Bilan';
import { BlinkCat, Icon, TagIcon } from './sprites';

type Part = 'mois' | 'menage' | 'courses' | 'finances' | 'nous';
type Range = 1 | 3 | 12;
const RANGES: { id: Range; label: string }[] = [
  { id: 1, label: 'Ce mois' },
  { id: 3, label: '3 mois' },
  { id: 12, label: '12 mois' },
];

const monthShort = (m: string) => new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
const monthLong = (m: string) => new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });

/** L'onglet Bilan : ménage, courses, finances et vie à plusieurs, au même endroit. */
export function Overview({ state, today, usLabel, open }: { state: AppState; today: ISODate; usLabel: string; open: (m: Modal) => void }) {
  const [part, setPart] = useState<Part>('mois');
  const [range, setRange] = useState<Range>(1);
  const from = periodStart(today, range);
  const parts: { id: Part; label: string }[] = [
    { id: 'mois', label: 'Le mois' },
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
        <HeadCat state={state} fur="blanc" open={open} index={5} tab="moi" />
      </header>
      <div className="grid5" role="tablist" aria-label="Rubriques du bilan">
        {parts.map((p) => (
          <button type="button" role="tab" key={p.id} className={'pill tab small' + (p.id === part ? ' on' : '')} aria-selected={p.id === part} onClick={() => setPart(p.id)}>{p.label}</button>
        ))}
      </div>
      {part === 'mois' ? (
        <MonthView state={state} today={today} />
      ) : part === 'menage' ? (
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

/* ---------- Le résumé du mois ---------- */

function MonthView({ state, today }: { state: AppState; today: ISODate }) {
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [shared, setShared] = useState('');
  const s = useMemo(() => monthSummary(state, month), [state, month]);
  const home = state.finance.currency;
  const people = peopleOf(state);
  const several = people.length > 1;
  const first = (state.createdOn < (state.expenses[0]?.date ?? state.createdOn) ? state.createdOn : state.expenses[0]?.date ?? state.createdOn).slice(0, 7);
  const text = summaryText(state, s);
  const shareIt = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: `${state.home.name} · ${monthName(month)}`, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShared('Résumé copié : collez-le dans une conversation.');
    } catch {
      setShared('');
    }
  };
  return (
    <>
      <div className="monthnav">
        <button type="button" className="sq" aria-label="Mois précédent" disabled={month <= first} onClick={() => { setMonth(shiftMonth(month, -1)); setShared(''); }}><Icon name="back" size={12} /></button>
        <span className="px summonth">{monthName(month).replace(/^./, (c) => c.toUpperCase())}{month === current ? ' (en cours)' : ''}</span>
        <button type="button" className="sq flipx" aria-label="Mois suivant" disabled={month >= current} onClick={() => { setMonth(shiftMonth(month, 1)); setShared(''); }}><Icon name="back" size={12} /></button>
      </div>

      {s.empty ? <Empty text="Rien de noté ce mois-ci." /> : null}

      {s.chores.tasks ? (
        <section className="card col">
          <h2 className="light">Ménage</h2>
          <div className="grid3">
            <Tile value={s.chores.tasks} label={s.chores.tasks > 1 ? 'tâches faites' : 'tâche faite'} />
            <Tile value={s.chores.minutes ? durationLabel(s.chores.minutes) : '–'} label="de ménage" />
            <Tile value={s.chores.points} label="points" />
          </div>
          {several ? <HBars rows={people.map((p) => ({ key: p.id, label: <><Avatar person={p} size={18} /> {p.name}</>, value: s.chores.byPerson[p.id] ?? 0, shown: `${s.chores.byPerson[p.id] ?? 0} pts` }))} /> : null}
          {s.chores.top.length ? <span className="sub">Le plus fait : {s.chores.top.map((x) => `${x.name} (${x.count})`).join(', ')}</span> : null}
          {s.chores.room ? <span className="sub">La pièce la plus soignée : {s.chores.room}</span> : null}
        </section>
      ) : null}

      {s.money.total ? (
        <section className="card col">
          <h2 className="light">Finances</h2>
          <Tile value={formatMoney(s.money.total, home)} label="dépensés" />
          <HBars rows={s.money.topTags.map((x) => ({ key: x.name, label: x.name, value: x.total, shown: formatMoney(x.total, home) }))} />
          {several ? (
            <span className="sub">
              À la fin du mois : {s.money.owed.length ? s.money.owed.map((t) => `${personOf(state, t.from).name} doit ${formatMoney(t.amount, home)} à ${personOf(state, t.to).name}`).join(', ') : 'les comptes sont à zéro'}.
            </span>
          ) : null}
        </section>
      ) : null}

      {s.shopping.bought ? (
        <section className="card col">
          <h2 className="light">Courses</h2>
          <div className="grid2">
            <Tile value={s.shopping.bought} label="articles achetés" />
            <Tile value={s.shopping.checkouts} label={s.shopping.checkouts > 1 ? 'passages en caisse' : 'passage en caisse'} />
          </div>
          {s.shopping.top.length ? <span className="sub">Le plus acheté : {s.shopping.top.join(', ')}</span> : null}
        </section>
      ) : null}

      {s.animals.some((a) => a.weight || a.vaccins.length || a.soins.length || a.vetVisits || a.outings) ? (
        <section className="card col">
          <h2 className="light">Les animaux</h2>
          {s.animals.map((a) => {
            const animal = state.animals.find((x) => x.id === a.id)!;
            const bits = [
              a.weight ? `${formatWeight(a.weight.grams)}${a.weight.delta ? ` (${a.weight.delta > 0 ? '+' : '−'}${formatWeight(Math.abs(a.weight.delta))})` : ''}` : '',
              a.vaccins.length ? `Vaccin : ${a.vaccins.join(', ')}` : '',
              a.soins.length ? a.soins.join(', ') : '',
              a.vetVisits ? `${a.vetVisits} visite${a.vetVisits > 1 ? 's' : ''} chez le véto` : '',
              a.outings ? `${a.outings} sortie${a.outings > 1 ? 's' : ''} (${minutesText(a.outingMinutes)})` : '',
            ].filter(Boolean);
            if (!bits.length) return null;
            return (
              <div key={a.id} className="row">
                <AnimalAvatar animal={animal} size={32} />
                <span className="row-main">
                  <span className="px">{a.name}</span>
                  <span className="sub">{bits.join(' · ')}</span>
                </span>
              </div>
            );
          })}
        </section>
      ) : null}

      {s.us.notes || s.us.wishesDone.length ? (
        <section className="card col">
          <h2 className="light">À plusieurs</h2>
          {s.us.wishesDone.length ? <span>Envies réalisées : {s.us.wishesDone.join(', ')}</span> : null}
          {s.us.notes ? <span className="sub">{s.us.notes} petit{s.us.notes > 1 ? 's' : ''} mot{s.us.notes > 1 ? 's' : ''}{s.us.hearts ? `, ${s.us.hearts} cœur${s.us.hearts > 1 ? 's' : ''}` : ''}</span> : null}
        </section>
      ) : null}

      {!s.empty ? (
        <button type="button" className="btn primary" onClick={() => void shareIt()}>Partager le résumé</button>
      ) : null}
      {shared ? <span className="note" role="status">{shared}</span> : null}
    </>
  );
}

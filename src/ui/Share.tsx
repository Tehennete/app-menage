import { useRef, useState } from 'react';
import type { AppState, ISODate, IncomeReminder, PersonId, RecurringExpense, ShareGoal, ShareMode, SharePeriod, Split } from '../engine/types';
import { ensureTags, formatMoney, moneyInput, parseMoney, redistribute } from '../engine/finance';
import {
  DEFAULT_GAP, DEFAULT_REMINDER, type GoalOption, type RecurringInput, compareGoals, confirmIncome, deleteRecurring, everyLabel, gapOf, goalOf, incomeAt, incomeOf, incomesDue, monthOf,
  monthlyAmount, nextOccurrence, nextReminder, periodShare, reminderLabel, reminderMonth, ruleApplies, ruleOf, saveRecurring, setIncome, setRule, setTax, shiftMonth, taxOf,
} from '../engine/share';
import { DAY_NAMES, formatLong, formatShort, parseISO, todayISO } from '../engine/dates';
import { update } from '../store';
import { useMe } from '../sync/manager';
import { Avatar, Choice, Field, type Modal, Sheet, evenLabel, evenText, namesOf, peopleOf, personOf, useLeave } from './common';
import { Icon, TagIcon } from './sprites';

const monthTitle = (m: string) => {
  const t = new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const pct = (w: number) => `${Math.round(w * 100)} %`;
const PERIODS: { value: SharePeriod; label: string; hint: string; short: string }[] = [
  { value: 'mois', label: 'Chaque mois', short: 'revenus du mois', hint: 'La part suit les revenus de chaque mois.' },
  { value: 'trimestre', label: 'Chaque trimestre', short: 'revenus du trimestre', hint: 'Une part par trimestre, sur les revenus du trimestre.' },
  { value: 'glissant', label: 'Les 3 derniers mois', short: 'revenus des 3 derniers mois', hint: 'Les revenus des 3 derniers mois : lisse les gros et les petits mois.' },
  { value: 'glissant6', label: 'Les 6 derniers mois', short: 'revenus des 6 derniers mois', hint: 'Les revenus des 6 derniers mois : pour des revenus très irréguliers.' },
  { value: 'glissant12', label: 'Les 12 derniers mois', short: 'revenus des 12 derniers mois', hint: 'Les revenus de l’année écoulée : la part bouge très peu d’un mois à l’autre.' },
];
const periodOf = (p: SharePeriod) => PERIODS.find((x) => x.value === p) ?? PERIODS[2];
const GOAL_HINT: Record<ShareGoal, string> = {
  prorata: 'Chacun paie la même part de ce qu’il gagne. Celui qui gagne plus garde plus, dans la même proportion que les revenus.',
  ecart: 'Vous choisissez de combien celui qui gagne le plus peut garder plus que celui qui gagne le moins, une fois les dépenses communes payées.',
  reste: 'Après les dépenses communes, il reste la même somme à chacun.',
};
const signed = (n: number) => (Math.round(n) > 0 ? '+' : '') + Math.round(n) + ' %';
const startOfDay = (d: ISODate) => parseISO(d).getTime();
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/* ---------- Réglages › Finances : la règle ---------- */

export function RulePanel({ state, open }: { state: AppState; open: (m: Modal) => void }) {
  const rule = ruleOf(state);
  const people = peopleOf(state);
  const home = state.finance.currency;
  const tags = ensureTags(state).tags;
  const fixed = rule.fixed ?? Object.fromEntries(people.map((p, i) => [p.id, i === 0 ? 10000 - Math.floor(10000 / people.length) * (people.length - 1) : Math.floor(10000 / people.length)]));
  if (people.length < 2) return <p className="hint">La répartition des dépenses sert quand on est plusieurs dans le foyer.</p>;
  const setMode = (mode: ShareMode) => update((s) => setRule(s, { mode, ...(mode === 'fixe' && !ruleOf(s).fixed ? { fixed } : {}) }));
  const toggleTag = (id: string) => {
    const all = tags.map((t) => t.id);
    const cur = rule.tags ?? all;
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    update((s) => setRule(s, { tags: next.length === all.length ? null : next }));
  };
  const month = monthOf(todayISO());
  const share = periodShare(state, month);
  // Des dépenses « Foyer » des mois passés : un changement de règle ne les touche pas, on le dit
  const pastRuled = state.expenses.some((e) => e.kind === 'depense' && e.split.mode === 'foyer' && monthOf(e.date) < month);
  const zero = rule.mode === 'fixe' ? people.filter((p) => !(fixed[p.id] > 0)) : [];
  return (
    <div className="card col">
      <Choice<ShareMode>
        label="Répartition des dépenses communes"
        value={rule.mode}
        onChange={setMode}
        options={[{ value: 'egal', label: evenLabel(peopleOf(state).length) }, { value: 'fixe', label: 'Pourcentage' }, { value: 'revenus', label: 'Selon les revenus' }]}
      />
      {rule.mode === 'egal' ? <span className="hint">Chaque dépense est partagée à parts égales (on peut toujours changer une dépense à part).</span> : null}
      {pastRuled ? <span className="hint">Un changement vaut à partir de ce mois-ci : les mois passés gardent leur partage, et les soldes ne bougent pas.</span> : null}

      {rule.mode === 'fixe' ? (
        <div className="col tight">
          {people.map((p) => (
            <label key={p.id} className="splitrow">
              <span className="checkline grow"><Avatar person={p} size={22} /><span>{p.name}</span></span>
              <span className="splitval">
                <input
                  className="input small"
                  inputMode="decimal"
                  aria-label={'Part de ' + p.name}
                  value={String((fixed[p.id] ?? 0) / 100).replace('.', ',')}
                  onChange={(e) => {
                    const v = Math.round(Number(e.target.value.replace(',', '.')) * 100);
                    if (!Number.isFinite(v)) return;
                    update((s) => setRule(s, { fixed: redistribute(people.map((x) => x.id), fixed, 10000, [], p.id, v) }));
                  }}
                />
                <span className="sub">%</span>
              </span>
            </label>
          ))}
          {zero.length ? <span className="note warn">{namesOf(state, zero.map((p) => p.id))} {zero.length > 1 ? 'sont' : 'est'} à 0 % : {zero.length > 1 ? 'ils ne paient' : 'ne paie'} rien des dépenses « Foyer ».</span> : null}
        </div>
      ) : null}

      {rule.mode === 'revenus' ? (
        <>
          <GoalPanel state={state} month={month} />
          <Field label="Revenus pris en compte" hint={periodOf(rule.period).hint}>
            <select className="input" aria-label="Revenus pris en compte" value={rule.period} onChange={(e) => update((s) => setRule(s, { period: e.target.value as SharePeriod }))}>
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </Field>
          <button type="button" className="btn small" onClick={() => open({ kind: 'incomes', fromSettings: true })}>Saisir les revenus</button>
          {share.missing.length ? (
            <span className="note warn">Revenus à saisir : {namesOf(state, share.missing)}. En attendant, c’est {evenText(peopleOf(state).length)}.</span>
          ) : null}
          <ReminderPanel state={state} />
          <label className="checkline">
            <input type="checkbox" checked={!!rule.hidden} onChange={(e) => update((s) => setRule(s, { hidden: e.target.checked }))} />
            <span className="grow">Masquer les revenus des autres (seule la part qui en sort est affichée)</span>
          </label>
        </>
      ) : null}

      {rule.mode !== 'egal' ? (
        <Field label="Étiquettes concernées" hint={`Les nouvelles dépenses de ces étiquettes suivent la règle ; les autres restent ${evenText(people.length)}. Les dépenses déjà enregistrées ne changent pas.`}>
          <div className="taggrid small" role="group" aria-label="Étiquettes concernées">
            {tags.map((t) => {
              const on = rule.tags === null || rule.tags.includes(t.id);
              return (
                <button key={t.id} type="button" className={'tagbtn' + (on ? ' on' : '')} aria-pressed={on} onClick={() => toggleTag(t.id)}>
                  <TagIcon icon={t.icon} color={t.color} size={18} />
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>
        </Field>
      ) : null}
      {rule.mode !== 'egal' && !share.missing.length ? (
        <span className="sub">Ce mois-ci : {people.map((p) => `${p.name} ${pct(share.weights[p.id] ?? 0)}`).join(' · ')}{share.total ? ` (sur ${formatMoney(share.total, home)} de dépenses)` : ''}.</span>
      ) : null}
    </div>
  );
}

/* ---------- Selon les revenus : l'objectif ---------- */

/** L'objectif (prorata, écart choisi, même reste), le réglage de l'écart, et la comparaison des options. */
function GoalPanel({ state, month }: { state: AppState; month: string }) {
  const rule = ruleOf(state);
  const me = useMe();
  const home = state.finance.currency;
  const [compare, setCompare] = useState(false);
  const g = goalOf(rule);
  const goal: ShareGoal = g === 'melange' ? 'ecart' : g;
  const gap = rule.gap ?? DEFAULT_GAP;
  const [text, setText] = useState(String(gap));
  const cmp = compareGoals(state, month);
  const opt = (id: GoalOption['id']) => cmp?.options.find((o) => o.id === id);
  const share = periodShare(state, month);
  const real = gapOf(share);
  const setGap = (v: number) => {
    const n = Math.max(0, Math.min(300, Math.round(v)));
    setText(String(n));
    update((s) => setRule(s, { goal: 'ecart', gap: n }));
  };
  const hide = (p: PersonId) => !!rule.hidden && p !== me;
  const name = (p: PersonId) => personOf(state, p).name;
  const half = opt('egal')?.result;
  const pro = opt('prorata')?.result;
  return (
    <>
      <Field label="Objectif" hint={GOAL_HINT[goal]}>
        <Choice<ShareGoal>
          label="Objectif"
          value={goal}
          onChange={(v) => update((s) => setRule(s, { goal: v, ...(v === 'ecart' && ruleOf(s).gap === undefined ? { gap: DEFAULT_GAP } : {}) }))}
          options={[{ value: 'prorata', label: 'Prorata' }, { value: 'ecart', label: 'Écart choisi' }, { value: 'reste', label: 'Même reste' }]}
        />
      </Field>
      {goal === 'ecart' ? (
        <div className="col tight">
          <label className="splitrow">
            <span className="grow">Celui qui gagne le plus garde</span>
            <span className="splitval">
              <input
                className="input small gapinput"
                inputMode="numeric"
                aria-label="Écart visé, en pourcentage"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  const v = Number(e.target.value.replace(',', '.'));
                  if (e.target.value.trim() && Number.isFinite(v) && v >= 0) update((s) => setRule(s, { goal: 'ecart', gap: Math.min(300, Math.round(v)) }));
                }}
                onBlur={() => setText(String(ruleOf(state).gap ?? DEFAULT_GAP))}
              />
              <span className="sub nowrap">% de plus</span>
            </span>
          </label>
          <div className="chips" role="group" aria-label="Écarts courants">
            {[0, 5, 10, 15, 20, 30].map((v) => (
              <button key={v} type="button" className={'chip big' + (v === gap ? ' on' : '')} aria-pressed={v === gap} onClick={() => setGap(v)}>{v} %</button>
            ))}
          </div>
          {pro !== null && pro !== undefined && half !== null && half !== undefined ? (
            <span className="hint">Repères avec vos chiffres : 0 % = même reste · {signed(pro)} = prorata · {signed(half)} = {evenText(peopleOf(state).length)}.{gap > half ? ' Au-delà, celui qui gagne le moins paierait plus que la moitié.' : ''}</span>
          ) : null}
        </div>
      ) : null}
      {real && !share.missing.length && share.total > 0 ? (
        <span className="sub" role="status">
          Sur la période, {name(real.high)} garde {signed(real.pct)} par rapport à {name(real.low)}
          {hide(real.high) || hide(real.low) ? '' : ` (${formatMoney(share.keeps[real.high], home)} contre ${formatMoney(share.keeps[real.low], home)})`}.
          {goal === 'ecart' && Math.round(real.pct) > gap ? ' L’écart visé n’est pas atteint : les dépenses communes sont trop petites pour le combler, même si un seul paie tout.' : ''}
        </span>
      ) : null}
      {cmp ? (
        <>
          <button type="button" className="btn small" aria-expanded={compare} onClick={() => setCompare(!compare)}>{compare ? 'Masquer la comparaison' : 'Comparer les options'}</button>
          {compare ? (
            <div className="col tight cmplist">
              <span className="sub">
                {cmp.reference === 'foyer' ? `Sur les ${formatMoney(cmp.amount, home)} de dépenses « Foyer » de la période` : cmp.reference === 'toutes' ? `Sur les ${formatMoney(cmp.amount, home)} de dépenses de la période` : `Exemple sur ${formatMoney(cmp.amount, home)} de dépenses`} :
              </span>
              {cmp.options.map((o) => {
                const label = o.id === 'egal' ? evenLabel(peopleOf(state).length) : o.id === 'prorata' ? 'Prorata' : o.id === 'reste' ? 'Même reste' : `Écart choisi (${o.gap} %)`;
                const body = (
                  <>
                    <span className="spread">
                      <b>{label}</b>
                      <span className="sub">{o.current ? 'réglage actuel' : o.id === 'egal' ? 'pour comparer' : 'choisir'}</span>
                    </span>
                    <span className="sub">Paient : {peopleOf(state).map((p) => `${p.name} ${formatMoney(o.pays[p.id] ?? 0, home)} (${pct(o.weights[p.id] ?? 0)})`).join(' · ')}</span>
                    <span className="sub">
                      Il reste : {peopleOf(state).map((p) => `${p.name} ${hide(p.id) ? '•••' : formatMoney(o.keeps[p.id] ?? 0, home)}`).join(' · ')}
                      {o.result !== null ? ` (${signed(o.result)})` : ''}
                    </span>
                  </>
                );
                return o.id === 'egal' ? (
                  <div key={o.id} className="cmprow">{body}</div>
                ) : (
                  <button key={o.id} type="button" className={'cmprow' + (o.current ? ' on' : '')} aria-pressed={o.current} onClick={() => update((s) => setRule(s, { goal: o.id as ShareGoal, ...(o.id === 'ecart' ? { gap: o.gap } : {}) }))}>{body}</button>
                );
              })}
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/* ---------- Selon les revenus : le rappel de mise à jour ---------- */

const EVERY: { value: IncomeReminder['every']; label: string }[] = [
  { value: 1, label: 'Chaque mois' },
  { value: 2, label: 'Tous les 2 mois' },
  { value: 3, label: 'Tous les 3 mois' },
  { value: 6, label: 'Tous les 6 mois' },
  { value: 12, label: 'Chaque année' },
];
const NTH: { value: IncomeReminder['nth']; label: string }[] = [
  { value: 1, label: 'Premier' }, { value: 2, label: 'Deuxième' }, { value: 3, label: 'Troisième' }, { value: 4, label: 'Quatrième' }, { value: -1, label: 'Dernier' },
];

function ReminderPanel({ state }: { state: AppState }) {
  const r = ruleOf(state).reminder ?? null;
  const today = todayISO();
  const month = monthOf(today);
  const set = (patch: Partial<IncomeReminder>) => update((s) => setRule(s, { reminder: { ...(ruleOf(s).reminder ?? DEFAULT_REMINDER(month)), ...patch } }));
  // Le mois de départ, parmi les prochains : il donne le rythme (janvier, avril, juillet… ou février, mai, août…)
  const starts = r ? Array.from({ length: r.every }, (_, k) => shiftMonth(month, k)) : [];
  const start = r ? starts.find((m) => reminderMonth(r, m)) ?? month : month;
  return (
    <div className="col tight reminderpanel">
      <Field label="Rappel pour mettre à jour les revenus">
        <select
          className="input"
          aria-label="Fréquence du rappel"
          value={r ? String(r.every) : ''}
          onChange={(e) => (e.target.value ? set({ every: Number(e.target.value) as IncomeReminder['every'], start: month }) : update((s) => setRule(s, { reminder: null })))}
        >
          <option value="">Pas de rappel</option>
          {EVERY.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
        </select>
      </Field>
      {r ? (
        <>
          <Choice<IncomeReminder['kind']> label="Quand" value={r.kind} onChange={(kind) => set({ kind })} options={[{ value: 'date', label: 'Une date' }, { value: 'jour', label: 'Un jour de la semaine' }]} />
          {r.kind === 'date' ? (
            <label className="splitrow">
              <span className="grow">Le</span>
              <select className="input small daysel" aria-label="Jour du mois" value={r.day >= 29 ? 31 : r.day} onChange={(e) => set({ day: Number(e.target.value) })}>
                {Array.from({ length: 28 }, (_, k) => k + 1).map((d) => <option key={d} value={d}>{d === 1 ? '1er' : d} du mois</option>)}
                <option value={31}>dernier jour du mois</option>
              </select>
            </label>
          ) : (
            <div className="grid2">
              <select className="input small" aria-label="Rang dans le mois" value={r.nth} onChange={(e) => set({ nth: Number(e.target.value) as IncomeReminder['nth'] })}>
                {NTH.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
              </select>
              <select className="input small" aria-label="Jour de la semaine" value={r.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
                {DAY_NAMES.map((d, k) => <option key={d} value={k}>{d.toLowerCase()} du mois</option>)}
              </select>
            </div>
          )}
          {r.every > 1 ? (
            <label className="splitrow">
              <span className="grow">À partir de</span>
              <select className="input small daysel" aria-label="Premier mois du rappel" value={start} onChange={(e) => set({ start: e.target.value })}>
                {starts.map((m) => <option key={m} value={m}>{monthTitle(m).toLowerCase()}</option>)}
              </select>
            </label>
          ) : null}
          <span className="sub with-icon" role="status">
            <Icon name="week" size={14} /> {cap(reminderLabel(r))}. Prochain : {formatLong(nextReminder(r, today)).toLowerCase()}.
          </span>
          <span className="hint">Ce jour-là, l’app propose à chacun de mettre à jour ses revenus (ou de dire que rien n’a changé). Entre deux mises à jour, les derniers revenus saisis restent valables.</span>
        </>
      ) : (
        <span className="hint">Sans rappel, les derniers revenus saisis restent valables jusqu’à ce que vous les changiez.</span>
      )}
    </div>
  );
}

/** « C'est le moment de mettre à jour les revenus » : sur la page Finances, et sur Aujourd'hui pour la personne concernée. */
export function IncomeReminderCard({ state, today, open, mine = false }: { state: AppState; today: ISODate; open: (m: Modal) => void; mine?: boolean }) {
  const me = useMe();
  const due = incomesDue(state, today, startOfDay);
  if (!due) return null;
  const forMe = !me || due.people.includes(me);
  // Sur Aujourd'hui : seulement si c'est à la personne de cet appareil de le faire
  if (mine && !forMe) return null;
  const names = due.people.map((p) => (p === me ? 'vous' : personOf(state, p).name));
  const same = me && forMe && incomeAt(state, me, monthOf(today)) !== null;
  return (
    <section className="card col incomedue" aria-label="Revenus à mettre à jour">
      <span className="with-icon"><Icon name="week" size={18} /> <b>Revenus à mettre à jour</b></span>
      <span className="sub">
        {forMe ? 'C’est le moment de mettre à jour vos revenus : la répartition des dépenses suivra.' : 'Vos revenus sont à jour.'}{' '}
        {names.length > 1 || !forMe ? `Reste à faire : ${names.join(', ')}.` : ''}
      </span>
      {forMe ? (
        <div className={same ? 'grid2' : 'col'}>
          <button type="button" className="btn small primary" onClick={() => open({ kind: 'incomes' })}>Mettre à jour</button>
          {same ? <button type="button" className="btn small" onClick={() => update((s) => confirmIncome(s, me, monthOf(today), Date.now()))}>Rien n’a changé</button> : null}
        </div>
      ) : null}
    </section>
  );
}

/* ---------- Page Finances : la part de chacun ce mois-ci ---------- */

export function ShareCard({ state, today, open }: { state: AppState; today: ISODate; open: (m: Modal) => void }) {
  const rule = ruleOf(state);
  const me = useMe();
  const [details, setDetails] = useState(false);
  const people = peopleOf(state);
  if (rule.mode === 'egal' || people.length < 2) return null;
  const home = state.finance.currency;
  const m = monthOf(today);
  const share = periodShare(state, m);
  const hide = (p: PersonId) => !!rule.hidden && p !== me;
  const period = rule.mode === 'fixe' ? 'pourcentage fixe' : periodOf(rule.period).short;
  const goal = goalOf(rule);
  const real = rule.mode === 'revenus' && !share.missing.length && share.total > 0 ? gapOf(share) : null;
  const goalText = goal === 'prorata' ? 'au prorata des revenus' : goal === 'reste' ? 'le même reste pour chacun' : goal === 'ecart' ? `${personOf(state, real?.high ?? people[0].id).name} garde ${rule.gap ?? DEFAULT_GAP} % de plus` : 'entre prorata et même reste';
  return (
    <section className="card col sharecard">
      <div className="spread">
        <h2 className="light">Répartition</h2>
        <span className="sub">{period}</span>
      </div>
      {share.missing.length ? (
        <span className="note warn">Revenus de {namesOf(state, share.missing)} à saisir : {evenText(people.length)} en attendant.</span>
      ) : (
        <div className="sharebar" aria-label={people.map((p) => `${p.name} ${pct(share.weights[p.id] ?? 0)}`).join(', ')}>
          {people.map((p) => (
            <span key={p.id} className="sharebar-part" style={{ flexGrow: Math.max(0.001, share.weights[p.id] ?? 0) }}>
              <Avatar person={p} size={18} /> {p.name} {pct(share.weights[p.id] ?? 0)}
            </span>
          ))}
        </div>
      )}
      {rule.mode === 'revenus' && !share.missing.length ? (
        <span className="sub">
          Objectif : {goal === 'ecart' && !real ? `un écart de ${rule.gap ?? DEFAULT_GAP} %` : goalText}.
          {real && goal === 'ecart' && Math.round(real.pct) !== (rule.gap ?? DEFAULT_GAP) ? ` Pour l’instant : ${signed(real.pct)}.` : ''}
        </span>
      ) : null}
      <div className="grid2">
        {rule.mode === 'revenus' ? <button type="button" className="btn small" onClick={() => open({ kind: 'incomes' })}>Revenus</button> : <span />}
        <button type="button" className="btn small" aria-expanded={details} onClick={() => setDetails(!details)}>{details ? 'Masquer le détail' : 'Détail'}</button>
      </div>
      {details ? (
        <div className="col tight balmath">
          <span className="sub">
            {share.months.length > 1 ? `De ${monthTitle(share.months[0]).toLowerCase()} à ${monthTitle(share.months[share.months.length - 1]).toLowerCase()}` : monthTitle(share.months[0])} :{' '}
            {formatMoney(share.total, home)} de dépenses suivent la règle.
          </span>
          {people.map((p) => (
            <span key={p.id} className="sub">
              <b>{p.name}</b>
              {rule.mode === 'revenus' && p.id in share.incomes && !hide(p.id) ? ` · revenus ${formatMoney(share.incomes[p.id], home)}` : ''}
              {` · paie ${formatMoney(share.pays[p.id] ?? 0, home)}`}
              {p.id in share.keeps && !hide(p.id) ? ` · il lui reste ${formatMoney(share.keeps[p.id], home)}` : ''}
            </span>
          ))}
          <span className="hint">Chaque dépense de la période marquée « Foyer » est partagée avec ces parts ; les soldes en tiennent compte.</span>
        </div>
      ) : null}
    </section>
  );
}

/* ---------- Saisie des revenus ---------- */

export function IncomeSheet({ state, today, close }: { state: AppState; today: ISODate; close: () => void }) {
  const me = useMe();
  const rule = ruleOf(state);
  const home = state.finance.currency;
  const [month, setMonth] = useState(monthOf(today));
  const year = month.slice(0, 4);
  const people = peopleOf(state);
  const editable = (p: PersonId) => !rule.hidden || p === me || !me;
  return (
    <Sheet title="Revenus" onClose={close}>
      <span className="hint">Revenus nets du mois (après impôt prélevé à la source), dans la devise du foyer. Un mois non saisi reprend les derniers revenus saisis.</span>
      <div className="monthnav">
        <button type="button" className="sq" aria-label="Mois précédent" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <span className="px grow center">{monthTitle(month)}</span>
        <button type="button" className="sq" aria-label="Mois suivant" onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>
      {people.map((p) =>
        editable(p.id) ? (
          <MoneyField
            key={p.id + month}
            label={`${p.name} : revenus de ${monthTitle(month).toLowerCase()}`}
            aria={`Revenus de ${p.name}`}
            value={incomeOf(state, p.id, month)?.amount ?? null}
            currency={home}
            onSave={(v) => update((s) => setIncome(s, p.id, month, v, Date.now()))}
            avatar={<Avatar person={p} size={22} />}
          />
        ) : (
          <div key={p.id} className="splitrow"><span className="checkline grow"><Avatar person={p} size={22} /><span>{p.name}</span></span><span className="sub">{incomeOf(state, p.id, month) ? 'saisi' : 'pas encore saisi'} · masqué</span></div>
        ),
      )}
      <h3>Impôt sur le revenu {year}</h3>
      <span className="hint">Si l’impôt n’est pas prélevé chaque mois : son montant pour l’année, retiré d’un douzième par mois.</span>
      {people.filter((p) => editable(p.id)).map((p) => (
        <MoneyField
          key={p.id + year}
          label={`${p.name} : impôt ${year}`}
          aria={`Impôt de ${p.name}`}
          value={taxOf(state, p.id, year)?.amount ?? null}
          currency={home}
          onSave={(v) => update((s) => setTax(s, p.id, year, v, Date.now()))}
          avatar={<Avatar person={p} size={22} />}
        />
      ))}
    </Sheet>
  );
}

function MoneyField({ label, aria, value, currency, onSave, avatar }: { label: string; aria: string; value: number | null; currency: string; onSave: (v: number | null) => void; avatar: React.ReactNode }) {
  const [text, setText] = useState(value === null ? '' : moneyInput(value, currency));
  const commit = () => {
    const t = text.trim();
    if (!t) return value === null ? undefined : onSave(null);
    const v = parseMoney(t, currency);
    if (v !== null && !Number.isNaN(v)) onSave(v);
  };
  return (
    <label className="splitrow">
      <span className="checkline grow">{avatar}<span>{label}</span></span>
      <span className="splitval">
        <input className="input small" inputMode="decimal" aria-label={aria} value={text} placeholder="0" onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </span>
    </label>
  );
}

/* ---------- Dépenses récurrentes ---------- */

export function RecurringPanel({ state, open }: { state: AppState; open: (m: Modal) => void }) {
  const home = state.finance.currency;
  const list = state.recurring ?? [];
  const monthly = list.filter((r) => !r.paused).reduce((a, r) => a + monthlyAmount(r), 0);
  return (
    <div className="card col">
      {list.length ? (
        <>
          {list.map((r) => {
            const tag = ensureTags(state).tags.find((t) => t.id === r.tag);
            const next = nextOccurrence(r);
            return (
              <button key={r.id} type="button" className="recrow" onClick={() => open({ kind: 'recurring', id: r.id, fromSettings: true })}>
                {tag ? <TagIcon icon={tag.icon} color={tag.color} size={20} /> : <span className="px">↻</span>}
                <span className="col tight grow">
                  <span>{r.name}</span>
                  <span className="sub">{everyLabel(r.every)} · {r.paused ? 'en pause' : next ? `prochaine le ${formatShort(next)}` : 'terminée'} · payé par {personOf(state, r.paidBy).name}</span>
                </span>
                <span className="px">{formatMoney(r.amount, home)}</span>
              </button>
            );
          })}
          <span className="sub">Charges fixes : environ {formatMoney(monthly, home)} par mois.</span>
        </>
      ) : (
        <span className="hint">Loyer, abonnements, assurances… Créez-les une fois : elles s’ajoutent toutes seules aux dépenses à chaque échéance.</span>
      )}
      <button type="button" className="btn small" onClick={() => open({ kind: 'recurring', id: null, fromSettings: true })}>+ Dépense récurrente</button>
    </div>
  );
}

export function RecurringSheet({ state, today, id, close }: { state: AppState; today: ISODate; id: string | null; close: () => void }) {
  const me = useMe();
  const home = state.finance.currency;
  const people = peopleOf(state);
  const existing: RecurringExpense | undefined = id ? (state.recurring ?? []).find((r) => r.id === id) : undefined;
  const ruleOn = ruleOf(state).mode !== 'egal';
  const [name, setName] = useState(existing?.name ?? '');
  const [amountText, setAmountText] = useState(existing ? moneyInput(existing.amount, home) : '');
  const [tag, setTag] = useState<string | null>(existing?.tag ?? 'tag-logement');
  const [paidBy, setPaidBy] = useState<PersonId>(existing?.paidBy ?? me ?? people[0].id);
  const [foyer, setFoyer] = useState(existing ? existing.split.mode === 'foyer' : ruleApplies(state, 'tag-logement'));
  const [who, setWho] = useState<PersonId[]>(existing?.split.people ?? people.map((p) => p.id));
  const [every, setEvery] = useState<RecurringExpense['every']>(existing?.every ?? 'mois');
  const [start, setStart] = useState<ISODate>(existing?.start ?? today);
  const [end, setEnd] = useState<string>(existing?.end ?? '');
  const [paused, setPaused] = useState(!!existing?.paused);
  const [confirm, setConfirm] = useState(false);
  const amount = parseMoney(amountText, home);
  const valid = amount !== null && !Number.isNaN(amount) && amount > 0 && who.length > 0;
  const tags = ensureTags(state).tags;

  const persist = () => {
    const split: Split = { mode: foyer ? 'foyer' : 'egal', people: who };
    const input: RecurringInput = { name, amount: amount ?? 0, tag, paidBy, split, every, start, end: end || null, paused };
    update((s) => saveRecurring(s, input, Date.now(), existing?.id));
  };
  const snap = JSON.stringify({ name, amountText, tag, paidBy, foyer, who, every, start, end, paused });
  const first = useRef(snap);
  const leave = useLeave(snap !== first.current, persist, { what: existing ? 'La dépense récurrente a été modifiée sans être enregistrée.' : 'La dépense récurrente n’est pas encore créée.', canSave: valid });

  return (
    <Sheet title={existing ? 'Dépense récurrente' : 'Nouvelle dépense récurrente'} onClose={close}>
      {leave.prompt}
      <Field label="Nom"><input className="input" aria-label="Nom de la dépense récurrente" placeholder="Loyer, Netflix, assurance…" value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={`Montant (${home})`}><input className="input" inputMode="decimal" aria-label="Montant" placeholder="0,00" value={amountText} onChange={(e) => setAmountText(e.target.value)} /></Field>
      <Choice<RecurringExpense['every']> label="Revient" value={every} onChange={setEvery} options={[{ value: 'mois', label: 'Chaque mois' }, { value: 'trimestre', label: 'Trimestre' }, { value: 'annee', label: 'Chaque année' }]} />
      <div className="grid2">
        <Field label="Première échéance"><input className="input" type="date" aria-label="Première échéance" value={start} onChange={(e) => setStart(e.target.value || today)} /></Field>
        <Field label="Jusqu’au (facultatif)"><input className="input" type="date" aria-label="Fin" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <Field label="Étiquette">
        <select className="input" aria-label="Étiquette" value={tag ?? ''} onChange={(e) => { const t = e.target.value || null; setTag(t); if (!existing) setFoyer(ruleApplies(state, t)); }}>
          <option value="">Sans étiquette</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </Field>
      {people.length > 1 ? (
        <>
          <Choice<PersonId> label="Payé par" value={paidBy} onChange={setPaidBy} options={people.map((p) => ({ value: p.id, label: p.name }))} />
          <Choice<'foyer' | 'egal'> label="Division" value={foyer ? 'foyer' : 'egal'} onChange={(v) => setFoyer(v === 'foyer')} options={[{ value: 'egal', label: 'Égal' }, { value: 'foyer', label: ruleOn ? 'Règle du foyer' : 'Règle du foyer (50/50 pour l’instant)' }]} />
          <div className="col tight">
            {people.map((p) => (
              <label key={p.id} className="checkline">
                <input type="checkbox" checked={who.includes(p.id)} onChange={() => setWho(who.includes(p.id) ? who.filter((x) => x !== p.id) : [...who, p.id])} aria-label={'Pour ' + p.name} />
                <Avatar person={p} size={20} /><span>{p.name}</span>
              </label>
            ))}
          </div>
        </>
      ) : null}
      {existing ? (
        <label className="checkline"><input type="checkbox" checked={paused} onChange={(e) => setPaused(e.target.checked)} /><span>En pause (plus rien ne s’ajoute)</span></label>
      ) : null}
      <span className="hint">Chaque échéance s’ajoute aux dépenses le jour venu, une seule fois. On peut ensuite la modifier ou la supprimer comme une autre dépense.{start < today && !existing ? ' Les échéances déjà passées depuis la première seront ajoutées.' : ''}</span>
      <button type="button" className="btn primary" disabled={!valid} onClick={() => { leave.release(); persist(); close(); }}>Enregistrer</button>
      {existing ? (
        confirm ? (
          <div className="confirm-row">
            <span className="sub grow">Supprimer ? Les dépenses déjà ajoutées restent.</span>
            <button type="button" className="btn small danger" onClick={() => { leave.release(); update((s) => deleteRecurring(s, existing.id)); close(); }}>Supprimer</button>
            <button type="button" className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
          </div>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setConfirm(true)}>Supprimer cette dépense récurrente</button>
        )
      ) : null}
    </Sheet>
  );
}

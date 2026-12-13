import { useRef, useState } from 'react';
import type { AppState, ISODate, PersonId, RecurringExpense, ShareMode, SharePeriod, Split } from '../engine/types';
import { ensureTags, formatMoney, moneyInput, parseMoney, redistribute } from '../engine/finance';
import {
  type RecurringInput, deleteRecurring, everyLabel, incomeOf, monthOf, monthlyAmount, nextOccurrence, periodShare, ruleApplies,
  ruleOf, saveRecurring, setIncome, setRule, setTax, shiftMonth, taxOf,
} from '../engine/share';
import { formatShort } from '../engine/dates';
import { update } from '../store';
import { useMe } from '../sync/manager';
import { Avatar, Choice, Field, type Modal, Sheet, peopleOf, personOf, useLeave } from './common';
import { TagIcon } from './sprites';

const monthTitle = (m: string) => {
  const t = new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const pct = (w: number) => `${Math.round(w * 100)} %`;
const PERIODS: { value: SharePeriod; label: string }[] = [
  { value: 'glissant', label: '3 derniers mois' },
  { value: 'trimestre', label: 'Trimestre' },
  { value: 'mois', label: 'Mois' },
];
const BLEND_LABEL = (b: number) =>
  b <= 0 ? 'Au prorata des revenus : chacun paie la même part de ce qu’il gagne.'
    : b >= 100 ? 'Même reste : après les dépenses communes, il reste la même somme à chacun.'
      : `Entre les deux (${b} %) : celui qui gagne plus paie davantage, et garde un peu plus.`;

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
  const share = periodShare(state, monthOf(new Date().toISOString().slice(0, 10)));
  return (
    <div className="card col">
      <Choice<ShareMode>
        label="Répartition des dépenses communes"
        value={rule.mode}
        onChange={setMode}
        options={[{ value: 'egal', label: '50/50' }, { value: 'fixe', label: 'Pourcentage' }, { value: 'revenus', label: 'Selon les revenus' }]}
      />
      {rule.mode === 'egal' ? <span className="hint">Chaque dépense est partagée à parts égales (on peut toujours changer une dépense à part).</span> : null}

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
        </div>
      ) : null}

      {rule.mode === 'revenus' ? (
        <>
          <Field label="Équilibre" hint={BLEND_LABEL(rule.blend)}>
            <div className="blendrow">
              <span className="sub">Prorata</span>
              <input type="range" min={0} max={100} step={10} aria-label="Équilibre entre prorata et même reste" value={rule.blend} onChange={(e) => update((s) => setRule(s, { blend: Number(e.target.value) }))} />
              <span className="sub">Même reste</span>
            </div>
          </Field>
          <Choice<SharePeriod> label="Calculé sur" value={rule.period} onChange={(period) => update((s) => setRule(s, { period }))} options={PERIODS} />
          <span className="hint">
            {rule.period === 'glissant' ? 'Les revenus des 3 derniers mois : lisse les gros et les petits mois.' : rule.period === 'trimestre' ? 'Une part par trimestre, sur les revenus du trimestre.' : 'La part suit les revenus de chaque mois.'}
          </span>
          <label className="checkline">
            <input type="checkbox" checked={!!rule.hidden} onChange={(e) => update((s) => setRule(s, { hidden: e.target.checked }))} />
            <span className="grow">Masquer les revenus des autres (seule la part qui en sort est affichée)</span>
          </label>
          <button type="button" className="btn small" onClick={() => open({ kind: 'incomes', fromSettings: true })}>Saisir les revenus</button>
          {share.missing.length ? (
            <span className="note warn">Revenus à saisir : {share.missing.map((p) => personOf(state, p).name).join(', ')}. En attendant, c’est 50/50.</span>
          ) : null}
        </>
      ) : null}

      {rule.mode !== 'egal' ? (
        <Field label="Étiquettes concernées" hint="Les nouvelles dépenses de ces étiquettes suivent la règle ; les autres restent à 50/50. Les dépenses déjà enregistrées ne changent pas.">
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
  const period = rule.mode === 'fixe' ? 'pourcentage fixe' : rule.period === 'glissant' ? 'revenus des 3 derniers mois' : rule.period === 'trimestre' ? 'revenus du trimestre' : 'revenus du mois';
  return (
    <section className="card col sharecard">
      <div className="spread">
        <h2 className="light">Répartition</h2>
        <span className="sub">{period}</span>
      </div>
      {share.missing.length ? (
        <span className="note warn">Revenus de {share.missing.map((p) => personOf(state, p).name).join(' et ')} à saisir : 50/50 en attendant.</span>
      ) : (
        <div className="sharebar" aria-label={people.map((p) => `${p.name} ${pct(share.weights[p.id] ?? 0)}`).join(', ')}>
          {people.map((p) => (
            <span key={p.id} className="sharebar-part" style={{ flexGrow: Math.max(0.001, share.weights[p.id] ?? 0) }}>
              <Avatar person={p} size={18} /> {p.name} {pct(share.weights[p.id] ?? 0)}
            </span>
          ))}
        </div>
      )}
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
      <span className="hint">Revenus nets du mois (après impôt prélevé à la source), dans la devise du foyer. Un mois oublié est remplacé par la moyenne des autres.</span>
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

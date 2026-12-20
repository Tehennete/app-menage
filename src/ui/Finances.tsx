import { useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, Expense, ISODate, PersonId, ShopItem, SplitMode, Tag } from '../engine/types';
import {
  CURRENCIES, TAGS_VERSION, fastFoodCandidates, moveToFastFood, upgradeTags, balances, pairDebts, personTotals, decimalsOf, deleteExpense, deleteTag, ensureTags, evenValues, formatMoney, homeAmount, moneyInput, monthByTag,
  myShare, parseMoney, recordTransfer, redistribute, saveExpense, saveTag, settle, splitGap,
} from '../engine/finance';
import { formatShort } from '../engine/dates';
import { cartSummary, clearBought, inCart } from '../engine/together';
import { estimate, pricesOn, setPricesOn } from '../engine/prices';
import { lineLabel } from '../engine/together';
import { addTicketLine, editTicketLine, removeTicketLine } from '../engine/ticket';
import { AmountInput, PriceInput, UnitHint } from './linePrice';
import { type ImportFile, applyImport, guessPeople, planImport, readSharedCsv, removeImported } from '../engine/tricount';
import { uid } from '../engine/actions';
import { fetchRate } from '../notify/rates';
import { update } from '../store';
import { useMe } from '../sync/manager';
import { IncomeReminderCard, ShareCard } from './Share';
import { ruleApplies, ruleOf, sharesIn } from '../engine/share';
import { Avatar, Field, type Modal, Sheet, evenText, peopleOf, personOf, HeadCat, useLeave, useWide } from './common';
import { BlinkCat, Icon, TagIcon } from './sprites';
import { TAG_COLORS, TAG_ICON_IDS } from './tagIcons';
import { PhotoPicker } from './Sheets';

const monthLabel = (m: string) => new Date(m + '-15T12:00:00').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const shiftMonth = (m: string, by: number) => {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

const tagOf = (state: AppState, id: string | null): Tag | undefined => (id ? state.tags.find((t) => t.id === id) : undefined);

/* ---------- L'écran Finances ---------- */

export function Finances({ state, today, open }: { state: AppState; today: ISODate; open: (m: Modal) => void }) {
  const me = useMe();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [part, setPart] = useState<'depenses' | 'soldes'>('depenses');
  useEffect(() => {
    if (!state.tags.length) update(ensureTags);
    else if ((state.finance.tagsVersion ?? 1) < TAGS_VERSION) update(upgradeTags);
  }, [state.tags.length, state.finance.tagsVersion]);
  const home = state.finance.currency;
  const people = peopleOf(state);
  const bal = useMemo(() => balances(state), [state]);
  const plan = useMemo(() => settle(bal), [bal]);
  // Le bandeau : d'abord les remboursements qui me concernent
  const owePreview = [...plan].sort((a, b) => Number(b.from === me || b.to === me) - Number(a.from === me || a.to === me)).slice(0, 2);
  const list = state.expenses.filter((e) => e.date.startsWith(month)).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at));
  const byTag = monthByTag(state, month);
  const monthTotal = byTag.reduce((a, t) => a + t.total, 0);
  const tagMax = Math.max(1, ...byTag.map((t) => t.total));
  const solo = people.length === 1;
  const ruleMode = ruleOf(state).mode;

  const wide = useWide();
  const expensesView = (
    <>
      {!solo && !wide && plan.length ? (
        <button type="button" className="card owe-banner" onClick={() => setPart('soldes')}>
          {owePreview.map((t) => (
            <span key={t.from + t.to}>{personOf(state, t.from).name} doit <b>{formatMoney(t.amount, home)}</b> à {personOf(state, t.to).name}</span>
          ))}
          {plan.length > owePreview.length ? <span className="sub">et {plan.length - owePreview.length} autre{plan.length - owePreview.length > 1 ? 's' : ''} remboursement{plan.length - owePreview.length > 1 ? 's' : ''}</span> : null}
          <span className="linkbtn">Voir les soldes ›</span>
        </button>
      ) : null}

      <div className={solo ? 'col' : 'grid2'}>
        <button type="button" className="btn primary" onClick={() => open({ kind: 'expense', id: null, type: 'depense' })}>+ Dépense</button>
        {!solo ? <button type="button" className="btn" onClick={() => open({ kind: 'expense', id: null, type: 'remboursement' })}>+ Remboursement</button> : null}
      </div>

      <div className="monthnav">
        <button type="button" className="iconbtn small" aria-label="Mois précédent" onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <span className="px monthname">{monthLabel(month)}</span>
        <button type="button" className="iconbtn small" aria-label="Mois suivant" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>

      {byTag.length ? (
        <section className="card col">
          <div className="spread">
            <h2 className="light">Dépenses du mois</h2>
            <span className="px money">{formatMoney(monthTotal, home)}</span>
          </div>
          {byTag.map(({ tag, total }) => {
            const t = tagOf(state, tag);
            return (
              <div key={tag ?? 'none'} className="hbar">
                <span className="hbar-name with-icon">{t ? <TagIcon icon={t.icon} color={t.color} size={16} /> : null}{t?.name ?? 'Sans étiquette'}</span>
                <span className="hbar-track"><span className="hbar-fill" style={{ width: `${Math.max(2, (total / tagMax) * 100)}%`, background: t?.color ?? 'var(--muted)' }} /></span>
                <span className="px hbar-val">{formatMoney(total, home)}</span>
              </div>
            );
          })}
        </section>
      ) : null}

      {list.length ? (
        <div className="col tight">
          {list.map((e) => {
            const t = tagOf(state, e.tag);
            const total = homeAmount(e, home);
            const mine = me ? myShare(state, e, me) : 0;
            return (
              <button key={e.id} type="button" className="row exprow" onClick={() => open({ kind: 'expense', id: e.id, type: e.kind })}>
                <span className="exp-icon">{e.kind === 'remboursement' ? <Icon name="loop" size={18} /> : t ? <TagIcon icon={t.icon} color={t.color} size={22} label={t.name} /> : <Icon name="coin" size={18} />}</span>
                <span className="row-main">
                  <span className="px row-name">{e.kind === 'remboursement' ? `${personOf(state, e.paidBy).name} → ${personOf(state, e.split.people[0]).name}` : e.name}</span>
                  <span className="sub">
                    {formatShort(e.date)}
                    {!solo && e.kind === 'depense' ? ` · payé par ${personOf(state, e.paidBy).name}` : ''}
                    {e.kind === 'remboursement' && e.name !== 'Remboursement' ? ` · ${e.name}` : ''}
                    {e.items?.length ? ` · ${e.items.length} article${e.items.length > 1 ? 's' : ''}` : ''}
                    {e.recurring ? ' · ↻ récurrente' : ''}
                    {e.kind === 'depense' && e.split.mode === 'foyer' && ruleMode !== 'egal' ? ' · règle du foyer' : ''}
                  </span>
                </span>
                <span className="col tight right">
                  <span className="px money">{formatMoney(e.currency === home ? e.amount : total, home)}</span>
                  {e.currency !== home ? <span className="sub">{formatMoney(e.amount, e.currency)}</span> : null}
                  {!solo && me && e.kind === 'depense' && mine !== total ? <span className="sub">{mine ? `ta part ${formatMoney(mine, home)}` : 'pas pour toi'}</span> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="empty">
          <BlinkCat fur="gris" mood="sleep" size={56} />
          <span className="sub">Aucune dépense en {monthLabel(month)}.</span>
        </div>
      )}

    </>
  );

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">{state.home.name}</span>
          <h1>Finances</h1>
        </div>
        <HeadCat state={state} fur="noir" open={open} index={4} tab="finances" />
      </header>

      <IncomeReminderCard state={state} today={today} open={open} />

      {!solo && !wide ? (
        <div className="grid2" role="tablist" aria-label="Finances">
          <button type="button" role="tab" className={'pill tab' + (part === 'depenses' ? ' on' : '')} aria-selected={part === 'depenses'} onClick={() => setPart('depenses')}>Dépenses</button>
          <button type="button" role="tab" className={'pill tab' + (part === 'soldes' ? ' on' : '')} aria-selected={part === 'soldes'} onClick={() => setPart('soldes')}>
            Soldes{plan.length ? ` (${plan.length})` : ''}
          </button>
        </div>
      ) : null}

      {wide && !solo ? (
        // Grand écran : les dépenses et les soldes côte à côte
        <div className="wide2">
          <section className="col">{expensesView}</section>
          <section className="col"><Balances state={state} today={today} me={me} open={open} /></section>
        </div>
      ) : part === 'soldes' && !solo ? (
        <Balances state={state} today={today} me={me} open={open} />
      ) : (
        expensesView
      )}
    </div>
  );
}

/* ---------- Soldes : qui doit de l'argent à qui ---------- */

/**
 * Le calcul du solde, ligne par ligne, pour qu'il tombe juste à la main :
 * dépenses payées − sa part des dépenses + remboursements versés − remboursements reçus.
 */
function BalanceMath({ t, total, home }: { t: { paid: number; share: number; sent: number; received: number } | undefined; total: number; home: string }) {
  const [open, setOpen] = useState(false);
  if (!t) return null;
  const rows: [string, number][] = [
    ['Dépenses payées', t.paid],
    ['Sa part des dépenses', -t.share],
    ...(t.sent || t.received ? ([['Remboursements versés', t.sent], ['Remboursements reçus', -t.received]] as [string, number][]) : []),
  ];
  const sign = (v: number) => (v > 0 ? '+ ' : v < 0 ? '− ' : '');
  return (
    <>
      <button type="button" className="linkbtn small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Masquer le calcul' : 'Voir le calcul'}</button>
      {open ? (
        <div className="balmath">
          {rows.map(([label, v]) => (
            <div key={label} className="spread"><span className="sub">{label}</span><span className="px">{sign(v)}{formatMoney(Math.abs(v), home)}</span></div>
          ))}
          <div className="spread balmath-total"><span>Solde</span><span className="px">{sign(total)}{formatMoney(Math.abs(total), home)}</span></div>
        </div>
      ) : null}
    </>
  );
}

function Balances({ state, today, me, open }: { state: AppState; today: ISODate; me: PersonId | null; open: (m: Modal) => void }) {
  const home = state.finance.currency;
  const people = peopleOf(state);
  const bal = balances(state);
  const plan = settle(bal);
  const pairs = pairDebts(state);
  const totals = personTotals(state);
  const transfers = state.expenses.filter((e) => e.kind === 'remboursement').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at)).slice(0, 12);
  const max = Math.max(1, ...people.map((p) => Math.abs(bal[p.id] ?? 0)));
  // Un virement n'a de sens à trois ou plus que s'il diffère des dettes directes
  const samePlan = plan.length === pairs.length && plan.every((t) => pairs.some((p) => p.from === t.from && p.to === t.to && p.amount === t.amount));

  return (
    <>
      <ShareCard state={state} today={today} open={open} />
      <section className="card col">
        <h2 className="light">Le solde de chacun</h2>
        {people.map((p) => {
          const v = bal[p.id] ?? 0;
          return (
            <div key={p.id} className="col tight balancerow">
              <div className="spread">
                <span className="with-icon"><Avatar person={p} size={26} /> <span className="px">{p.name}</span></span>
                <span className={'px money ' + (v > 0 ? 'plus' : v < 0 ? 'minus' : '')}>{v > 0 ? '+' : v < 0 ? '−' : ''}{formatMoney(Math.abs(v), home)}</span>
              </div>
              <div className="duobar" aria-hidden="true">
                <span className="duo-neg">{v < 0 ? <span style={{ width: `${(-v / max) * 100}%` }} /> : null}</span>
                <span className="duo-pos">{v > 0 ? <span style={{ width: `${(v / max) * 100}%` }} /> : null}</span>
              </div>
              <span className="sub">{v > 0 ? 'On lui doit de l’argent' : v < 0 ? 'Doit de l’argent' : 'À jour'}</span>
              <BalanceMath t={totals[p.id]} total={v} home={home} />
            </div>
          );
        })}
      </section>

      <section className="card col">
        <h2 className="light">Pour tout remettre à zéro</h2>
        {plan.length ? (
          plan.map((t) => (
            <div key={t.from + t.to} className="transfer">
              <span className="with-icon"><Avatar person={personOf(state, t.from)} size={24} /></span>
              <span className="grow">
                <b>{personOf(state, t.from).name}</b> rembourse <b className="px">{formatMoney(t.amount, home)}</b> à <b>{personOf(state, t.to).name}</b>
              </span>
              <button type="button" className="btn small" onClick={() => update((s) => recordTransfer(s, t, today, me, Date.now()))}>C'est fait</button>
            </div>
          ))
        ) : (
          <span className="sub">Les comptes sont à zéro. Personne ne doit rien à personne.</span>
        )}
        {plan.length ? <span className="hint">Le moins de virements possible. « C'est fait » enregistre le remboursement.</span> : null}
      </section>

      {pairs.length && !samePlan ? (
        <section className="card col">
          <h2 className="light">Le détail entre chaque personne</h2>
          {pairs.map((t) => (
            <div key={t.from + t.to} className="spread statline">
              <span>{personOf(state, t.from).name} doit à {personOf(state, t.to).name}</span>
              <span className="px money">{formatMoney(t.amount, home)}</span>
            </div>
          ))}
          <span className="hint">Ce que chacun doit directement à chaque autre, d'après les dépenses partagées entre eux.</span>
        </section>
      ) : null}

      <section className="card col">
        <div className="spread">
          <h2 className="light">Derniers remboursements</h2>
          <button type="button" className="btn small" onClick={() => open({ kind: 'expense', id: null, type: 'remboursement' })}>+ Remboursement</button>
        </div>
        {transfers.length ? (
          transfers.map((e) => (
            <button key={e.id} type="button" className="spread statline linkrow" onClick={() => open({ kind: 'expense', id: e.id, type: 'remboursement' })}>
              <span>{personOf(state, e.paidBy).name} → {personOf(state, e.split.people[0]).name} <span className="sub">· {formatShort(e.date)}</span></span>
              <span className="px money">{formatMoney(homeAmount(e, home), home)}</span>
            </button>
          ))
        ) : (
          <span className="sub">Aucun remboursement pour le moment.</span>
        )}
      </section>
    </>
  );
}

/* ---------- Saisie d'une dépense ou d'un remboursement ---------- */

/** Corriger une ligne d'un ancien ticket : l'article, la quantité, la sorte ; ou la retirer. */
function TicketLineEditor({ item, expId, done }: { item: ShopItem; expId: string; done: () => void }) {
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(item.qty ?? '');
  const [type, setType] = useState(item.type ?? '');
  const [brand, setBrand] = useState(item.brand ?? '');
  const save = () => {
    update((s) => editTicketLine(s, expId, item.id, { name, qty, sort: { type, brand } }, Date.now()));
    done();
  };
  return (
    <div className="card col tight lineeditor">
      <input className="input" aria-label="Article" placeholder="Article" value={name} onChange={(e) => setName(e.target.value)} />
      <input className="input" aria-label="Quantité" placeholder="Quantité (2, x3, 500 g…)" value={qty} onChange={(e) => setQty(e.target.value)} />
      <div className="grid2">
        <input className="input" aria-label="Type" placeholder="Type (falafels…)" value={type} onChange={(e) => setType(e.target.value)} />
        <input className="input" aria-label="Marque" placeholder="Marque" value={brand} onChange={(e) => setBrand(e.target.value)} />
      </div>
      <div className="grid3">
        <button type="button" className="btn small primary" disabled={!name.trim()} onClick={save}>OK</button>
        <button type="button" className="btn small" onClick={done}>Annuler</button>
        <button type="button" className="btn small danger" onClick={() => { update((s) => removeTicketLine(s, expId, item.id, Date.now())); done(); }}>Retirer</button>
      </div>
      <span className="hint">Un autre nom d'article : la ligne passe à cet article (créé dans le catalogue s'il n'y est pas), avec son prix.</span>
    </div>
  );
}

/**
 * Dans la dépense d'un passage en caisse : les articles du ticket, ticket en main. Leurs prix rejoignent
 * l'historique des articles, même une fois le panier vidé ; dans un ticket déjà enregistré, on corrige aussi
 * les articles (quantité, sorte, article coché à la place d'un autre), on en retire ou on ajoute un oubli.
 */
function TicketPrices({ state, lines, expId, amount, useTotal }: { state: AppState; lines: string[]; expId?: string; amount: number; useTotal: (v: number) => void }) {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [extra, setExtra] = useState('');
  const home = state.finance.currency;
  const withPrices = pricesOn(state);
  const byId = new Map(state.shop.map((x) => [x.id, x]));
  const list = lines.map((id) => byId.get(id)).filter((x) => !!x);
  if (!list.length) return null;
  if (!withPrices && !expId) {
    return (
      <button type="button" className="btn small" onClick={() => { update((s) => setPricesOn(s, true)); setOpen(true); }}>
        Noter le prix de chaque article
      </button>
    );
  }
  const priced = list.filter((x) => x.price);
  const total = priced.reduce((t, x) => t + (x.price ?? 0), 0);
  const add = () => {
    if (!expId || !extra.trim()) return;
    update((s) => addTicketLine(s, expId, extra, me, Date.now()).state);
    setExtra('');
  };
  const label = expId
    ? withPrices && priced.length ? `Articles et prix (${priced.length} prix sur ${list.length})` : withPrices ? 'Modifier les articles et leurs prix' : 'Modifier les articles'
    : priced.length ? `Prix des articles (${priced.length} sur ${list.length})` : 'Noter le prix des articles';
  return (
    <div className="col tight">
      <button type="button" className="btn small" aria-expanded={open} onClick={() => { setOpen(!open); setEditing(null); }}>
        {open ? (expId ? 'Masquer les articles' : 'Masquer les prix') : label}
      </button>
      {open ? (
        <div className="col tight ticketprices">
          {list.map((x) =>
            expId && editing === x.id ? (
              <TicketLineEditor key={x.id} item={x} expId={expId} done={() => setEditing(null)} />
            ) : (
              <div key={x.id} className="row shoprow bought">
                {expId ? (
                  <button type="button" className="row-main" aria-label={'Modifier : ' + lineLabel(x)} onClick={() => setEditing(x.id)}>
                    <span className="px row-name">{lineLabel(x)}{x.qty ? ` ${x.qty}` : ''}</span>
                    {withPrices ? <UnitHint state={state} item={x} /> : null}
                  </button>
                ) : (
                  <span className="row-main">
                    <span className="px row-name">{lineLabel(x)}{x.qty ? ` ${x.qty}` : ''}</span>
                    <UnitHint state={state} item={x} />
                  </span>
                )}
                {withPrices ? <AmountInput state={state} item={x} /> : null}
                {withPrices ? <PriceInput key={x.id + ':' + (x.cat ?? '') + ':' + (x.qty ?? '')} state={state} item={x} /> : null}
              </div>
            ),
          )}
          {expId ? (
            <div className="addbar">
              <input className="input small grow" aria-label="Article oublié" placeholder="Un oubli (lait x2…)" value={extra} onChange={(e) => setExtra(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
              <button type="button" className="btn small" disabled={!extra.trim()} onClick={add}>Ajouter</button>
            </div>
          ) : null}
          <span className="hint">
            {withPrices && priced.length ? `Prix notés : ${formatMoney(total, home)} pour ${priced.length} article${priced.length > 1 ? 's' : ''} sur ${list.length}. ` : ''}
            {expId ? 'Touchez un article pour le corriger ou le retirer. ' : ''}
            {withPrices ? 'Le dernier prix connu est repris en pâle : touchez-le pour le garder ou le corriger.' : (
              <button type="button" className="linkbtn" onClick={() => update((s) => setPricesOn(s, true))}>Noter aussi les prix</button>
            )}
            {withPrices && priced.length === list.length && total !== amount ? (
              <>{' '}<button type="button" className="linkbtn" onClick={() => useTotal(total)}>Mettre {formatMoney(total, home)} comme montant</button></>
            ) : null}
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function ExpenseSheet({ state, today, id, type, fromCart = false, close }: {
  state: AppState; today: ISODate; id: string | null; type: Expense['kind']; fromCart?: boolean; open?: (m: Modal) => void; close: () => void;
}) {
  const me = useMe();
  const people = peopleOf(state);
  const home = state.finance.currency;
  const existing = id ? state.expenses.find((e) => e.id === id) : undefined;
  // Depuis le panier des courses : nom, étiquette, qui a payé et contenu déjà remplis
  const [cart] = useState(() => (fromCart && !existing ? cartSummary(state, Date.now()) : null));
  const items = existing?.items ?? cart?.items;
  const [emptyCart, setEmptyCart] = useState(true);
  const [showItems, setShowItems] = useState(false);
  // Avec les prix : tous notés, le total est déjà là ; sinon une estimation à reprendre d'un geste
  const [cartEst] = useState(() => (cart && pricesOn(state) ? estimate(state, inCart(state, Date.now())) : null));
  const [kind, setKind] = useState<Expense['kind']>(existing?.kind ?? type);
  const [name, setName] = useState(existing?.name === 'Remboursement' ? '' : existing?.name ?? (cart ? 'Courses' : ''));
  const [currency, setCurrency] = useState(existing?.currency ?? home);
  const [amountText, setAmountText] = useState(existing ? moneyInput(existing.amount, existing.currency) : cartEst && cartEst.paid === cartEst.count && cartEst.paidTotal ? moneyInput(cartEst.paidTotal, state.finance.currency) : '');
  const [rateText, setRateText] = useState(existing && existing.currency !== home ? String(existing.rate).replace('.', ',') : '');
  const [rateState, setRateState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [date, setDate] = useState(existing?.date ?? today);
  const [tag, setTag] = useState<string | null>(existing?.tag ?? (cart ? 'tag-courses' : null));
  const [paidBy, setPaidBy] = useState<PersonId>(existing?.paidBy ?? cart?.buyer ?? me ?? people[0].id);
  const [to, setTo] = useState<PersonId | null>(existing?.kind === 'remboursement' ? existing.split.people[0] : people.find((p) => p.id !== (me ?? people[0].id))?.id ?? null);
  // Nouvelle dépense : la règle du foyer d'office pour les étiquettes concernées
  const [mode, setMode] = useState<SplitMode>(existing?.kind === 'depense' ? existing.split.mode : ruleApplies(state, existing?.tag ?? (cart ? 'tag-courses' : null)) ? 'foyer' : 'egal');
  const [modeTouched, setModeTouched] = useState(!!existing);
  const pickTag = (t: string | null) => {
    setTag(t);
    if (!modeTouched && (mode === 'egal' || mode === 'foyer')) setMode(ruleApplies(state, t) ? 'foyer' : 'egal');
  };
  const [who, setWho] = useState<PersonId[]>(existing?.kind === 'depense' ? existing.split.people : people.map((p) => p.id));
  const [values, setValues] = useState<Record<PersonId, number>>(existing?.split.values ?? {});
  const [locked, setLocked] = useState<PersonId[]>([]);
  const [drafts, setDrafts] = useState<Record<PersonId, string>>({});
  const [confirm, setConfirm] = useState(false);
  const [newTag, setNewTag] = useState(false);
  const [firstAmount] = useState(amountText);

  const amount = parseMoney(amountText, currency) ?? 0;
  const rate = currency === home ? 1 : Number(rateText.replace(',', '.')) || 0;
  const total = mode === 'pourcent' ? 10000 : amount;
  const unit = mode === 'pourcent' ? '%' : currency;

  // Le taux de change, cherché tout seul quand la devise ou la date change
  useEffect(() => {
    if (currency === home) return;
    if (existing && existing.currency === currency && existing.date === date && rateText) return;
    let alive = true;
    setRateState('loading');
    fetchRate(currency, home, date, today)
      .then((r) => alive && (setRateText(String(Math.round(r * 10000) / 10000).replace('.', ',')), setRateState('idle')))
      .catch(() => alive && setRateState('error'));
    return () => {
      alive = false;
    };
  }, [currency, home, date]); // eslint-disable-line react-hooks/exhaustive-deps

  // Valeurs à parts égales quand on passe en pourcentage ou en montants, ou quand le total change
  const resetValues = (m: SplitMode, list: PersonId[], amt: number) => {
    setLocked([]);
    setDrafts({});
    setValues(m === 'egal' || m === 'foyer' ? {} : evenValues(list, m === 'pourcent' ? 10000 : amt));
  };
  useEffect(() => {
    if (mode === 'montant' && amountText !== firstAmount) resetValues('montant', who, amount);
  }, [amount]); // eslint-disable-line react-hooks/exhaustive-deps

  const togglePerson = (p: PersonId) => {
    const next = who.includes(p) ? who.filter((x) => x !== p) : people.map((x) => x.id).filter((x) => x === p || who.includes(x));
    setWho(next);
    if (mode !== 'egal') resetValues(mode, next, amount);
  };
  const setValue = (p: PersonId, text: string) => {
    setDrafts({ ...drafts, [p]: text });
    const v = mode === 'pourcent' ? Math.round(Number(text.replace(',', '.')) * 100) : parseMoney(text, currency);
    if (v === null || Number.isNaN(v)) return;
    const next = redistribute(who, values, total, locked, p, v);
    setValues(next);
    setLocked(locked.includes(p) ? locked : [...locked, p]);
    // Les autres champs affichent la nouvelle valeur calculée
    setDrafts(Object.fromEntries(Object.entries({ ...drafts, [p]: text }).filter(([k]) => k === p || locked.includes(k))));
  };
  const shown = (p: PersonId) => drafts[p] ?? (mode === 'pourcent' ? String((values[p] ?? 0) / 100).replace('.', ',') : moneyInput(values[p] ?? 0, currency));
  const gap = kind === 'depense' ? splitGap({ mode, people: who, values }, amount) : 0;
  const withRule = people.length > 1 && (ruleOf(state).mode !== 'egal' || mode === 'foyer');
  // Aperçu des parts selon la règle du foyer, comme si la dépense était enregistrée
  const preview = useMemo(() => {
    if (mode !== 'foyer' || !amount || kind !== 'depense') return {} as Record<PersonId, number>;
    const draft = { id: existing?.id ?? '__apercu', kind: 'depense' as const, name, date, amount, currency, rate: currency === home ? 1 : Number(rateText.replace(',', '.')) || 1, paidBy, tag, split: { mode: 'foyer' as const, people: who }, by: null, at: 0 };
    const s2 = { ...state, expenses: [...state.expenses.filter((e) => e.id !== draft.id), draft] };
    return sharesIn(s2, draft);
  }, [mode, amount, kind, state, date, currency, rateText, who, paidBy, tag, name, home, existing?.id]);
  const valid = amount > 0 && (currency === home || rate > 0) && (kind === 'remboursement' ? !!to && to !== paidBy : who.length > 0 && gap === 0);

  const snap = JSON.stringify({ kind, name, currency, amountText, date, tag, paidBy, to, mode, who, values, emptyCart });
  const first = useRef(snap);
  const leave = useLeave(snap !== first.current, () => persist(), {
    what: existing ? 'Vous avez modifié cette ligne sans l’enregistrer.' : kind === 'depense' ? 'La dépense n’est pas encore enregistrée.' : 'Le remboursement n’est pas encore enregistré.',
    canSave: valid,
  });
  const save = () => {
    leave.release();
    persist();
    close();
  };
  const persist = () => {
    update((s) => {
      const next = saveExpense(
        ensureTags(s),
        {
          kind, name, date, amount, currency, rate, paidBy, tag: kind === 'depense' ? tag : null,
          split: kind === 'remboursement' ? { mode: 'egal', people: [to!] } : { mode, people: who, values: mode === 'egal' || mode === 'foyer' ? undefined : values },
          ...(kind === 'depense' && items?.length ? { items } : {}),
          ...(kind === 'depense' && (existing?.lines ?? cart?.lines)?.length ? { lines: existing?.lines ?? cart?.lines } : {}),
        },
        me,
        Date.now(),
        id ?? undefined,
      );
      return cart && emptyCart ? clearBought(next) : next;
    });
  };

  return (
    <Sheet title={existing ? (kind === 'depense' ? 'Modifier la dépense' : 'Modifier le remboursement') : kind === 'depense' ? 'Nouvelle dépense' : 'Nouveau remboursement'} onClose={close}>
      {leave.prompt}
      {people.length > 1 ? (
        <div className="grid2" role="group" aria-label="Type">
          <button type="button" className={'pill tab' + (kind === 'depense' ? ' on' : '')} aria-pressed={kind === 'depense'} onClick={() => setKind('depense')}>Dépense</button>
          <button type="button" className={'pill tab' + (kind === 'remboursement' ? ' on' : '')} aria-pressed={kind === 'remboursement'} onClick={() => setKind('remboursement')}>Remboursement</button>
        </div>
      ) : null}

      {items?.length && kind === 'depense' ? (
        <section className="card col tight cartcard">
          <div className="spread">
            <span className="px"><Icon name="cart" size={16} /> {items.length} article{items.length > 1 ? 's' : ''} {cart ? 'dans le panier' : 'achetés'}</span>
            <button type="button" className="linkbtn" aria-expanded={showItems} onClick={() => setShowItems(!showItems)}>{showItems ? 'Masquer' : 'Voir'}</button>
          </div>
          <span className="sub">{showItems ? items.join(', ') : items.slice(0, 4).join(', ') + (items.length > 4 ? '…' : '')}</span>
          {cart ? (
            <span className="hint">
              {cartEst && cartEst.paid === cartEst.count && cartEst.paidTotal
                ? 'Total des prix notés dans le panier : vérifiez-le avec le ticket.'
                : 'Tapez le total du ticket : le reste est déjà rempli, modifiable.'}
              {cartEst && cartEst.known && cartEst.paid < cartEst.count ? (
                <>
                  {' '}Estimation : ≈ {formatMoney(cartEst.total, state.finance.currency)}.{' '}
                  <button type="button" className="linkbtn" onClick={() => setAmountText(moneyInput(cartEst.total, state.finance.currency))}>Utiliser</button>
                </>
              ) : null}
            </span>
          ) : null}
          <TicketPrices state={state} lines={existing?.lines ?? cart?.lines ?? []} expId={existing?.id} amount={amount} useTotal={(v) => setAmountText(moneyInput(v, state.finance.currency))} />
        </section>
      ) : null}

      <Field label={kind === 'depense' ? 'Nom de la dépense' : 'Note (facultatif)'}>
        <input className="input" aria-label="Nom de la dépense" placeholder={kind === 'depense' ? 'Courses Carrefour, loyer, ciné...' : 'Par exemple : virement'} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>

      <Field label="Montant">
        <div className="addbar">
          <input className="input grow money-input" inputMode="decimal" aria-label="Montant" placeholder="0,00" autoFocus={!!cart} value={amountText} onChange={(e) => setAmountText(e.target.value)} />
          <select className="input small currency" aria-label="Devise" value={currency} onChange={(e) => { setCurrency(e.target.value); setAmountText(amountText); }}>
            {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
          </select>
        </div>
      </Field>
      {currency !== home ? (
        <div className="card col tight">
          <div className="addbar">
            <span className="sub nowrap">1 {currency} =</span>
            <input className="input small grow" inputMode="decimal" aria-label="Taux de change" value={rateText} onChange={(e) => setRateText(e.target.value)} />
            <span className="sub nowrap">{home}</span>
          </div>
          <span className="hint">
            {rateState === 'loading' ? 'Recherche du taux du jour...' : rateState === 'error' ? 'Taux introuvable (hors connexion ?) : saisissez-le à la main.' : `Taux de la Banque centrale européenne du ${formatShort(date)}, modifiable.`}
            {amount && rate ? ` Soit ${formatMoney(Math.round((amount / 10 ** decimalsOf(currency)) * rate * 10 ** decimalsOf(home)), home)}.` : ''}
          </span>
        </div>
      ) : null}

      <Field label="Date">
        <input className="input" type="date" aria-label="Date" value={date} max={today} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </Field>

      {kind === 'depense' ? (
        <Field label="Étiquette">
          <div className="taggrid" role="group" aria-label="Étiquette">
            {ensureTags(state).tags.map((t) => (
              <button key={t.id} type="button" className={'tagbtn' + (tag === t.id ? ' on' : '')} aria-pressed={tag === t.id} onClick={() => pickTag(tag === t.id ? null : t.id)}>
                <TagIcon icon={t.icon} color={t.color} size={22} />
                <span>{t.name}</span>
              </button>
            ))}
            <button type="button" className="tagbtn add" aria-expanded={newTag} onClick={() => setNewTag(!newTag)}><span className="px">+</span><span>Créer</span></button>
          </div>
          {newTag ? <TagEditor done={(created) => { setNewTag(false); if (created) pickTag(created); }} /> : null}
        </Field>
      ) : null}

      {people.length > 1 ? (
        <Field label={kind === 'depense' ? 'Payé par' : 'De'}>
          <div className="choice" role="group" aria-label="Payé par">
            {people.map((p) => (
              <button key={p.id} type="button" className={'pill with-icon' + (paidBy === p.id ? ' on' : '')} aria-pressed={paidBy === p.id} onClick={() => { setPaidBy(p.id); if (to === p.id) setTo(people.find((x) => x.id !== p.id)?.id ?? null); }}>
                <Avatar person={p} size={20} />{p.name}
              </button>
            ))}
          </div>
        </Field>
      ) : null}

      {kind === 'remboursement' ? (
        <Field label="À">
          <div className="choice" role="group" aria-label="Remboursé à">
            {people.filter((p) => p.id !== paidBy).map((p) => (
              <button key={p.id} type="button" className={'pill with-icon' + (to === p.id ? ' on' : '')} aria-pressed={to === p.id} onClick={() => setTo(p.id)}>
                <Avatar person={p} size={20} />{p.name}
              </button>
            ))}
          </div>
        </Field>
      ) : people.length > 1 ? (
        <Field label="Division">
          <div className={withRule ? 'grid4' : 'grid3'} role="group" aria-label="Mode de division">
            {((withRule ? [['foyer', 'Foyer'], ['egal', 'Égal'], ['pourcent', 'Parts (%)'], ['montant', 'Montants']] : [['egal', 'Égal'], ['pourcent', 'Parts (%)'], ['montant', 'Montants']]) as [SplitMode, string][]).map(([m, l]) => (
              <button key={m} type="button" className={'pill tab' + (mode === m ? ' on' : '')} aria-pressed={mode === m} onClick={() => { setMode(m); setModeTouched(true); resetValues(m, who, amount); }}>{l}</button>
            ))}
          </div>
          {mode === 'foyer' ? (
            <span className="hint">
              Selon la règle du foyer ({ruleOf(state).mode === 'fixe' ? 'pourcentage fixe' : ruleOf(state).mode === 'revenus' ? 'selon les revenus' : `${evenText(people.length)} pour l’instant`}) : la part de chacun suit celle du mois de la dépense, et se met à jour si les revenus changent.
            </span>
          ) : null}
          <div className="col tight splitlist">
            {people.map((p) => {
              const on = who.includes(p.id);
              const shareEven = on && mode === 'foyer' && amount ? formatMoney(preview[p.id] ?? 0, home) : on && mode === 'egal' && amount ? formatMoney(Math.round(amount / who.length), currency) : '';
              return (
                <div key={p.id} className={'splitrow' + (on ? '' : ' off')}>
                  <label className="checkline grow">
                    <input type="checkbox" checked={on} onChange={() => togglePerson(p.id)} aria-label={'Pour ' + p.name} />
                    <Avatar person={p} size={22} />
                    <span>{p.name}</span>
                  </label>
                  {on && mode !== 'egal' && mode !== 'foyer' ? (
                    <span className="splitval">
                      <input className={'input small' + (locked.includes(p.id) ? ' locked' : '')} inputMode="decimal" aria-label={`Part de ${p.name}`} value={shown(p.id)} onChange={(e) => setValue(p.id, e.target.value)} />
                      <span className="sub">{unit === '%' ? '%' : ''}</span>
                    </span>
                  ) : (
                    <span className="sub">{shareEven ? `${who.length > 1 ? '≈ ' : ''}${shareEven}` : ''}</span>
                  )}
                </div>
              );
            })}
          </div>
          {mode !== 'egal' && mode !== 'foyer' ? (
            <span className={'hint' + (gap ? ' warnline' : '')}>
              {gap === 0
                ? 'Le compte est bon. Changez une part : celles que vous n’avez pas touchées se mettent à jour.'
                : gap > 0
                  ? `Il reste ${mode === 'pourcent' ? (gap / 100).toLocaleString('fr-FR') + ' %' : formatMoney(gap, currency)} à répartir.`
                  : `C'est ${mode === 'pourcent' ? (-gap / 100).toLocaleString('fr-FR') + ' %' : formatMoney(-gap, currency)} de trop.`}
              {locked.length ? <button type="button" className="linkbtn" onClick={() => resetValues(mode, who, amount)}> Remettre à parts égales</button> : null}
            </span>
          ) : null}
        </Field>
      ) : null}

      {cart ? (
        <label className="checkline">
          <input type="checkbox" checked={emptyCart} onChange={(e) => setEmptyCart(e.target.checked)} />
          <span>Vider le panier une fois la dépense ajoutée</span>
        </label>
      ) : null}
      <button type="button" className="btn primary" disabled={!valid} onClick={save}>{existing ? 'Enregistrer' : 'Ajouter'}</button>
      {existing ? (
        confirm ? (
          <div className="confirm-row">
            <span className="sub grow">Supprimer pour tout le monde ?</span>
            <button type="button" className="btn small danger" onClick={() => { update((s) => deleteExpense(s, existing.id)); close(); }}>Supprimer</button>
            <button type="button" className="btn small" onClick={() => setConfirm(false)}>Annuler</button>
          </div>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setConfirm(true)}>Supprimer</button>
        )
      ) : null}
    </Sheet>
  );
}

/* ---------- Étiquettes ---------- */

export function TagSheet({ state, close }: { state: AppState; close: () => void }) {
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const fast = state.tags.some((t) => t.id === 'tag-fastfood') ? fastFoodCandidates(state) : [];
  const [showFast, setShowFast] = useState(false);
  const [moved, setMoved] = useState(0);
  return (
    <Sheet title="Étiquettes" onClose={close}>
      <span className="hint">Chaque étiquette a une image : une icône en pixels de la couleur choisie, ou une petite photo.</span>
      {fast.length ? (
        <section className="card col tight">
          <span className="px">{fast.length} dépense{fast.length > 1 ? 's' : ''} de Restaurants ressemble{fast.length > 1 ? 'nt' : ''} à du fast-food</span>
          <span className="sub">
            {(showFast ? fast : fast.slice(0, 5)).map((e) => e.name).join(', ')}
            {!showFast && fast.length > 5 ? '…' : ''}{' '}
            {fast.length > 5 ? <button type="button" className="linkbtn" onClick={() => setShowFast(!showFast)}>{showFast ? 'Moins' : 'Tout voir'}</button> : null}
          </span>
          <button type="button" className="btn small primary" onClick={() => { setMoved(fast.length); update((s) => moveToFastFood(s, fastFoodCandidates(s).map((e) => e.id))); }}>
            Les passer en Fast-food
          </button>
        </section>
      ) : moved ? (
        <span className="note" role="status">{moved} dépense{moved > 1 ? 's' : ''} passée{moved > 1 ? 's' : ''} en Fast-food.</span>
      ) : null}
      {editing === 'new' ? <TagEditor done={() => setEditing(null)} /> : <button type="button" className="btn primary" onClick={() => setEditing('new')}>+ Nouvelle étiquette</button>}
      <div className="col tight">
        {state.tags.map((t) =>
          editing === t.id ? (
            <TagEditor key={t.id} tag={t} done={() => setEditing(null)} />
          ) : (
            <button key={t.id} type="button" className="row tagrow" onClick={() => setEditing(t.id)}>
              <TagIcon icon={t.icon} color={t.color} size={24} />
              <span className="px grow">{t.name}</span>
              <span className="sub">{state.expenses.filter((e) => e.tag === t.id).length || ''}</span>
            </button>
          ),
        )}
      </div>
    </Sheet>
  );
}

function TagEditor({ tag, done }: { tag?: Tag; done: (createdId?: string) => void }) {
  const [name, setName] = useState(tag?.name ?? '');
  const [icon, setIcon] = useState(tag?.icon ?? 'star');
  const [color, setColor] = useState(tag?.color ?? TAG_COLORS[0]);
  const [confirm, setConfirm] = useState(false);
  const persist = () => {
    const tid = tag?.id ?? 'tag-' + uid();
    update((s) => saveTag(s, { id: tid, name, icon, color }));
    return tid;
  };
  const snap = JSON.stringify({ name, icon, color });
  const first = useRef(snap);
  const leave = useLeave(snap !== first.current, () => void persist(), { what: tag ? 'L’étiquette a été modifiée sans être enregistrée.' : 'L’étiquette n’est pas encore créée.', canSave: !!name.trim() });
  return (
    <div className="card col">
      {leave.prompt}
      <div className="addbar">
        <TagIcon icon={icon} color={color} size={36} />
        <input className="input grow" aria-label="Nom de l'étiquette" placeholder="Par exemple : Danse" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <span className="field-label">Image</span>
      <div className="iconpick" role="group" aria-label="Icône">
        {TAG_ICON_IDS.map((i) => (
          <button key={i} type="button" className={'iconopt' + (icon === i ? ' on' : '')} aria-pressed={icon === i} aria-label={i} onClick={() => setIcon(i)}>
            <TagIcon icon={i} color={color} size={20} />
          </button>
        ))}
      </div>
      <PhotoPicker photo={icon.startsWith('data:') ? icon : null} onChange={(p) => setIcon(p ?? 'star')} what="l'icône" />
      <span className="field-label">Couleur</span>
      <div className="colorpick" role="group" aria-label="Couleur">
        {TAG_COLORS.map((c) => (
          <button key={c} type="button" className={'colorbtn' + (color === c ? ' on' : '')} style={{ background: c }} aria-pressed={color === c} aria-label={'Couleur ' + c} onClick={() => setColor(c)} />
        ))}
      </div>
      <div className="grid2">
        <button type="button" className="btn small primary" disabled={!name.trim()} onClick={() => { leave.release(); const tid = persist(); done(tag ? undefined : tid); }}>{tag ? 'Enregistrer' : 'Créer'}</button>
        <button type="button" className="btn small" onClick={() => done()}>Annuler</button>
      </div>
      {tag ? (
        confirm ? (
          <div className="confirm-row">
            <span className="sub grow">Les dépenses gardent leur montant, sans étiquette.</span>
            <button type="button" className="btn small danger" onClick={() => { update((s) => deleteTag(s, tag.id)); done(); }}>Supprimer</button>
          </div>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setConfirm(true)}>Supprimer l'étiquette</button>
        )
      ) : null}
    </div>
  );
}

/* ---------- Import d'un Tricount ---------- */

const longDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const count = (n: number, one: string, many: string) => `${n.toLocaleString('fr-FR')} ${n > 1 ? many : one}`;

export function TricountSheet({ state, close }: { state: AppState; close: () => void }) {
  const people = peopleOf(state);
  const fileRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<ImportFile | null>(null);
  const [fileName, setFileName] = useState('');
  const [who, setWho] = useState<Record<string, PersonId>>({});
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const home = state.finance.currency;
  const imported = state.expenses.filter((e) => e.source === 'tricount').length;

  const read = async (f: File | undefined) => {
    if (!f) return;
    setDone('');
    const parsed = readSharedCsv(await f.text());
    if (!parsed || !parsed.rows.length) {
      setFile(null);
      setError("Ce fichier ne ressemble pas à un export Tricount : il faut un CSV avec la date, le montant, qui a payé et une colonne par personne.");
      return;
    }
    setError('');
    setFile(parsed);
    setFileName(f.name);
    setWho(guessPeople(parsed, people));
  };

  const plan = useMemo(() => (file ? planImport(state, file, who, Date.now()) : null), [state, file, who]);
  // Le solde du fichier seul, à comparer avec celui affiché dans Tricount
  const fileBalance = useMemo(() => (plan ? settle(balances({ ...state, expenses: [...state.expenses.filter((e) => e.source === 'tricount'), ...plan.expenses] })) : []), [state, plan]);
  const after = useMemo(() => (plan ? settle(balances(applyImport(state, plan))) : []), [state, plan]);
  const sentence = (list: { from: PersonId; to: PersonId; amount: number }[]) =>
    list.length ? list.map((t) => `${personOf(state, t.from).name} doit ${formatMoney(t.amount, home)} à ${personOf(state, t.to).name}`).join(', ') : 'personne ne doit rien';
  const others = state.expenses.some((e) => e.source !== 'tricount');

  return (
    <Sheet title="Importer un Tricount" onClose={close}>
      <span className="hint">
        Exportez votre tricount en CSV, puis choisissez le fichier ici. Chaque dépense garde sa date, son nom, qui a payé et la part exacte de chacun ;
        les avances et remboursements deviennent des remboursements, et une étiquette est devinée d'après la catégorie ou le nom.
      </span>
      <button type="button" className="btn primary" onClick={() => fileRef.current?.click()}>{file ? 'Choisir un autre fichier' : 'Choisir le fichier CSV'}</button>
      <input ref={fileRef} type="file" accept=".csv,text/csv,text/plain" hidden aria-label="Fichier CSV" onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      {error ? <span className="note warn" role="alert">{error}</span> : null}

      {file && plan && !done ? (
        <>
          <section className="card col">
            <h2 className="light">{fileName}</h2>
            <span className="sub">{count(file.rows.length, 'ligne', 'lignes')}, du {longDate(plan.from)} au {longDate(plan.to)}</span>
            {file.skipped.length ? (
              <span className="note warn">
                {count(file.skipped.length, 'ligne ignorée', 'lignes ignorées')} : {file.skipped.slice(0, 3).map((x) => `ligne ${x.line} (${x.why})`).join(', ')}{file.skipped.length > 3 ? '…' : ''}
              </span>
            ) : null}
          </section>

          <section className="card col">
            <h2 className="light">Qui est qui ?</h2>
            {file.people.map((name) => (
              <Field key={name} label={`« ${name} » dans Tricount`}>
                <select className="input" aria-label={`Qui est ${name} ?`} value={who[name] ?? ''} onChange={(e) => setWho({ ...who, [name]: e.target.value })}>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            ))}
          </section>

          <section className="card col">
            <h2 className="light">Ce qui sera ajouté</h2>
            <span>{count(plan.expenses.length - plan.transfers, 'dépense', 'dépenses')} et {count(plan.transfers, 'remboursement', 'remboursements')}</span>
            {plan.untagged ? <span className="sub">{count(plan.untagged, 'dépense restera', 'dépenses resteront')} sans étiquette (vous pourrez en mettre une ensuite).</span> : null}
            {plan.newTags.length ? <span className="sub">Nouvelles étiquettes : {plan.newTags.map((t) => t.name).join(', ')}.</span> : null}
            {plan.already ? <span className="sub">{count(plan.already, 'ligne était déjà importée', 'lignes étaient déjà importées')} : elles ne seront pas ajoutées une seconde fois.</span> : null}
            <span className="sub">Solde du fichier : <b>{sentence(fileBalance)}</b>. Vérifiez que c'est bien ce qu'affiche Tricount.</span>
            {others ? <span className="sub">Avec les dépenses déjà dans l'app : {sentence(after)}.</span> : null}
          </section>

          <button
            type="button"
            className="btn primary"
            disabled={!plan.expenses.length}
            onClick={() => {
              const n = plan.expenses.length;
              update((s) => applyImport(s, planImport(s, file, who, Date.now())));
              setDone(`${count(n, 'ligne importée', 'lignes importées')}. ${sentence(after)[0].toUpperCase()}${sentence(after).slice(1)}.`);
            }}
          >
            {plan.expenses.length ? `Importer ${count(plan.expenses.length, 'ligne', 'lignes')}` : 'Rien de nouveau à importer'}
          </button>
        </>
      ) : null}

      {done ? <span className="note" role="status">{done}</span> : null}

      {imported ? (
        confirmRemove ? (
          <div className="confirm-row">
            <span className="sub grow">Les {imported.toLocaleString('fr-FR')} lignes venues de Tricount seront retirées ; celles saisies dans l'app restent.</span>
            <button type="button" className="btn small danger" onClick={() => { update(removeImported); setConfirmRemove(false); setDone('Import Tricount retiré.'); }}>Retirer</button>
          </div>
        ) : (
          <button type="button" className="linkbtn" onClick={() => setConfirmRemove(true)}>Retirer l'import Tricount ({imported.toLocaleString('fr-FR')} lignes)</button>
        )
      ) : null}
    </Sheet>
  );
}

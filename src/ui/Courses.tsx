import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState, CatItem, CatSection, PersonId, ShopItem } from '../engine/types';
import {
  OTHER_SECTION, addCatalogItem, guessSection, addFromCatalog, addSection, addTyped, addVariantLine, deleteCatalogItem, deleteSection, ensureCatalog, favorites,
  forgetVariant, isOnList, openLinesOf, setLineVariant, itemSortOf, moveCatItem, moveSection, sortCatItems, normName, removeFromList, renameSection, suggest, updateCatalogItem,
} from '../engine/catalog';
import { clearBought, inCart, lastCheckout, removeShopItem, toggleBought } from '../engine/together';
import { formatMoney, homeAmount, moneyInput, parseMoney } from '../engine/finance';
import { type PriceBasis, addCatPrice, basisOf, basisSuffix, estimate, linePrice, lineUnit, normalizeAmount, parseQty, pricesOn, removeCatPrice, setItemBasis, setLinePrice, setLineQty, usualPrice } from '../engine/prices';
import { formatShort } from '../engine/dates';
import { update } from '../store';
import { uid } from '../engine/actions';
import { useMe } from '../sync/manager';
import { PriceChart } from './PriceChart';
import { Avatar, Choice, HeadCat, useLongPress, useWide, type Modal, peopleOf, personOf } from './common';
import { BlinkCat, Icon } from './sprites';
import { playSound } from './sounds';

type Part = 'liste' | 'catalogue';

/** Le nom d'une ligne, avec sa sorte : « Steak végétal (falafels) ». */
const lineLabel = (x: ShopItem) => (x.variant ? `${x.name} (${x.variant})` : x.name);

const tops = (state: AppState) => state.catSections.filter((s) => s.parent === null).sort((a, b) => a.order - b.order);
const subsOf = (state: AppState, id: string) => state.catSections.filter((s) => s.parent === id).sort((a, b) => a.order - b.order);

export function Courses({ state, open: openModal }: { state: AppState; open: (m: Modal) => void }) {
  const me = useMe();
  const [part, setPart] = useState<Part>('liste');
  const wide = useWide();
  // Le catalogue de départ, et la reprise de l'ancienne liste, la première fois
  useEffect(() => {
    if (!state.catSections.length || state.shop.some((x) => !x.cat)) update(ensureCatalog);
  }, [state.catSections.length, state.shop]);
  const open = state.shop.filter((x) => !x.doneAt).length;

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">{open ? `${open} article${open > 1 ? 's' : ''} à acheter` : 'Rien à acheter'}</span>
          <h1>Courses</h1>
        </div>
        <HeadCat state={state} fur="roux" open={openModal} index={3} tab="courses" />
      </header>
      {wide ? (
        // Grand écran : la liste et le catalogue côte à côte
        <div className="wide2">
          <section className="col" aria-label="La liste">
            <h2 className="paw-title">La liste</h2>
            <ListView state={state} me={me} goCatalog={() => {}} openModal={openModal} />
          </section>
          <section className="col" aria-label="Catalogue">
            <h2 className="paw-title">Catalogue</h2>
            <CatalogView state={state} me={me} />
          </section>
        </div>
      ) : (
        <>
          <div className="grid2" role="tablist" aria-label="Courses">
            <button type="button" role="tab" className={'pill tab' + (part === 'liste' ? ' on' : '')} aria-selected={part === 'liste'} onClick={() => setPart('liste')}>La liste</button>
            <button type="button" role="tab" className={'pill tab' + (part === 'catalogue' ? ' on' : '')} aria-selected={part === 'catalogue'} onClick={() => setPart('catalogue')}>Catalogue</button>
          </div>
          {part === 'liste' ? <ListView state={state} me={me} goCatalog={() => setPart('catalogue')} openModal={openModal} /> : <CatalogView state={state} me={me} />}
        </>
      )}
    </div>
  );
}

/* ---------- La liste ---------- */

/** La barre de saisie et ses suggestions : à part, pour qu'une touche ne redessine pas toute la liste. */
function AddBar({ state, me }: { state: AppState; me: PersonId | null }) {
  const [text, setText] = useState('');
  const hints = useMemo(() => suggest(state, text), [state, text]);
  const add = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    update((s) => addTyped(s, text, me, Date.now()));
    setText('');
  };
  return (
      <form className="col tight" onSubmit={add}>
        <div className="addbar">
          <input className="input grow" aria-label="Ajouter des articles" placeholder="Lait, 2 baguettes, croquettes..." value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" autoComplete="off" />
          <button type="submit" className="btn primary small" disabled={!text.trim()}>Ajouter</button>
        </div>
        {hints.length ? (
          <div className="chips" aria-label="Suggestions du catalogue">
            {hints.map((i) => (
              <button
                key={i.id}
                type="button"
                className="chip"
                onClick={() => {
                  // On remplace le mot en cours par l'article choisi
                  const before = text.split(/[,;\n]/).slice(0, -1).filter((p) => p.trim());
                  update((s) => {
                    let n = addFromCatalog(s, i.id, me, Date.now());
                    if (before.length) n = addTyped(n, before.join(','), me, Date.now() + 1);
                    return n;
                  });
                  setText('');
                }}
              >
                + {i.name}
              </button>
            ))}
          </div>
        ) : null}
      </form>
  );
}

function ListView({ state, me, goCatalog, openModal }: { state: AppState; me: PersonId | null; goCatalog: () => void; openModal: (m: Modal) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const items = useMemo(() => new Map(state.catItems.map((i) => [i.id, i])), [state.catItems]);
  const open = state.shop.filter((x) => !x.doneAt);
  const cart = inCart(state, Date.now());
  const last = lastCheckout(state);
  const several = peopleOf(state).length > 1;
  const withPrices = pricesOn(state);
  const home = state.finance.currency;
  const listEst = withPrices ? estimate(state, open) : null;
  const cartEst = withPrices ? estimate(state, cart) : null;
  // Rangement : section, puis sous-section, dans l'ordre du catalogue
  const groups = useMemo(() => {
    const sectionOf = (x: ShopItem) => items.get(x.cat ?? '')?.section ?? OTHER_SECTION;
    // En ordre personnalisé, la liste suit l'ordre des articles dans le catalogue (sinon, l'ordre d'ajout)
    const custom = itemSortOf(state) === 'custom';
    const rank = (x: ShopItem) => items.get(x.cat ?? '')?.order ?? Infinity;
    const inOrder = (l: ShopItem[]) => (custom ? [...l].sort((a, b) => rank(a) - rank(b)) : l);
    const out: { top: CatSection; subs: { sub: CatSection | null; list: ShopItem[] }[] }[] = [];
    for (const top of tops(state)) {
      const subs = [
        ...subsOf(state, top.id).map((sub) => ({ sub, list: inOrder(open.filter((x) => sectionOf(x) === sub.id)) })),
        { sub: null, list: inOrder(open.filter((x) => sectionOf(x) === top.id)) },
      ].filter((g) => g.list.length);
      if (subs.length) out.push({ top, subs });
    }
    const known = new Set(state.catSections.map((s) => s.id));
    const lost = open.filter((x) => !known.has(sectionOf(x)));
    if (lost.length) out.push({ top: { id: 'perdu', name: 'Autre', parent: null, order: 99 }, subs: [{ sub: null, list: lost }] });
    return out;
  }, [state, items, open]);

  return (
    <>
      <AddBar state={state} me={me} />

      {listEst && open.length ? (
        <div className="estimate" role="status">
          <span className="px">≈ {formatMoney(listEst.total, home)}</span>
          <span className="sub">
            {listEst.known === listEst.count ? `pour les ${listEst.count} article${listEst.count > 1 ? 's' : ''}` : `${listEst.known} article${listEst.known > 1 ? 's' : ''} sur ${listEst.count} ont un prix`}
          </span>
        </div>
      ) : null}

      {groups.length ? (
        groups.map(({ top, subs }) => (
          <section key={top.id} className="col tight">
            <h2 className="section-title">{top.name}</h2>
            {subs.map(({ sub, list }) => (
              <div key={sub?.id ?? top.id + '-root'} className="col tight">
                {sub ? <span className="subsection-title">{sub.name}</span> : null}
                {list.map((x) =>
                  editing === x.id ? (
                    <ListItemEditor key={x.id} state={state} me={me} item={x} done={(next) => setEditing(next ?? null)} />
                  ) : (
                    <div key={x.id} className="row shoprow">
                      <button type="button" className="checkbtn" aria-label={'Acheté : ' + lineLabel(x)} onClick={() => { playSound('grelot', false); update((s) => toggleBought(s, x.id, me, Date.now())); }}>
                        <span className="box" />
                      </button>
                      <button type="button" className="row-main" onClick={() => setEditing(x.id)}>
                        <span className="px row-name">{x.name}{x.qty ? <span className="qty"> {x.qty}</span> : null}</span>
                        {x.variant ? <span className="sub variant">{x.variant}</span> : null}
                      </button>
                      {withPrices && linePrice(state, x) ? <span className="sub nowrap shopprice">≈ {formatMoney(linePrice(state, x)!.v, home)}</span> : null}
                      {several && x.by ? <Avatar person={personOf(state, x.by)} size={22} /> : null}
                    </div>
                  ),
                )}
              </div>
            ))}
          </section>
        ))
      ) : (
        <div className="empty">
          <BlinkCat fur="gris" mood="sleep" size={56} />
          <span className="sub">La liste est vide. Tapez ce qui manque, ou piochez dans le catalogue.</span>
          <button type="button" className="btn small" onClick={goCatalog}>Ouvrir le catalogue</button>
        </div>
      )}

      {cart.length ? (
        <section className="col tight">
          <div className="spread">
            <h2 className="section-title">Dans le panier ({cart.length})</h2>
            <button type="button" className="linkbtn" onClick={() => update(clearBought)}>Vider le panier</button>
          </div>
          {cartEst && cartEst.known ? (
            <span className="sub">
              Panier : {cartEst.paid === cartEst.count ? formatMoney(cartEst.paidTotal, home) : `≈ ${formatMoney(cartEst.total, home)}`}
              {cartEst.paid && cartEst.paid < cartEst.count ? ` (${cartEst.paid} prix noté${cartEst.paid > 1 ? 's' : ''}, le reste estimé)` : ''}
            </span>
          ) : null}
          <button type="button" className="btn primary checkout" onClick={() => openModal({ kind: 'expense', id: null, type: 'depense', fromCart: true })}>
            <Icon name="coin" size={18} /> Passer en caisse
          </button>
          {cart.map((x) => editing === x.id ? (
            <ListItemEditor key={x.id} state={state} me={me} item={x} done={(next) => setEditing(next ?? null)} />
          ) : (
            <div key={x.id} className="row shoprow bought">
              <button type="button" className="checkbtn" aria-label={'Remettre sur la liste : ' + lineLabel(x)} onClick={() => update((s) => toggleBought(s, x.id, me, Date.now()))}>
                <span className="box on"><Icon name="paw" size={16} /></span>
              </button>
              <button type="button" className="row-main" aria-label={'Modifier : ' + lineLabel(x)} onClick={() => setEditing(x.id)}>
                <span className="px row-name done">{x.name}{x.qty ? ` ${x.qty}` : ''}</span>
                {x.variant ? <span className="sub variant">{x.variant}</span> : null}
                {withPrices ? <UnitHint state={state} item={x} /> : null}
              </button>
              {withPrices ? <AmountInput state={state} item={x} /> : null}
              {withPrices ? <PriceInput state={state} item={x} /> : null}
              {several && x.doneBy ? <Avatar person={personOf(state, x.doneBy)} size={22} /> : null}
            </div>
          ))}
        </section>
      ) : null}

      {last && !cart.length ? (
        <button type="button" className="row lastcheckout" onClick={() => openModal({ kind: 'expense', id: last.id, type: 'depense' })}>
          <Icon name="coin" size={18} />
          <span className="row-main">
            <span className="px row-name">Dernier passage en caisse : {formatMoney(homeAmount(last, state.finance.currency), state.finance.currency)}</span>
            <span className="sub">{formatShort(last.date)}{several ? ` · payé par ${personOf(state, last.paidBy).name}` : ''} · {last.items!.length} article{last.items!.length > 1 ? 's' : ''}</span>
          </span>
        </button>
      ) : null}
    </>
  );
}

function ListItemEditor({ state, me, item, done }: { state: AppState; me: PersonId | null; item: ShopItem; done: (next?: string) => void }) {
  const [qty, setQty] = useState(item.qty ?? '');
  const [variant, setVariant] = useState(item.variant ?? '');
  const cat = state.catItems.find((i) => i.id === item.cat);
  // Les sortes déjà prises, sauf celles qui sont déjà sur la liste
  const taken = new Set(openLinesOf(state, item.cat ?? '').filter((x) => x.id !== item.id).map((x) => normName(x.variant ?? '')));
  const known = (cat?.variants ?? []).filter((v) => !taken.has(normName(v)));
  // setLineQty recalcule le prix à l'unité d'un article déjà payé (au panier)
  const save = (s: AppState) => setLineVariant(setLineQty(s, item.id, qty.trim() || undefined, Date.now()), item.id, variant);
  const another = () => {
    let id: string | null = null;
    update((s) => {
      const r = addVariantLine(save(s), item.id, me, Date.now());
      id = r.id;
      return r.state;
    });
    done(id ?? undefined);
  };
  return (
    <div className="card col">
      <span className="px">{item.name}</span>
      <input className="input" aria-label="Quantité" placeholder="Quantité (2, 1kg, x3...)" value={qty} onChange={(e) => setQty(e.target.value)} />
      <input className="input" aria-label="Sorte" placeholder="Sorte : marque, goût… (facultatif)" value={variant} onChange={(e) => setVariant(e.target.value)} />
      {known.length ? (
        <div className="chips" role="group" aria-label="Sortes déjà prises">
          {known.map((v) => (
            <span key={v} className="variantchip">
              <button type="button" className={'chip big' + (normName(v) === normName(variant) ? ' on' : '')} aria-pressed={normName(v) === normName(variant)} onClick={() => setVariant(normName(v) === normName(variant) ? '' : v)}>{v}</button>
              <button type="button" className="chip big forget" aria-label={'Ne plus proposer ' + v} onClick={() => update((s) => forgetVariant(s, cat!.id, v))}>×</button>
            </span>
          ))}
        </div>
      ) : null}
      <div className="grid3">
        <button type="button" className="btn small primary" onClick={() => { update(save); done(); }}>OK</button>
        <button type="button" className="btn small" onClick={() => done()}>Annuler</button>
        <button type="button" className="btn small danger" onClick={() => { update((s) => removeShopItem(setLinePrice(s, item.id, null, Date.now()), item.id)); done(); }}>Retirer</button>
      </div>
      {item.doneAt ? <span className="hint">Déjà dans le panier : la quantité et la sorte se corrigent ici, le prix payé reste à côté de la ligne.</span> : null}
      <button type="button" className="btn small" onClick={another}>+ Une autre sorte de {item.name.toLowerCase()}</button>
      <span className="hint">Plusieurs sortes du même article (deux marques de steak végétal…) : une ligne chacune, avec sa quantité et son prix. On peut aussi taper « steak végétal (falafels) x2 ». Pour renommer l'article ou changer son rayon : appui long dessus dans le catalogue.</span>
    </div>
  );
}

/* ---------- Le catalogue ---------- */

function CatalogView({ state, me }: { state: AppState; me: PersonId | null }) {
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(false);
  // L'article ouvert par un appui long, pour le modifier sans passer par « Modifier »
  const [pressed, setPressed] = useState<string | null>(null);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  // Une sous-section qui vient d'être créée : on peut y ajouter des articles tout de suite
  const [fresh, setFresh] = useState<string | null>(null);
  const favs = favorites(state);
  const query = normName(q);
  const toggle = (i: CatItem) => {
    if (isOnList(state, i.id)) update((s) => removeFromList(s, i.id));
    else {
      playSound('grelot', false);
      update((s) => addFromCatalog(s, i.id, me, Date.now()));
    }
  };
  const itemsIn = (sectionId: string) =>
    sortCatItems(state, state.catItems.filter((i) => i.section === sectionId && (!query || normName(i.name).includes(query))));
  const customOrder = itemSortOf(state) === 'custom';
  const chip = (i: CatItem, k: number, all: CatItem[], place = 'rayon') => {
    const on = isOnList(state, i.id);
    const kinds = on ? openLinesOf(state, i.id).length : 0;
    return edit ? (
      <CatItemChip key={i.id} state={state} item={i} move={customOrder && !query ? { first: k === 0, last: k === all.length - 1 } : null} />
    ) : pressed === place + ':' + i.id ? (
      <CatItemChip key={i.id} state={state} item={i} move={null} startOpen onClose={() => setPressed(null)} />
    ) : (
      <CatChip key={i.id} item={i} on={on} kinds={kinds} toggle={() => toggle(i)} edit={() => setPressed(place + ':' + i.id)} />
    );
  };

  return (
    <>
      <div className="addbar">
        <input className="input grow" type="search" aria-label="Chercher dans le catalogue" placeholder="Chercher un article" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className={'btn small' + (edit ? ' primary' : '')} aria-pressed={edit} onClick={() => setEdit(!edit)}>{edit ? 'Terminé' : 'Modifier'}</button>
      </div>
      {!edit ? <span className="hint">Touchez un article pour l'ajouter à la liste, touchez-le encore pour l'enlever. « + » ajoute un article au rayon ; tapez un nom introuvable pour le créer.</span> : null}

      {!edit && !query ? (
        <section className="card col">
          <div className="spread">
            <h2 className="light">Favoris</h2>
          </div>
          {favs.length ? <div className="catchips">{favs.map((i, k, all) => chip(i, k, all, 'fav'))}</div> : <span className="sub">Les articles que vous ajoutez le plus souvent apparaîtront ici.</span>}
        </section>
      ) : null}


      {tops(state).map((top) => {
        const subs = subsOf(state, top.id);
        const count = subs.reduce((a, s) => a + itemsIn(s.id).length, itemsIn(top.id).length);
        if (query && !count) return null;
        const isClosed = closed.has(top.id) && !query;
        return (
          <section key={top.id} className="card col catsection">
            <div className="spread">
              {edit ? (
                <SectionTitle state={state} section={top} />
              ) : (
                <button type="button" className="sectionbtn" aria-expanded={!isClosed} onClick={() => setClosed((c) => { const n = new Set(c); if (n.has(top.id)) n.delete(top.id); else n.add(top.id); return n; })}>
                  <span className="px">{top.name}</span>
                  <span className="sub">{isClosed ? `${count} ›` : '⌄'}</span>
                </button>
              )}
            </div>
            {!isClosed ? (
              <>
                {itemsIn(top.id).length || (!subs.length && !query) ? (
                  <div className="catchips">
                    {itemsIn(top.id).map(chip)}
                    {!query && !subs.length ? <AddItem key={top.id + (fresh === top.id ? '-new' : '')} section={top.id} fresh={fresh === top.id} /> : null}
                  </div>
                ) : null}
                {subs.map((sub) => {
                  const list = itemsIn(sub.id);
                  if (query && !list.length) return null;
                  return (
                    <div key={sub.id} className="col tight">
                      {edit ? <SectionTitle state={state} section={sub} small /> : <span className="subsection-title">{sub.name}</span>}
                      <div className="catchips">
                        {list.map(chip)}
                        {!query ? <AddItem key={sub.id + (fresh === sub.id ? '-new' : '')} section={sub.id} fresh={fresh === sub.id} /> : null}
                      </div>
                    </div>
                  );
                })}
                {edit ? <AddSection parent={top.id} label="+ Sous-section" created={setFresh} /> : null}
              </>
            ) : null}
          </section>
        );
      })}
      {edit ? <AddSection parent={null} label="+ Nouvelle section" created={setFresh} /> : null}
      {query && !state.catItems.some((i) => normName(i.name) === query) ? (
        <NewCatItem state={state} me={me} name={q} done={() => setQ('')} />
      ) : null}
    </>
  );
}

function SectionTitle({ state, section, small = false }: { state: AppState; section: CatSection; small?: boolean }) {
  const [name, setName] = useState(section.name);
  const [confirm, setConfirm] = useState(false);
  const fixed = section.id === OTHER_SECTION || section.id === 'cs-divers';
  const sibs = state.catSections.filter((s) => s.parent === section.parent).sort((a, b) => a.order - b.order);
  const pos = sibs.findIndex((s) => s.id === section.id);
  return (
    <div className={'section-edit' + (small ? ' small' : '')}>
      <span className="movebtns">
        <button type="button" className="iconbtn small" aria-label={'Monter ' + section.name} disabled={pos <= 0} onClick={() => update((s) => moveSection(s, section.id, -1))}>▲</button>
        <button type="button" className="iconbtn small" aria-label={'Descendre ' + section.name} disabled={pos >= sibs.length - 1} onClick={() => update((s) => moveSection(s, section.id, 1))}>▼</button>
      </span>
      <input className="input small grow" aria-label={small ? 'Nom de la sous-section' : 'Nom de la section'} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() !== section.name && update((s) => renameSection(s, section.id, name))} />
      {!fixed ? (
        confirm ? (
          <>
            <button type="button" className="btn small danger" onClick={() => update((s) => deleteSection(s, section.id))}>Supprimer</button>
            <button type="button" className="btn small" onClick={() => setConfirm(false)}>Non</button>
          </>
        ) : (
          <button type="button" className="iconbtn small" aria-label={'Supprimer ' + section.name} title="Ses articles iront dans Divers > Autre" onClick={() => setConfirm(true)}><Icon name="close" size={12} /></button>
        )
      ) : null}
      {confirm ? <span className="hint">{state.catItems.some((i) => i.section === section.id) ? 'Ses articles iront dans Divers > Autre.' : ''}</span> : null}
    </div>
  );
}

function AddSection({ parent, label, created }: { parent: string | null; label: string; created?: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  if (!open) return <button type="button" className="linkbtn" onClick={() => setOpen(true)}>{label}</button>;
  return (
    <form className="addbar" onSubmit={(e) => { e.preventDefault(); const id = 'cs-' + uid(); update((s) => addSection(s, name, parent, id)); setName(''); setOpen(false); created?.(id); }}>
      <input className="input small grow" autoFocus aria-label={parent ? 'Nouvelle sous-section' : 'Nouvelle section'} placeholder={parent ? 'Par exemple : Apéro' : 'Par exemple : Bébé'} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className="btn small primary" disabled={!name.trim()}>OK</button>
    </form>
  );
}

function AddItem({ section, fresh = false }: { section: string; fresh?: boolean }) {
  const [open, setOpen] = useState(fresh);
  const [name, setName] = useState('');
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (fresh) ref.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [fresh]);
  if (!open) return <button type="button" className="catchip add" onClick={() => setOpen(true)}>+ article</button>;
  return (
    <form ref={ref} className="addbar wide" onSubmit={(e) => { e.preventDefault(); update((s) => addCatalogItem(s, name, section)); setName(''); }}>
      <input className="input small grow" autoFocus aria-label="Nouvel article" placeholder="Nom de l'article" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => !name.trim() && setOpen(false)} />
      <button type="submit" className="btn small primary" disabled={!name.trim()}>OK</button>
    </form>
  );
}

/** En mode modification, un article se renomme, change de rayon ou se supprime. */
function CatItemChip({ state, item, move, startOpen = false, onClose }: { state: AppState; item: CatItem; move: { first: boolean; last: boolean } | null; startOpen?: boolean; onClose?: () => void }) {
  const [open, setOpenRaw] = useState(startOpen);
  const setOpen = (v: boolean) => {
    setOpenRaw(v);
    if (!v) onClose?.();
  };
  const [name, setName] = useState(item.name);
  const [section, setSection] = useState(item.section);
  if (!open) {
    const btn = <button type="button" className="catchip editing" onClick={() => setOpen(true)}>{item.name} ✎</button>;
    if (!move) return btn;
    return (
      <span className="catmove">
        <button type="button" className="catarrow" aria-label={'Avancer ' + item.name} disabled={move.first} onClick={() => update((s) => moveCatItem(s, item.id, -1))}>◀</button>
        {btn}
        <button type="button" className="catarrow" aria-label={'Reculer ' + item.name} disabled={move.last} onClick={() => update((s) => moveCatItem(s, item.id, 1))}>▶</button>
      </span>
    );
  }
  return (
    <div className="card col wide">
      <input className="input small" aria-label="Nom de l'article" value={name} onChange={(e) => setName(e.target.value)} />
      <select className="input small" aria-label="Rayon" value={section} onChange={(e) => setSection(e.target.value)}>
        {tops(state).map((top) => (
          <optgroup key={top.id} label={top.name}>
            <option value={top.id}>{top.name}</option>
            {subsOf(state, top.id).map((s) => <option key={s.id} value={s.id}>{top.name} › {s.name}</option>)}
          </optgroup>
        ))}
      </select>
      {pricesOn(state) ? (
        <>
          <Choice<PriceBasis>
            label="Prix"
            value={basisOf(item)}
            onChange={(b) => update((s) => setItemBasis(s, item.id, b))}
            options={[{ value: 'piece', label: 'À la pièce' }, { value: 'kg', label: 'Au kilo' }, { value: 'l', label: 'Au litre' }]}
          />
          <PriceHistory state={state} item={state.catItems.find((i) => i.id === item.id) ?? item} />
        </>
      ) : null}
      <div className="grid3">
        <button type="button" className="btn small primary" onClick={() => { update((s) => updateCatalogItem(s, item.id, { name, section })); setOpen(false); }}>OK</button>
        <button type="button" className="btn small" onClick={() => setOpen(false)}>Annuler</button>
        <button type="button" className="btn small danger" onClick={() => { update((s) => deleteCatalogItem(s, item.id)); onClose?.(); }}>Supprimer</button>
      </div>
    </div>
  );
}

/** Un article du catalogue : un toucher le met sur la liste (ou l'en retire), un appui long l'ouvre pour le modifier. */
function CatChip({ item, on, kinds, toggle, edit }: { item: CatItem; on: boolean; kinds: number; toggle: () => void; edit: () => void }) {
  const press = useLongPress(edit, toggle);
  return (
    <button type="button" className={'catchip' + (on ? ' on' : '')} aria-pressed={on} title="Appui long : modifier" {...press}>
      {on ? <Icon name="check" size={10} /> : null}
      {item.name}
      {kinds > 1 ? <span className="kinds"> ×{kinds}</span> : null}
    </button>
  );
}

/* ---------- Prix ---------- */

/** Sous le nom d'une ligne payée : son prix à la pièce, au kilo ou au litre. */
function UnitHint({ state, item }: { state: AppState; item: ShopItem }) {
  const home = state.finance.currency;
  const cat = state.catItems.find((i) => i.id === item.cat);
  const b = basisOf(cat);
  const u = lineUnit(state, item);
  if (u) return <span className="sub unitprice">{formatMoney(u.v, home)}{u.per === 'piece' ? ' la pièce' : basisSuffix(u.per)}</span>;
  if (b !== 'piece' && item.price && parseQty(item.qty).basis !== b) return <span className="sub unitprice warn">{b === 'kg' ? 'Poids ?' : 'Volume ?'} pour le prix {b === 'kg' ? 'au kilo' : 'au litre'}</span>;
  return null;
}

/** Pour un article au kilo (ou au litre) : le poids pesé, s'il n'est pas déjà dans la quantité. */
function AmountInput({ state, item }: { state: AppState; item: ShopItem }) {
  const cat = state.catItems.find((i) => i.id === item.cat);
  const b = basisOf(cat);
  const q = parseQty(item.qty);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  if (b === 'piece' || q.basis === b) return null;
  const commit = () => {
    if (!text.trim()) return setBad(false);
    const v = normalizeAmount(text, b);
    if (!v) return setBad(true);
    setBad(false);
    update((s) => setLineQty(s, item.id, v, Date.now()));
  };
  return (
    <input
      className={'input small amountinput' + (bad ? ' bad' : '')}
      inputMode="decimal"
      aria-label={(b === 'kg' ? 'Poids : ' : 'Volume : ') + lineLabel(item)}
      placeholder={b === 'kg' ? 'g / kg' : 'cl / L'}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Le prix payé pour une ligne du panier : on le tape, il rejoint l'historique de l'article. */
function PriceInput({ state, item }: { state: AppState; item: ShopItem }) {
  const home = state.finance.currency;
  const [text, setText] = useState(item.price ? moneyInput(item.price, home) : '');
  const guess = linePrice(state, { ...item, price: undefined });
  const commit = () => {
    const v = text.trim() ? parseMoney(text, home) : null;
    if (v !== null && Number.isNaN(v)) return;
    if ((v ?? 0) === (item.price ?? 0)) return;
    update((s) => setLinePrice(s, item.id, v, Date.now()));
  };
  return (
    <input
      className="input small priceinput"
      inputMode="decimal"
      aria-label={'Prix payé : ' + lineLabel(item)}
      placeholder={guess ? '≈ ' + moneyInput(guess.v, home) : 'Prix'}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  );
}

/** Dans le catalogue : le prix habituel d'un article, ses derniers prix, en ajouter ou en retirer. */
function PriceHistory({ state, item }: { state: AppState; item: CatItem }) {
  const home = state.finance.currency;
  const [allPrices, setAllPrices] = useState(false);
  const [text, setText] = useState('');
  const usual = usualPrice(item);
  const b = basisOf(item);
  const unit = b === 'kg' ? ' le kilo' : b === 'l' ? ' le litre' : ' la pièce';
  // Les prix notés dans une autre base (avant un changement) restent, mais ne comptent pas
  const list = [...(item.prices ?? [])].filter((p) => (p.per ?? 'piece') === b).reverse();
  const add = () => {
    const v = parseMoney(text, home);
    if (v === null || Number.isNaN(v) || v <= 0) return;
    update((s) => addCatPrice(s, item.id, v, Date.now()));
    setText('');
  };
  return (
    <div className="col tight pricehistory">
      <span className="sub">
        {usual ? <>Prix habituel : <b>{formatMoney(usual, home)}</b>{unit} (médiane des {Math.min(list.length, 12)} derniers prix)</> : 'Pas encore de prix.'}
      </span>
      <PriceChart state={state} item={item} />
      {list.length ? (
        <div className="chips">
          {(allPrices ? list : list.slice(0, 5)).map((p) => (
            <button key={p.at} type="button" className="chip" aria-label={`Retirer le prix ${formatMoney(p.v, home)} du ${formatShort(new Date(p.at).toISOString().slice(0, 10))}`} onClick={() => update((s) => removeCatPrice(s, item.id, p.at))}>
              {formatMoney(p.v, home)} · {formatShort(new Date(p.at).toISOString().slice(0, 10))} ×
            </button>
          ))}
          {list.length > 5 ? (
            <button type="button" className="linkbtn" onClick={() => setAllPrices(!allPrices)}>{allPrices ? 'Moins' : `Voir les ${list.length} prix`}</button>
          ) : null}
        </div>
      ) : null}
      <div className="addbar">
        <input className="input small grow" inputMode="decimal" aria-label="Ajouter un prix" placeholder={b === 'kg' ? `Prix au kilo (${home})` : b === 'l' ? `Prix au litre (${home})` : `Prix d'une pièce (${home})`} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button type="button" className="btn small" disabled={!text.trim()} onClick={add}>Ajouter</button>
      </div>
    </div>
  );
}

/** Un article introuvable dans le catalogue : on le crée, dans le rayon deviné (ou choisi). */
function NewCatItem({ state, me, name, done }: { state: AppState; me: PersonId | null; name: string; done: () => void }) {
  const [section, setSection] = useState(() => guessSection(state, name));
  const create = (alsoList: boolean) => {
    update((s) => {
      let n = addCatalogItem(s, name, section);
      if (alsoList) {
        const item = n.catItems.find((i) => normName(i.name) === normName(name));
        if (item) n = addFromCatalog(n, item.id, me, Date.now());
      }
      return n;
    });
    done();
  };
  return (
    <section className="card col tight">
      <span className="px">« {name.trim()} » n'est pas dans le catalogue</span>
      <select className="input small" aria-label="Rayon du nouvel article" value={section} onChange={(e) => setSection(e.target.value)}>
        {tops(state).map((top) => (
          <optgroup key={top.id} label={top.name}>
            <option value={top.id}>{top.name}</option>
            {subsOf(state, top.id).map((sub) => <option key={sub.id} value={sub.id}>{top.name} › {sub.name}</option>)}
          </optgroup>
        ))}
      </select>
      <div className="grid2">
        <button type="button" className="btn small primary" onClick={() => create(false)}>Ajouter au catalogue</button>
        <button type="button" className="btn small" onClick={() => create(true)}>Et sur la liste</button>
      </div>
    </section>
  );
}

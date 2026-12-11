import { type CSSProperties, type FormEvent, useEffect, useMemo, useState } from 'react';
import type { Aisle, AppState, Note, PersonId, ShopItem, Wish, WishKind } from '../engine/types';
import {
  AISLES, WISH_KINDS, addNote, addShopItems, addWish, clearBought, guessWishKind, inCart, markRead, pickWish, pruneTogether,
  removeNote, removeShopItem, removeWish, setWishDone, toggleBought, toggleHeart, toggleLike, unreadNotes, updateShopItem,
  updateWish, usualItems,
} from '../engine/together';
import { update } from '../store';
import { useMe } from '../sync/manager';
import { Avatar, Cats, namesOf, peopleOf, personOf } from './common';
import { BlinkCat, Icon } from './sprites';
import { playSound } from './sounds';

type Part = 'courses' | 'envies' | 'mots';

/** Titre de l'onglet selon le foyer. */
export const togetherLabel = (state: AppState): string =>
  state.home.kind === 'seul' || peopleOf(state).length === 1 ? 'Perso' : state.home.kind === 'couple' ? 'Nous' : 'Ensemble';

/** « à l'instant », « il y a 5 min », « hier à 18h10 », « le 3 déc. ». */
export function agoLabel(at: number, now: number): string {
  const min = Math.round((now - at) / 60_000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const d = new Date(at);
  const hm = `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`;
  const today = new Date(now);
  const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  if (sameDay(d, today)) return `à ${hm}`;
  const y = new Date(now - 86_400_000);
  if (sameDay(d, y)) return `hier à ${hm}`;
  return 'le ' + d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function Together({ state }: { state: AppState }) {
  const me = useMe();
  const solo = peopleOf(state).length === 1;
  const [part, setPart] = useState<Part>('courses');
  const unread = me ? unreadNotes(state, me).length : 0;

  // Range de temps en temps ce qui est trop vieux (achats, mots lus depuis longtemps)
  useEffect(() => {
    update((s) => pruneTogether(s, Date.now()));
  }, []);

  const parts: { id: Part; label: string }[] = [
    { id: 'courses', label: 'Courses' },
    { id: 'envies', label: 'Envies' },
    ...(solo ? [] : [{ id: 'mots' as Part, label: unread ? `Mots (${unread})` : 'Mots' }]),
  ];

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">{state.home.name}</span>
          <h1>{togetherLabel(state)}</h1>
        </div>
        <BlinkCat fur="calico" mood="ok" size={40} />
      </header>
      <div className={parts.length === 3 ? 'grid3' : 'grid2'} role="tablist" aria-label="Rubriques">
        {parts.map((p) => (
          <button type="button" role="tab" key={p.id} className={'pill tab' + (p.id === part ? ' on' : '')} aria-selected={p.id === part} onClick={() => setPart(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      {part === 'courses' ? <Shopping state={state} me={me} /> : null}
      {part === 'envies' ? <Wishes state={state} me={me} /> : null}
      {part === 'mots' ? <Notes state={state} me={me} /> : null}
    </div>
  );
}

/* ---------- Courses ---------- */

function Shopping({ state, me }: { state: AppState; me: PersonId | null }) {
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const now = Date.now();
  const open = state.shop.filter((x) => !x.doneAt);
  const cart = inCart(state, now);
  const usual = usualItems(state);
  const several = peopleOf(state).length > 1;
  const add = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    update((s) => addShopItems(s, text, me, Date.now()));
    setText('');
  };
  const byAisle = AISLES.map((a) => ({ ...a, items: open.filter((x) => x.aisle === a.id) })).filter((a) => a.items.length);

  return (
    <>
      <form className="addbar" onSubmit={add}>
        <input className="input grow" aria-label="Ajouter des articles" placeholder="Lait, 2 baguettes, croquettes..." value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
        <button type="submit" className="btn primary small" disabled={!text.trim()}>Ajouter</button>
      </form>

      {byAisle.length ? (
        byAisle.map((a) => (
          <section key={a.id} className="col tight">
            <h2 className="section-title">{a.label}</h2>
            {a.items.map((x) =>
              editing === x.id ? (
                <ShopEditor key={x.id} item={x} done={() => setEditing(null)} />
              ) : (
                <div key={x.id} className="row shoprow">
                  <button type="button" className="checkbtn" aria-label={'Acheté : ' + x.name} onClick={() => { playSound('grelot', false); update((s) => toggleBought(s, x.id, me, Date.now())); }}>
                    <span className="box" />
                  </button>
                  <button type="button" className="row-main" onClick={() => setEditing(x.id)}>
                    <span className="px row-name">{x.name}{x.qty ? <span className="qty"> {x.qty}</span> : null}</span>
                  </button>
                  {several && x.by ? <Avatar person={personOf(state, x.by)} size={22} /> : null}
                </div>
              ),
            )}
          </section>
        ))
      ) : (
        <div className="empty">
          <BlinkCat fur="gris" mood="sleep" size={56} />
          <span className="sub">La liste est vide. Ajoutez ce qui manque, un article ou plusieurs séparés par des virgules.</span>
        </div>
      )}

      {cart.length ? (
        <section className="col tight">
          <div className="spread">
            <h2 className="section-title">Dans le panier ({cart.length})</h2>
            <button type="button" className="linkbtn" onClick={() => update(clearBought)}>Vider le panier</button>
          </div>
          {cart.map((x) => (
            <div key={x.id} className="row shoprow bought">
              <button type="button" className="checkbtn" aria-label={'Remettre sur la liste : ' + x.name} onClick={() => update((s) => toggleBought(s, x.id, me, Date.now()))}>
                <span className="box on"><Icon name="paw" size={16} /></span>
              </button>
              <span className="px row-name done grow">{x.name}{x.qty ? ` ${x.qty}` : ''}</span>
              {several && x.doneBy ? <Avatar person={personOf(state, x.doneBy)} size={22} /> : null}
            </div>
          ))}
        </section>
      ) : null}

      {usual.length ? (
        <section className="col tight">
          <h2 className="section-title">Habituels</h2>
          <div className="chips">
            {usual.map((x) => (
              <button key={x.id} type="button" className="chip" onClick={() => update((s) => addShopItems(s, x.name, me, Date.now(), x.aisle))}>+ {x.name}</button>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

function ShopEditor({ item, done }: { item: ShopItem; done: () => void }) {
  const [name, setName] = useState(item.name);
  const [qty, setQty] = useState(item.qty ?? '');
  const [aisle, setAisle] = useState<Aisle>(item.aisle);
  return (
    <div className="card col">
      <div className="spread">
        <input className="input grow" aria-label="Article" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input qty-input" aria-label="Quantité" placeholder="Qté" value={qty} onChange={(e) => setQty(e.target.value)} />
      </div>
      <select className="input" aria-label="Rayon" value={aisle} onChange={(e) => setAisle(e.target.value as Aisle)}>
        {AISLES.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
      </select>
      <div className="grid3">
        <button type="button" className="btn small primary" onClick={() => { update((s) => updateShopItem(s, item.id, { name: name.trim() || item.name, qty: qty.trim() || undefined, aisle })); done(); }}>OK</button>
        <button type="button" className="btn small" onClick={done}>Annuler</button>
        <button type="button" className="btn small danger" onClick={() => { update((s) => removeShopItem(s, item.id)); done(); }}>Retirer</button>
      </div>
    </div>
  );
}

/* ---------- Envies et sorties ---------- */

function Wishes({ state, me }: { state: AppState; me: PersonId | null }) {
  const [text, setText] = useState('');
  const [kind, setKind] = useState<WishKind | null>(null);
  const [filter, setFilter] = useState<WishKind | null>(null);
  const [picked, setPicked] = useState<{ wish: Wish | null; key: number } | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const guessed = kind ?? (text.trim() ? guessWishKind(text) : null);
  const open = state.wishes.filter((w) => !w.doneAt && (!filter || w.kind === filter)).sort((a, b) => b.likes.length - a.likes.length || b.at - a.at);
  const doneList = state.wishes.filter((w) => w.doneAt).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const usedKinds = WISH_KINDS.filter((k) => state.wishes.some((w) => !w.doneAt && w.kind === k.id));
  const several = peopleOf(state).length > 1;
  const add = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    update((s) => addWish(s, text, me, Date.now(), guessed ?? undefined));
    setText('');
    setKind(null);
  };

  return (
    <>
      <form className="col tight" onSubmit={add}>
        <div className="addbar">
          <input className="input grow" aria-label="Nouvelle envie" placeholder="Expo au Mucem, resto libanais, week-end à Lyon..." value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
          <button type="submit" className="btn primary small" disabled={!text.trim()}>Ajouter</button>
        </div>
        {text.trim() ? (
          <div className="chips" role="group" aria-label="Genre">
            {WISH_KINDS.map((k) => (
              <button key={k.id} type="button" className={'chip' + (guessed === k.id ? ' on' : '')} aria-pressed={guessed === k.id} onClick={() => setKind(k.id)}>{k.label}</button>
            ))}
          </div>
        ) : null}
      </form>

      {state.wishes.some((w) => !w.doneAt) ? (
        <div className="col tight">
          <button type="button" className="btn dice" onClick={() => { playSound('mrrp', false); setPicked({ wish: pickWish(state, filter ? [filter] : null), key: Date.now() }); }}>
            Une idée au hasard{filter ? ` (${WISH_KINDS.find((k) => k.id === filter)?.label.toLowerCase()})` : ''}
          </button>
          {picked ? (
            <div className="card picked" key={picked.key}>
              <BlinkCat fur="roux" mood="ok" size={44} />
              <div className="col tight grow">
                <span className="sub">Et si on faisait...</span>
                <span className="px big">{picked.wish?.text ?? 'Rien dans cette catégorie.'}</span>
              </div>
              <button type="button" className="iconbtn" aria-label="Fermer" onClick={() => setPicked(null)}><Icon name="close" size={14} /></button>
            </div>
          ) : null}
        </div>
      ) : null}

      {usedKinds.length > 1 ? (
        <div className="chips" role="group" aria-label="Filtrer">
          <button type="button" className={'chip' + (!filter ? ' on' : '')} aria-pressed={!filter} onClick={() => setFilter(null)}>Toutes</button>
          {usedKinds.map((k) => (
            <button key={k.id} type="button" className={'chip' + (filter === k.id ? ' on' : '')} aria-pressed={filter === k.id} onClick={() => setFilter(k.id)}>{k.label}</button>
          ))}
        </div>
      ) : null}

      {open.length ? (
        <div className="col tight">
          {open.map((w) =>
            editing === w.id ? (
              <WishEditor key={w.id} wish={w} done={() => setEditing(null)} />
            ) : (
              <div key={w.id} className="row wishrow">
                <button type="button" className="checkbtn" aria-label={'Fait : ' + w.text} onClick={() => { playSound('clochette', false); update((s) => setWishDone(s, w.id, true, Date.now())); }}>
                  <span className="box" />
                </button>
                <button type="button" className="row-main col tight" onClick={() => setEditing(w.id)}>
                  <span className="px row-name">{w.text}</span>
                  <span className="sub">{WISH_KINDS.find((k) => k.id === w.kind)?.label}{several && w.by ? ` · idée de ${personOf(state, w.by).name}` : ''}</span>
                </button>
                {several ? (
                  <button
                    type="button"
                    className={'likebtn' + (me && w.likes.includes(me) ? ' on' : '')}
                    aria-pressed={!!me && w.likes.includes(me)}
                    aria-label={me && w.likes.includes(me) ? 'Retirer mon « moi aussi »' : 'Moi aussi'}
                    disabled={!me}
                    onClick={() => me && update((s) => toggleLike(s, w.id, me))}
                  >
                    <Icon name="heart" size={12} />
                    {w.likes.length ? <Cats state={state} ids={w.likes} size={18} /> : <span className="sub">Moi aussi</span>}
                  </button>
                ) : null}
              </div>
            ),
          )}
        </div>
      ) : (
        <div className="empty">
          <BlinkCat fur="siamois" mood="normal" size={56} />
          <span className="sub">{filter ? 'Rien dans cette catégorie pour le moment.' : 'Notez ici les sorties, restos, films et projets dont vous avez envie.'}</span>
        </div>
      )}

      {doneList.length ? (
        <section className="col tight">
          <button type="button" className="linkbtn" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Masquer' : 'Voir'} ce qu'on a déjà fait ({doneList.length})
          </button>
          {showDone
            ? doneList.map((w) => (
                <div key={w.id} className="row wishrow bought">
                  <button type="button" className="checkbtn" aria-label={'Pas encore fait : ' + w.text} onClick={() => update((s) => setWishDone(s, w.id, false, Date.now()))}>
                    <span className="box on"><Icon name="paw" size={16} /></span>
                  </button>
                  <span className="col tight grow">
                    <span className="px row-name done">{w.text}</span>
                    <span className="sub">{w.doneAt ? 'Fait ' + agoLabel(w.doneAt, Date.now()) : ''}</span>
                  </span>
                </div>
              ))
            : null}
        </section>
      ) : null}
    </>
  );
}

function WishEditor({ wish, done }: { wish: Wish; done: () => void }) {
  const [text, setText] = useState(wish.text);
  const [kind, setKind] = useState<WishKind>(wish.kind);
  return (
    <div className="card col">
      <input className="input" aria-label="Envie" value={text} onChange={(e) => setText(e.target.value)} />
      <div className="chips" role="group" aria-label="Genre">
        {WISH_KINDS.map((k) => (
          <button key={k.id} type="button" className={'chip' + (kind === k.id ? ' on' : '')} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>
        ))}
      </div>
      <div className="grid3">
        <button type="button" className="btn small primary" onClick={() => { update((s) => updateWish(s, wish.id, { text: text.trim() || wish.text, kind })); done(); }}>OK</button>
        <button type="button" className="btn small" onClick={done}>Annuler</button>
        <button type="button" className="btn small danger" onClick={() => { update((s) => removeWish(s, wish.id)); done(); }}>Supprimer</button>
      </div>
    </div>
  );
}

/* ---------- Petits mots ---------- */

const NOTE_TINTS = ['#ffe58a', '#ffc6d9', '#bfe8ff', '#c9f2c7', '#e3d1ff'];
const tintOf = (n: Note) => NOTE_TINTS[[...n.id].reduce((a, c) => a + c.charCodeAt(0), 0) % NOTE_TINTS.length];

/** Un petit mot en papier, avec le chat de qui l'a écrit. */
export function NoteCard({ state, note, me, onRead }: { state: AppState; note: Note; me: PersonId | null; onRead?: () => void }) {
  const from = personOf(state, note.from);
  const hearted = !!me && (note.hearts ?? []).includes(me);
  const mine = me === note.from;
  return (
    <div className="paper" style={{ '--paper': tintOf(note) } as CSSProperties}>
      <div className="paper-head">
        <Avatar person={from} size={30} />
        <span className="col tight grow">
          <span className="px">{from.name}{note.to ? ` à ${personOf(state, note.to).name}` : ''}</span>
          <span className="paper-time">{agoLabel(note.at, Date.now())}</span>
        </span>
        {(note.hearts ?? []).length ? <span className="paper-hearts" aria-label={'Un cœur de ' + namesOf(state, note.hearts ?? [])}><Icon name="heart" size={12} /> <Cats state={state} ids={note.hearts ?? []} size={16} /></span> : null}
      </div>
      <p className="paper-text">{note.text}</p>
      <div className="paper-actions">
        {!mine && me ? (
          <button type="button" className={'likebtn' + (hearted ? ' on' : '')} aria-pressed={hearted} onClick={() => { if (!hearted) playSound('ronron', false); update((s) => toggleHeart(s, note.id, me)); onRead?.(); }}>
            <Icon name="heart" size={12} /> {hearted ? 'Cœur envoyé' : 'Un cœur'}
          </button>
        ) : null}
        {onRead && me ? <button type="button" className="linkbtn" onClick={() => { update((s) => markRead(s, note.id, me)); onRead(); }}>Lu</button> : null}
        {mine ? <button type="button" className="linkbtn" onClick={() => update((s) => removeNote(s, note.id))}>Effacer</button> : null}
      </div>
    </div>
  );
}

function Notes({ state, me }: { state: AppState; me: PersonId | null }) {
  const others = peopleOf(state).filter((p) => p.id !== me);
  const [text, setText] = useState('');
  const [to, setTo] = useState<string>(others.length === 1 ? others[0].id : '');
  const list = useMemo(() => [...state.notes].sort((a, b) => b.at - a.at).slice(0, 40), [state.notes]);
  // Ouvrir les mots, c'est les lire
  useEffect(() => {
    if (!me) return;
    const unread = unreadNotes(state, me);
    if (unread.length) update((s) => unread.reduce((acc, n) => markRead(acc, n.id, me), s));
  }, [me, state]);

  if (!me) return <p className="note">Choisissez d'abord qui utilise cet appareil (Réglages), pour signer vos mots.</p>;
  const send = (e?: FormEvent) => {
    e?.preventDefault();
    if (!text.trim()) return;
    playSound('miaou', false);
    update((s) => addNote(s, me, to || null, text, Date.now()));
    setText('');
  };
  return (
    <>
      <form className="card col" onSubmit={send}>
        <textarea className="input notes-input" aria-label="Petit mot" rows={3} maxLength={500} placeholder="Un mot doux, un rappel, un merci..." value={text} onChange={(e) => setText(e.target.value)} />
        <div className="spread">
          {others.length > 1 ? (
            <select className="input small grow" aria-label="Pour" value={to} onChange={(e) => setTo(e.target.value)}>
              <option value="">Pour tout le monde</option>
              {others.map((p) => <option key={p.id} value={p.id}>Pour {p.name}</option>)}
            </select>
          ) : (
            <span className="sub grow">{others.length ? `Pour ${others[0].name}` : ''}</span>
          )}
          <button type="submit" className="btn primary small" disabled={!text.trim()}>Laisser le mot</button>
        </div>
      </form>
      {list.length ? (
        <div className="col">
          {list.map((n) => <NoteCard key={n.id} state={state} note={n} me={me} />)}
        </div>
      ) : (
        <div className="empty">
          <BlinkCat fur="blanc" mood="ok" size={56} />
          <span className="sub">Les mots laissés ici s'affichent sur l'écran Aujourd'hui de la personne, jusqu'à ce qu'elle les lise.</span>
        </div>
      )}
    </>
  );
}

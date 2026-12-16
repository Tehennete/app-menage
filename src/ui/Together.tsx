import { type CSSProperties, type FormEvent, useEffect, useMemo, useState } from 'react';
import type { AppState, ISODate, Note, PersonId, Wish, WishKind } from '../engine/types';
import {
  WISH_KINDS, addNote, addWish, guessWishKind, markRead, noteReaders, noteWaiting, pickWish, pruneTogether, removeNote, removeWish, setWishDone, toggleHeart,
  toggleLike, unreadNotes, updateWish,
} from '../engine/together';
import { update } from '../store';
import { useMe, useSyncStatus } from '../sync/manager';
import { AnimalAvatar, Avatar, Cats, HeadCat, type Modal, namesOf, peopleOf, personOf, useWide } from './common';
import { activityStatus, dueText, formatWeight, reminderLabel, reminders, speciesLabel, weightTrend } from '../engine/health';
import { ageLabel } from '../engine/engine';
import { BlinkCat, Icon } from './sprites';
import { playSound } from './sounds';

type Part = 'animaux' | 'envies' | 'mots';

/** Titre de l'onglet selon le foyer. */
export const togetherLabel = (_state: AppState): string => 'Foyer';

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

export function Together({ state, today, open }: { state: AppState; today: ISODate; open: (m: Modal) => void }) {
  const me = useMe();
  const solo = peopleOf(state).length === 1;
  const [part, setPart] = useState<Part>(state.animals.length ? 'animaux' : 'envies');
  const unread = me ? unreadNotes(state, me).length : 0;

  // Range de temps en temps ce qui est trop vieux (achats, mots lus depuis longtemps)
  useEffect(() => {
    update((s) => pruneTogether(s, Date.now()));
  }, []);

  const wide = useWide();
  const parts: { id: Part; label: string }[] = [
    { id: 'animaux', label: 'Animaux' },
    { id: 'envies', label: 'Envies' },
    ...(solo ? [] : [{ id: 'mots' as Part, label: unread ? `Mots (${unread})` : 'Mots' }]),
  ];

  return (
    <div className="screen">
      <header className="head">
        <div className="head-text">
          <span className="sub">{state.home.name}</span>
          <h1>Le foyer</h1>
        </div>
        <HeadCat state={state} fur="calico" open={open} index={0} tab="foyer" />
      </header>
      {wide ? (
        // Grand écran : toutes les rubriques côte à côte
        <div className={'wide' + parts.length}>
          {parts.map((p) => (
            <section key={p.id} className="col" aria-label={p.label}>
              <h2 className="paw-title">{p.label}</h2>
              {p.id === 'animaux' ? <AnimalsPart state={state} today={today} open={open} /> : null}
              {p.id === 'envies' ? <Wishes state={state} me={me} /> : null}
              {p.id === 'mots' ? <Notes state={state} me={me} /> : null}
            </section>
          ))}
        </div>
      ) : null}
      {!wide && parts.length > 1 ? (
      <div className={parts.length === 3 ? 'grid3' : 'grid2'} role="tablist" aria-label="Rubriques">
        {parts.map((p) => (
          <button type="button" role="tab" key={p.id} className={'pill tab' + (p.id === part ? ' on' : '')} aria-selected={p.id === part} onClick={() => setPart(p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      ) : null}
      {!wide && part === 'animaux' ? <AnimalsPart state={state} today={today} open={open} /> : null}
      {!wide && part === 'envies' ? <Wishes state={state} me={me} /> : null}
      {!wide && part === 'mots' ? <Notes state={state} me={me} /> : null}
    </div>
  );
}

/* ---------- Les animaux du foyer ---------- */

function AnimalsPart({ state, today, open }: { state: AppState; today: ISODate; open: (m: Modal) => void }) {
  return (
    <div className="col">
      {state.animals.map((a) => {
        const rem = reminders(state, today, a.id)[0];
        const acts = activityStatus(state, a, today).filter((x) => x.days !== null && x.days <= 0);
        const w = weightTrend(state, a.id);
        const age = a.born ? ageLabel(a.born, today) : '';
        return (
          <button key={a.id} type="button" className="card petcard" onClick={() => open({ kind: 'animal', id: a.id })}>
            <AnimalAvatar animal={a} size={56} />
            <span className="col tight grow">
              <span className="px big">{a.name}</span>
              <span className="sub">{[speciesLabel(a.species), age, w ? formatWeight(w.last) : ''].filter(Boolean).join(' · ')}</span>
              {acts.length ? <span className="sub due">À faire : {acts.map((x) => x.activity.name.toLowerCase()).join(', ')}</span> : null}
              {rem && rem.days <= 14 ? <span className={'sub ' + (rem.days <= 0 ? 'due' : 'soon')}>{reminderLabel(rem.entry)} : {dueText(rem.days)}</span> : null}
            </span>
          </button>
        );
      })}
      <button type="button" className="btn" onClick={() => open({ kind: 'animal', id: null })}>+ Ajouter un animal</button>
      {state.animals.length ? <span className="hint">Touchez un animal pour ouvrir sa fiche.</span> : <span className="hint">Chat, chien, lapin, hamster, oiseau, tortue... Ajoutez vos animaux pour suivre leurs soins, leur santé et les voir vivre dans l'appartement.</span>}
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

/**
 * Un petit mot : un papier de couleur punaisé, le coin corné, avec le chat de qui l'a écrit.
 * Sur les siens, on lit si l'autre l'a déjà vu.
 */
export function NoteCard({ state, note, me, onRead, kept }: { state: AppState; note: Note; me: PersonId | null; onRead?: () => void; kept?: boolean }) {
  const from = personOf(state, note.from);
  const hearted = !!me && (note.hearts ?? []).includes(me);
  const mine = me === note.from;
  const readers = noteReaders(state, note);
  const waiting = noteWaiting(state, note);
  const seen = readers.filter((p) => !waiting.includes(p));
  const status = !mine || !readers.length
    ? ''
    : !waiting.length
      ? `Lu par ${readers.length > 1 ? 'tout le monde' : namesOf(state, readers)}`
      : seen.length
        ? `Lu par ${namesOf(state, seen)}, pas encore par ${namesOf(state, waiting)}`
        : `Pas encore lu par ${namesOf(state, waiting)}`;
  return (
    <div className={'paper' + (kept ? ' kept' : '')} style={{ '--paper': tintOf(note) } as CSSProperties}>
      <span className="paper-pin" aria-hidden="true" />
      <div className="paper-sheet">
        <div className="paper-head">
          <Avatar person={from} size={30} />
          <span className="col tight grow">
            <span className="px">{mine ? 'Vous' : from.name}{note.to && note.to !== me ? ` à ${personOf(state, note.to).name}` : ''}</span>
            <span className="paper-time">{agoLabel(note.at, Date.now())}{kept ? ', lu' : ''}</span>
          </span>
          {(note.hearts ?? []).length ? <span className="paper-hearts" aria-label={'Un cœur de ' + namesOf(state, note.hearts ?? [])}><Icon name="heart" size={12} /> <Cats state={state} ids={note.hearts ?? []} size={16} /></span> : null}
          {/* Un mot gardé jusqu'au soir tient en peu de place : le cœur, s'il n'est pas encore donné, monte dans l'en-tête */}
          {kept && me && !hearted ? (
            <button type="button" className="likebtn mini" aria-label="Un cœur" title="Un cœur" onClick={() => { playSound('ronron', false); update((s) => toggleHeart(s, note.id, me)); }}>
              <Icon name="heart" size={12} />
            </button>
          ) : null}
        </div>
        <p className={'paper-text' + (mine || kept ? ' own' : '')}>{note.text}</p>
        {kept ? null : (
          <div className="paper-actions">
            {status ? <span className={'paper-status grow' + (waiting.length ? '' : ' seen')}>{waiting.length ? null : <Icon name="check" size={12} />}{status}</span> : null}
            {!mine && me ? (
              <button type="button" className={'likebtn' + (hearted ? ' on' : '')} aria-pressed={hearted} onClick={() => { if (!hearted) playSound('ronron', false); update((s) => toggleHeart(s, note.id, me)); onRead?.(); }}>
                <Icon name="heart" size={12} /> {hearted ? 'Cœur envoyé' : 'Un cœur'}
              </button>
            ) : null}
            {onRead && me && !mine ? <button type="button" className="linkbtn" onClick={() => { update((s) => markRead(s, note.id, me)); onRead(); }}>Lu</button> : null}
            {mine ? <button type="button" className="linkbtn" onClick={() => update((s) => removeNote(s, note.id))}>Effacer</button> : null}
          </div>
        )}
      </div>
    </div>
  );
}

function Notes({ state, me }: { state: AppState; me: PersonId | null }) {
  const online = !!useSyncStatus().current;
  const others = peopleOf(state).filter((p) => p.id !== me);
  const [text, setText] = useState('');
  const [picked, setTo] = useState<string>('');
  // À deux, le mot est pour l'autre ; le choix ne vaut que s'il désigne encore quelqu'un d'autre que soi
  const to = others.length === 1 ? others[0].id : others.some((p) => p.id === picked) ? picked : '';
  const list = useMemo(() => [...state.notes].sort((a, b) => b.at - a.at).slice(0, 40), [state.notes]);
  // Ouvrir les mots, c'est les lire
  useEffect(() => {
    if (!me) return;
    const unread = unreadNotes(state, me);
    if (unread.length) update((s) => unread.reduce((acc, n) => markRead(acc, n.id, me), s));
  }, [me, state]);

  if (!me) return <p className="note">Choisissez d'abord qui utilise cet appareil (Réglages), pour signer vos mots.</p>;
  // Qui sera prévenu par une notification, et qui trouvera le mot en ouvrant l'app (foyer en ligne seulement)
  const readers = to ? others.filter((p) => p.id === to) : others;
  const warned = readers.filter((p) => (p.pushDevices ?? []).length > 0).map((p) => p.id);
  const unwarned = readers.filter((p) => !(p.pushDevices ?? []).length).map((p) => p.id);
  const delivery = !online || !readers.length
    ? ''
    : [
        warned.length ? `Une notification préviendra ${namesOf(state, warned)}.` : '',
        unwarned.length ? `${namesOf(state, unwarned)} ${unwarned.length > 1 ? "n'ont" : "n'a"} pas activé les notifications : le mot ${unwarned.length > 1 ? 'les' : "l'"}attendra dans l'app.` : '',
      ].filter(Boolean).join(' ');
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
        {delivery ? <span className="sub" role="status">{delivery}</span> : null}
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

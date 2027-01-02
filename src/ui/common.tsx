import { HeadBadgeArt, useHeadBadge } from './headBadge';
import { type MouseEvent as RMouseEvent, type PointerEvent as RPointerEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Animal, AppState, Coat, Level, Person, PersonId } from '../engine/types';
import { HARDNESS_NAMES } from '../engine/engine';
import { BlinkCat, Cat, Icon, type Mood, furColor } from './sprites';

import { seasonDef, useSeason } from './season';
import { useToday } from '../store';

export const LEVEL_COLOR: Record<Level, string> = { ok: 'var(--ok)', todo: 'var(--todo)', urgent: 'var(--urgent)' };
export const LEVEL_LABEL: Record<Level, string> = { ok: 'Fait', todo: 'À faire', urgent: 'Urgent' };

/** Partager à égalité : « 50/50 » à deux, « parts égales » à plus. */
export const evenLabel = (n: number): string => (n === 2 ? '50/50' : 'Parts égales');
export const evenText = (n: number): string => (n === 2 ? '50/50' : 'à parts égales');
export const personOf = (state: AppState, id: PersonId): Person => state.people.find((p) => p.id === id) ?? state.people[0];

/** Arrondi d'affichage des points (les tâches faites à deux donnent des demi-points). */
export const pts = (n: number): string => String(Math.round(n));

export type Modal =
  | { kind: 'task'; id: string }
  /** Cocher une tâche pour un autre jour (hier, avant-hier…) */
  | { kind: 'when'; id: string }
  /** Le temps d'une tâche : lancer un chrono, ou dire combien de temps elle a pris */
  | { kind: 'time'; id: string }
  | { kind: 'edit'; id: string | null; roomId?: string | null }
  | { kind: 'oneoff' }
  /** Ajouter à aujourd'hui des tâches du foyer qui n'y sont pas */
  | { kind: 'add' }
  /** Repartir à neuf : garder l'essentiel du retard, replanifier le reste */
  | { kind: 'fresh' }
  /** Les vacances de tout le foyer qui couvrent cette date : qui reste, qui passe, la liste à envoyer */
  | { kind: 'vacances'; date: string }
  | { kind: 'settings'; tab?: SettingsTab }
  | { kind: 'newHome' }
  | { kind: 'animal'; id: string | null }
  | { kind: 'expense'; id: string | null; type: 'depense' | 'remboursement'; fromCart?: boolean }
  | { kind: 'tags'; fromSettings?: boolean }
  | { kind: 'tricount'; fromSettings?: boolean }
  | { kind: 'incomes'; fromSettings?: boolean }
  | { kind: 'recurring'; id: string | null; fromSettings?: boolean };

export type SettingsTab = 'moi' | 'foyer' | 'menage' | 'courses' | 'finances' | 'notifs';

/*
 * Garde de sortie : un formulaire avec des modifications non enregistrées s'inscrit ici.
 * Fermer une fenêtre (croix, fond, Échap, bouton « retour » du téléphone) le consulte d'abord :
 * il demande alors s'il faut enregistrer, puis lance `proceed` (la fermeture).
 */
type Guard = (proceed: () => void) => boolean;
const guards: Guard[] = [];
/** Fermer, sauf si un formulaire retient la sortie (il s'en charge alors après sa question). */
export function requestLeave(proceed: () => void): boolean {
  for (let i = guards.length - 1; i >= 0; i--) if (guards[i](proceed)) return true;
  proceed();
  return false;
}
/** Sans fermer : un formulaire retient-il la sortie ? (il pose alors sa question) */
export const leaveBlocked = (proceed: () => void): boolean => guards.slice().reverse().some((g) => g(proceed));

/**
 * Pour un formulaire : `dirty` dit s'il y a des modifications, `save` les enregistre (sans fermer).
 * Renvoie la question à afficher, et `release()` à appeler quand on enregistre ou quitte soi-même.
 */
export function useLeave(dirty: boolean, save: () => void, opts: { what?: string; canSave?: boolean } = {}) {
  const [pending, setPending] = useState<null | (() => void)>(null);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const released = useRef(false);
  useEffect(() => {
    const guard: Guard = (proceed) => {
      if (released.current || !dirtyRef.current) return false;
      setPending(() => proceed);
      return true;
    };
    guards.push(guard);
    return () => {
      const i = guards.indexOf(guard);
      if (i >= 0) guards.splice(i, 1);
    };
  }, []);
  const release = () => {
    released.current = true;
  };
  const prompt = pending ? (
    <LeaveAsk
      what={opts.what ?? 'Vous avez fait des modifications sans les enregistrer.'}
      canSave={opts.canSave ?? true}
      onSave={() => { release(); setPending(null); save(); pending(); }}
      onDiscard={() => { release(); setPending(null); pending(); }}
      onStay={() => setPending(null)}
    />
  ) : null;
  return { prompt, release, dirty };
}

function LeaveAsk({ what, canSave, onSave, onDiscard, onStay }: { what: string; canSave: boolean; onSave: () => void; onDiscard: () => void; onStay: () => void }) {
  return (
    <div className="leaveask" role="alertdialog" aria-modal="true" aria-label="Modifications non enregistrées" onClick={(e) => { e.stopPropagation(); onStay(); }}>
      <div className="card col leaveask-box" onClick={(e) => e.stopPropagation()}>
        <span className="px">Enregistrer les modifications ?</span>
        <span className="sub">{what}</span>
        {canSave ? null : <span className="note warn">Il manque encore quelque chose pour pouvoir enregistrer.</span>}
        <button type="button" className="btn primary" disabled={!canSave} onClick={onSave}>Enregistrer</button>
        <button type="button" className="btn" onClick={onDiscard}>Ne pas enregistrer</button>
        <button type="button" className="linkbtn" onClick={onStay}>Continuer à modifier</button>
      </div>
    </div>
  );
}

export function Bar({ pct, color, height = 12, paw = false }: { pct: number; color: string; height?: number; paw?: boolean }) {
  const w = Math.max(0, Math.min(100, pct));
  const bar = (
    <div className="bar" style={{ height }}>
      <div style={{ height, width: w + '%', background: color }} />
    </div>
  );
  if (!paw) return bar;
  // Une petite patte au bout de la barre
  return (
    <div className="pawbar">
      {bar}
      {w > 0 ? <span className="paw-tip" style={{ left: `clamp(7px, ${w}%, calc(100% - 7px))` }} /> : null}
    </div>
  );
}

/** Avatar d'une personne : son chat, ou sa photo pixelisée si elle en a mis une. */
export function Avatar({ person, size = 24, mood, label }: { person: Person; size?: number; mood?: Mood; label?: string }) {
  if (person.photo) {
    const h = Math.round((size * 16) / 24);
    return (
      <span className="photo-avatar" style={{ width: size, height: h }}>
        <img src={person.photo} alt={label ?? ''} width={h} height={h} />
      </span>
    );
  }
  return <Cat fur={person.fur} acc={person.acc} mood={mood} size={size} label={label} />;
}

/** Un animal du foyer : sa photo en pixels, ou son dessin (chat ou chien). */
/**
 * Le chat en haut à droite de chaque page : un bouton vers les réglages, accessible partout.
 * Si le foyer a des animaux, c'est l'un d'eux (un différent selon la page).
 */
export function HeadCat({ state, fur = 'gris', open, index = 0, tab }: { state?: AppState; fur?: Coat; open: (m: Modal) => void; index?: number; tab?: SettingsTab }) {
  const mine = state?.animals.length ? state.animals[index % state.animals.length] : null;
  // Pendant un thème de saison, le chat du haut de page met l'accessoire de la saison
  const season = useSeason(useToday());
  const hat = season ? seasonDef(season).hat : null;
  const pet = mine && hat ? { ...mine, acc: hat } : mine;
  const badge = useHeadBadge();
  return (
    <button type="button" className={'headcat ' + badge} aria-label="Réglages" title="Réglages" onClick={() => open({ kind: 'settings', tab })}>
      <span className="headcat-art">
        {pet ? <AnimalAvatar animal={pet} size={40} blink /> : <BlinkCat fur={fur} mood="ok" size={40} acc={hat ?? undefined} />}
        <HeadBadgeArt badge={badge} size={40} />
      </span>
    </button>
  );
}

export function AnimalAvatar({ animal, size = 24, mood, label, blink = false }: { animal: Animal; size?: number; mood?: Mood; label?: string; blink?: boolean }) {
  if (animal.photo) {
    const h = Math.round((size * 16) / 24);
    return (
      <span className="photo-avatar" style={{ width: size, height: h }}>
        <img src={animal.photo} alt={label ?? ''} width={h} height={h} />
      </span>
    );
  }
  const C = blink ? BlinkCat : Cat;
  return <C species={animal.species} fur={animal.fur} acc={animal.acc} mood={mood} size={size} label={label} />;
}

export function Cats({ state, ids, size = 24 }: { state: AppState; ids: PersonId[]; size?: number }) {
  return (
    <span className="cats">
      {ids.map((id) => {
        const p = personOf(state, id);
        return <Avatar key={id} person={p} size={size} label={p.name} />;
      })}
    </span>
  );
}

export function Stepper({ value, onChange, step = 5, min = 0, max = 999, label, color }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; label: string; color?: string;
}) {
  return (
    <div className="stepper">
      <button type="button" className="sq" aria-label="Moins" onClick={() => onChange(Math.max(min, value - step))}>-</button>
      <span className="px stepper-value" style={color ? { color } : undefined}>{label}</span>
      <button type="button" className="sq" aria-label="Plus" onClick={() => onChange(Math.min(max, value + step))}>+</button>
    </div>
  );
}

export function HardnessPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="pills5" role="group" aria-label="Pénibilité">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={'pill' + (n === value ? ' on' : '')}
          aria-pressed={n === value}
          aria-label={`Pénibilité ${n} : ${HARDNESS_NAMES[n - 1]}`}
          onClick={() => onChange(n)}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

export function Choice<T extends string>({ value, options, onChange, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" className={'pill' + (o.value === value ? ' on' : '')} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Boutons "Fait par ..." : chacune des deux personnes, ou les deux. */
/** Personnes qui participent encore à la répartition. */
export const peopleOf = (state: AppState): Person[] => state.people.filter((p) => !p.left);

/** Liste de prénoms lisible : « Alice », « Alice et Bruno », « Alice, Bruno et Chloé ». */
export const namesOf = (state: AppState, ids: PersonId[]): string => {
  const names = ids.map((id) => personOf(state, id).name);
  return names.length <= 1 ? names.join('') : names.slice(0, -1).join(', ') + ' et ' + names[names.length - 1];
};

/** Boutons « Fait par » : chaque personne, ou plusieurs ensemble. */
export function WhoButtons({ state, onPick }: { state: AppState; onPick: (by: PersonId[]) => void }) {
  const people = peopleOf(state);
  const [multi, setMulti] = useState(false);
  const [picked, setPicked] = useState<PersonId[]>([]);
  if (people.length === 1) {
    return (
      <div className="who">
        <button type="button" className="btn" onClick={() => onPick([people[0].id])}>
          <Avatar person={people[0]} size={24} />
          <span>C'est fait</span>
        </button>
      </div>
    );
  }
  if (multi) {
    const toggle = (id: PersonId) => setPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
    return (
      <div className="col">
        <div className="who">
          {people.map((p) => (
            <button key={p.id} type="button" className={'btn' + (picked.includes(p.id) ? ' picked' : '')} aria-pressed={picked.includes(p.id)} onClick={() => toggle(p.id)}>
              <Avatar person={p} size={24} />
              <span style={{ color: furColor(p.fur) }}>{p.name}</span>
            </button>
          ))}
        </div>
        <div className="grid2">
          <button type="button" className="btn primary" disabled={picked.length < 2} onClick={() => onPick(picked)}>Valider ({picked.length})</button>
          <button type="button" className="btn" onClick={() => setMulti(false)}>Annuler</button>
        </div>
      </div>
    );
  }
  return (
    <div className="who">
      {people.map((p) => (
        <button key={p.id} type="button" className="btn" onClick={() => onPick([p.id])}>
          <Avatar person={p} size={24} />
          <span style={{ color: furColor(p.fur) }}>{p.name}</span>
        </button>
      ))}
      {people.length === 2 ? (
        <button type="button" className="btn" onClick={() => onPick(people.map((p) => p.id))}>
          <Cats state={state} ids={people.map((p) => p.id)} size={20} />
          <span>À deux</span>
        </button>
      ) : (
        <button type="button" className="btn" onClick={() => { setPicked([]); setMulti(true); }}>
          <Cats state={state} ids={people.slice(0, 3).map((p) => p.id)} size={18} />
          <span>À plusieurs</span>
        </button>
      )}
    </div>
  );
}

export function Sheet({ title, onClose: rawClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  // Un formulaire de la fenêtre peut retenir la fermeture pour proposer d'enregistrer
  const onClose = () => requestLeave(rawClose);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.leaveask')) requestLeave(rawClose);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rawClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 className="sheet-title">{title}</h2>
          <button type="button" className="sq" aria-label="Fermer" onClick={onClose}><Icon name="close" size={14} /></button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

export const formatClock = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const pad = (n: number) => (n < 10 ? '0' + n : '' + n);
  return pad(Math.floor(s / 60)) + ':' + pad(s % 60);
};

export const chronoMinutes = (startedAt: number, now: number): number => Math.max(1, Math.round((now - startedAt) / 60000));

/** "08:00" devient "8h00". */
export const formatTime = (t: string): string => t.replace(/^0/, '').replace(':', 'h');

/** L'heure locale « HH:MM » d'un instant. */
export const clockOf = (at: number): string => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

const ADD = '__ajouter__';

/**
 * Menu déroulant avec les options existantes, et en bas « + Ajouter ... ».
 * Choisir l'ajout ouvre un champ ; `onAdd` crée l'élément et renvoie la valeur à sélectionner.
 */
export function PickOrAdd({ value, options, onChange, onAdd, addLabel, placeholder, label }: {
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  onAdd: (name: string) => string | null;
  addLabel: string;
  placeholder: string;
  label: string;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const confirm = () => {
    const v = name.trim() ? onAdd(name.trim()) : null;
    if (v !== null) onChange(v);
    setAdding(false);
    setName('');
  };
  if (adding) {
    return (
      <div className="roomedit">
        <input
          className="input"
          aria-label={label}
          autoFocus
          placeholder={placeholder}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') { e.preventDefault(); confirm(); }
            if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); }
          }}
        />
        <button type="button" className="sq" aria-label="Ajouter" onClick={confirm}>+</button>
        <button type="button" className="sq" aria-label="Annuler l'ajout" onClick={() => setAdding(false)}><Icon name="close" size={12} /></button>
      </div>
    );
  }
  return (
    <select className="input" aria-label={label} value={value} onChange={(e) => (e.target.value === ADD ? setAdding(true) : onChange(e.target.value))}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      <option value={ADD}>{addLabel}</option>
    </select>
  );
}

/* ---------- Grand écran ---------- */

/** Largeur à partir de laquelle l'app passe en mise en page « ordinateur » (deux colonnes). */
export const WIDE_QUERY = '(min-width: 1100px)';
const wideSubscribe = (cb: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const m = window.matchMedia(WIDE_QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
const wideNow = () => (typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(WIDE_QUERY).matches);
/** Vrai sur un grand écran (ordinateur, tablette à l'horizontale). */
export const useWide = (): boolean => useSyncExternalStore(wideSubscribe, wideNow, () => false);

/**
 * Appui long (un peu plus d'une demi-seconde) : sur téléphone comme à la souris.
 * Le clic qui suit un appui long est ignoré ; un doigt qui glisse (défilement) annule.
 */
export function useLongPress(onLong: () => void, onClick?: () => void, delay = 550) {
  const timer = useRef<number | null>(null);
  const fired = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  return {
    onPointerDown: (e: RPointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      cancel();
      timer.current = window.setTimeout(() => {
        fired.current = true;
        timer.current = null;
        navigator.vibrate?.(15);
        // Le « clic » qui suit le relâchement du doigt ne doit rien toucher (ni ce qu'on vient d'ouvrir)
        const swallow = (ev: Event) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        const stop = () => document.removeEventListener('click', swallow, true);
        document.addEventListener('click', swallow, { capture: true, once: true });
        // Ce clic suit le relâchement de très près : passé ce délai, les clics comptent de nouveau
        document.addEventListener('pointerup', () => window.setTimeout(stop, 100), { capture: true, once: true });
        window.setTimeout(stop, 2000);
        onLong();
      }, delay);
    },
    onPointerMove: (e: RPointerEvent) => {
      if (start.current && Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: RMouseEvent) => e.preventDefault(),
    onClick: () => {
      if (fired.current) {
        fired.current = false;
        return;
      }
      onClick?.();
    },
  };
}

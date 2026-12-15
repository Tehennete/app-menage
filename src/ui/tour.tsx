/*
 * La visite guidée : au premier lancement (après la création du foyer ou l'arrivée dans un foyer),
 * le chat de la maison montre l'essentiel, page par page. Peu de texte, un trou de lumière sur
 * l'élément dont on parle, et l'app derrière qui change vraiment de page.
 * Elle se relance depuis Réglages › Moi.
 */
import { type CSSProperties, type KeyboardEvent as RKeyboardEvent, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { AppState } from '../engine/types';
import { AnimalAvatar } from './common';
import { BlinkCat, Icon } from './sprites';

/* ---------- Faut-il la montrer ? (par appareil) ---------- */

const KEY = 'menage.tour';
type Flag = 'todo' | 'done' | null;

function readFlag(): Flag {
  try {
    const v = localStorage.getItem(KEY);
    return v === 'todo' || v === 'done' ? v : null;
  } catch {
    return 'done';
  }
}
function writeFlag(v: 'todo' | 'done') {
  try {
    localStorage.setItem(KEY, v);
  } catch {
    /* stockage indisponible : pas de visite automatique */
  }
}

let requested = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

/**
 * À appeler une fois au démarrage. Un appareil qui a déjà un foyer n'a pas besoin de la visite ;
 * un appareil tout neuf la verra dès que son foyer sera prêt.
 */
export function initTour(ready: boolean) {
  if (readFlag() === null) writeFlag(ready ? 'done' : 'todo');
}

/** Relancer la visite (Réglages › Moi). */
export function requestTour() {
  requested = true;
  emit();
}

function endTour() {
  requested = false;
  writeFlag('done');
  emit();
}

const wanted = () => requested || readFlag() === 'todo';

/** La visite doit-elle s'afficher ? */
export function useTourWanted(): boolean {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    wanted,
    () => false,
  );
}

/* ---------- Les étapes ---------- */

type Tab = 'menage' | 'courses' | 'finances' | 'nous' | 'bilan';
type Sub = 'today' | 'rooms' | 'week';

interface Step {
  id: string;
  /** La page à afficher derrière. */
  at?: { tab: Tab; sub?: Sub };
  /** L'élément à éclairer : le premier sélecteur qui existe. Sans cible, la bulle est au milieu. */
  target?: string[];
  title: string;
  text: string;
  /** Le bouton de la page (menu) ou de l'onglet (en haut de Ménage) rallumé par-dessus l'ombre. */
  mark?: 'nav' | 'sub';
  /** Une petite patte qui montre le geste. */
  anim?: 'tap' | 'swipe';
  /** Le chat est en grand (début et fin). */
  big?: boolean;
}

function stepsFor(state: AppState, touch: boolean): Step[] {
  const pet = state.animals[0];
  const solo = state.people.length <= 1;
  const steps: (Step | null)[] = [
    {
      id: 'bonjour',
      big: true,
      title: 'Bienvenue !',
      text: `${pet ? `Moi c'est ${pet.name}, votre guide.` : 'Je suis le chat de la maison, et votre guide.'} Visite express : plus courte qu'un essorage.`,
    },
    {
      id: 'jour',
      mark: 'sub',
      at: { tab: 'menage', sub: 'today' },
      target: ['main .checkbtn', 'main h2.paw-title', 'main h1'],
      anim: 'tap',
      title: "Aujourd'hui",
      text: 'Les tâches du jour. Un toucher sur la case : c\'est fait. Appui long : « c\'était hier » (on ne juge pas).',
    },
    {
      id: 'pieces',
      mark: 'sub',
      at: { tab: 'menage', sub: 'rooms' },
      target: ['main .apartment', 'main .overall', 'main h1'],
      title: 'Pièces',
      text: 'Chaque pièce se salit avec le temps. Comme en vrai, mais en plus mignon.',
    },
    {
      id: 'semaine',
      mark: 'sub',
      at: { tab: 'menage', sub: 'week' },
      target: ['main .page .screen > section.card', 'main .screen > section.card', 'main h1'],
      title: 'Semaine',
      text: solo ? 'Votre semaine, jour par jour. Personne à qui refiler la vaisselle, désolé.' : 'Qui fait quoi, jour par jour. Idéal pour négocier la vaisselle.',
    },
    touch
      ? {
          id: 'glisser',
          anim: 'swipe',
          title: 'Tout glisse',
          text: "Balayez l'écran : en haut pour changer d'onglet, en bas pour changer de page.",
        }
      : null,
    {
      id: 'courses',
      mark: 'nav',
      at: { tab: 'courses' },
      target: ['main .addbar', 'main h1'],
      title: 'Courses',
      text: 'Tapez « lait, œufs » : c\'est sur la liste. Le catalogue retient vos habitudes (oui, même le chocolat).',
    },
    {
      id: 'finances',
      mark: 'nav',
      at: { tab: 'finances' },
      target: ['main .btn.primary', 'main h1'],
      title: 'Finances',
      text: solo ? "Notez vos dépenses. L'app compte, vous respirez." : "Notez qui a payé quoi. L'app fait les comptes, sans rancune.",
    },
    {
      id: 'foyer',
      mark: 'nav',
      at: { tab: 'nous' },
      target: ['main [role="tablist"]', 'main h1'],
      title: 'Foyer',
      text: 'Animaux, envies et petits mots. Plus efficace qu\'un post-it sur le frigo.',
    },
    {
      id: 'bilan',
      mark: 'nav',
      at: { tab: 'bilan' },
      target: ['main [role="tablist"]', 'main h1'],
      title: 'Bilan',
      text: 'Points, médailles et gloire éternelle. (Gloire non contractuelle.)',
    },
    {
      id: 'reglages',
      at: { tab: 'menage', sub: 'today' },
      target: ['main .headcat'],
      anim: 'tap',
      title: 'Réglages',
      text: 'Ce chat-bouton ouvre les réglages, sur chaque page. La visite s\'y cache aussi (Réglages › Moi).',
    },
    {
      id: 'fin',
      at: { tab: 'menage', sub: 'today' },
      big: true,
      title: "C'est tout !",
      text: 'Le ménage ne se fera pas tout seul. On a vérifié.',
    },
  ];
  return steps.filter((s): s is Step => !!s);
}

/* ---------- L'affichage ---------- */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const same = (a: Box | null, b: Box | null) => (!a || !b ? a === b : Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.w - b.w) < 1 && Math.abs(a.h - b.h) < 1);

const find = (sels: string[] | undefined): HTMLElement | null => {
  for (const s of sels ?? []) {
    const el = document.querySelector<HTMLElement>(s);
    if (el && el.getClientRects().length) return el;
  }
  return null;
};

const PAD = 6;
/** La place gardée en haut pour la barre d'onglets collée. */
const TOP = 76;

/** Le rectangle éclairé : la cible, avec une marge, sans dépasser la moitié de l'écran. */
function boxOf(el: HTMLElement): Box {
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const x = Math.max(4, r.left - PAD);
  const y = Math.max(4, r.top - PAD);
  const w = Math.min(vw - 4, r.right + PAD) - x;
  const h = Math.min(r.bottom + PAD, y + vh * 0.46) - y;
  return { x, y, w, h };
}

export function Tour({ state, go }: { state: AppState; go: (tab: Tab, sub?: Sub) => void }) {
  const touch = useRef(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches).current;
  const steps = useRef(stepsFor(state, touch)).current;
  const [i, setI] = useState(0);
  const step = steps[i];
  const last = i === steps.length - 1;
  const [box, setBox] = useState<Box | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  // Une copie du bouton de la page (ou de l'onglet), posée par-dessus l'ombre : on voit où l'on est
  const [mark, setMark] = useState<{ box: Box; html: string } | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const goRef = useRef(go);
  goRef.current = go;

  // « Retour » (bouton Android, navigateur) ferme la visite : elle occupe une étape de l'historique
  useEffect(() => {
    if (!(history.state as { tour?: boolean } | null)?.tour) history.pushState({ ...(history.state ?? {}), guard: undefined, tour: true }, '');
    const onPop = () => endTour();
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const finish = () => {
    if ((history.state as { tour?: boolean } | null)?.tour) history.back();
    else endTour();
  };

  // Chaque étape : la page derrière change, puis la lumière se pose sur la cible une fois la page en place
  useEffect(() => {
    if (step.at) goRef.current(step.at.tab, step.at.sub);
    setBox(null);
    setMark(null);
    const light = () => {
      const m = step.mark === 'sub' ? document.querySelector('main .subbtn.on') : step.mark === 'nav' ? document.querySelector('nav .navbtn.on') : null;
      if (!m) return setMark(null);
      const r = m.getBoundingClientRect();
      setMark({ box: { x: r.left, y: r.top, w: r.width, h: r.height }, html: m.outerHTML });
    };
    let raf = 0;
    let lastBox: Box | null = null;
    let stable = 0;
    let scrolled = false;
    const t0 = performance.now();
    const tick = () => {
      const el = find(step.target);
      const waited = performance.now() - t0;
      if (!el) {
        // Pas de cible (ou une page qui se charge encore) : on attend un peu, puis la bulle reste au milieu
        if (step.target && waited < 1500) raf = requestAnimationFrame(tick);
        return;
      }
      if (!scrolled && waited > 60) {
        scrolled = true;
        const r = el.getBoundingClientRect();
        if (r.top < TOP || r.bottom > window.innerHeight * 0.7) window.scrollTo({ top: Math.max(0, window.scrollY + r.top - TOP - 30) });
      }
      const b = boxOf(el);
      stable = same(b, lastBox) ? stable + 1 : 0;
      lastBox = b;
      // La page glisse en arrivant : on attend qu'elle ne bouge plus
      if (scrolled && stable >= 6) {
        setBox((cur) => (same(cur, b) ? cur : b));
        light();
      } else if (waited < 2500) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    // Écran tourné, fenêtre redimensionnée : la lumière suit
    const again = () => {
      const el = find(step.target);
      if (el) setBox(boxOf(el));
      light();
    };
    window.addEventListener('resize', again);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', again);
    };
  }, [step]);

  // La bulle se place sous la cible, sinon au-dessus, sinon au milieu
  useLayoutEffect(() => {
    const h = bubble.current?.offsetHeight ?? 0;
    const w = bubble.current?.offsetWidth ?? 0;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = box ? Math.max(12, Math.min(vw - w - 12, box.x + box.w / 2 - w / 2)) : (vw - w) / 2;
    let top: number;
    // Le geste : la bulle se pose juste au-dessus de la limite entre les deux zones
    if (step.anim === 'swipe') top = Math.round((vh * 2) / 3 - h - 14);
    else if (!box) top = Math.round((vh - h) / 2);
    else if (vh - (box.y + box.h) - 14 >= h + 8) top = box.y + box.h + 14;
    else if (box.y - 14 >= h + 8) top = box.y - 14 - h;
    else top = vh - h - 14;
    setPos((cur) => (cur && cur.top === top && cur.left === left ? cur : { top, left }));
  }, [box, step]);

  useEffect(() => {
    next.current?.focus({ preventScroll: true });
  }, [i]);

  const onKey = (e: RKeyboardEvent) => {
    if (e.key === 'Tab') {
      // Le clavier reste dans la bulle : l'app derrière n'est pas utilisable pendant la visite
      const btns = [...(bubble.current?.querySelectorAll<HTMLElement>('button') ?? [])];
      const k = btns.indexOf(document.activeElement as HTMLElement);
      e.preventDefault();
      btns[(k + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
    } else if (e.key === 'Escape') finish();
    else if (e.key === 'ArrowRight' && !last) setI(i + 1);
    else if (e.key === 'ArrowLeft' && i > 0) setI(i - 1);
  };

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const hole: CSSProperties = box ? { left: box.x, top: box.y, width: box.w, height: box.h } : { left: vw / 2, top: vh * 0.42, width: 0, height: 0 };
  const pet = state.animals[0];
  const size = step.big ? 72 : 40;
  const guide = pet ? <AnimalAvatar animal={pet} size={size} mood={last ? 'ok' : undefined} blink /> : <BlinkCat fur="roux" mood="ok" size={size} />;

  return (
    <div className="tour noswipe" role="dialog" aria-modal="true" aria-label="Visite guidée" onKeyDown={onKey}>
      <div className={'tour-hole' + (box ? ' lit' : '')} style={hole} aria-hidden="true">
        {box && step.anim === 'tap' ? <span className="tour-paw tap"><Icon name="paw" size={26} /></span> : null}
      </div>
      {mark ? (
        <div
          key={step.id}
          className={'tour-mark of-' + step.mark}
          style={{ left: mark.box.x, top: mark.box.y, width: mark.box.w, height: mark.box.h }}
          aria-hidden="true"
          inert
          dangerouslySetInnerHTML={{ __html: mark.html }}
        />
      ) : null}
      {step.anim === 'swipe' ? (
        <div className="tour-zones" aria-hidden="true">
          <div className="tour-zone tabs">
            <span className="px">Onglets</span>
            <span className="tour-paw swipe"><Icon name="paw" size={26} /></span>
          </div>
          <div className="tour-zone pages">
            <span className="px">Pages</span>
            <span className="tour-paw swipe late"><Icon name="paw" size={26} /></span>
          </div>
        </div>
      ) : null}
      <div ref={bubble} className={'tour-bubble' + (step.big ? ' big' : '')} style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, visibility: pos ? undefined : 'hidden' }}>
        <div key={step.id} className="tour-body">
          <span className={'tour-cat' + (last ? ' party' : '')}>
            {guide}
            {last ? (
              <>
                <i className="tour-star s1" />
                <i className="tour-star s2" />
                <i className="tour-star s3" />
              </>
            ) : null}
          </span>
          <div className="col tight grow">
            <span className="px tour-title">{step.title}</span>
            <span className="tour-text" aria-live="polite">{step.text}</span>
          </div>
        </div>
        <div className="tour-dots" aria-hidden="true">
          {steps.map((s, k) => <i key={s.id} className={k === i ? 'on' : k < i ? 'seen' : ''} />)}
        </div>
        <div className="tour-actions">
          {last ? null : <button type="button" className="linkbtn" onClick={finish}>Passer</button>}
          <span className="grow" />
          {i > 0 && !last ? <button type="button" className="btn small tour-prev" aria-label="Étape précédente" onClick={() => setI(i - 1)}>‹</button> : null}
          <button ref={next} type="button" className="btn small primary" onClick={() => (last ? finish() : setI(i + 1))}>
            {last ? "C'est parti !" : i === 0 ? 'On y va' : 'Suivant ›'}
          </button>
        </div>
      </div>
    </div>
  );
}

/*
 * Balayer l'écran de gauche à droite (ou l'inverse) :
 * - dans le tiers bas, on passe d'une page à l'autre (Ménage, Courses, Finances…) ;
 * - dans les deux tiers hauts, d'un onglet à l'autre de la page (Aujourd'hui, Pièces, Semaine…).
 * Le contenu suit le doigt ; lâché assez loin (ou d'un coup sec), il part et le suivant arrive
 * de l'autre côté ; sinon il revient en place. Sans voisin de ce côté, il résiste (effet élastique).
 * Les champs, les zones qui défilent sur le côté, les fenêtres ouvertes et les bords de l'écran
 * (le geste « retour » du téléphone) ne déclenchent rien.
 */
import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { feelSpec, tick } from './navFeel';

export type SwipeZone = 'pages' | 'tabs';

export interface SwipePages {
  /** Y a-t-il une page de ce côté ? */
  has: (step: 1 | -1) => boolean;
  /** Y aller. */
  go: (step: 1 | -1) => void;
  /** Son nom, pour l'étiquette au bord de l'écran. */
  label: (step: 1 | -1) => string;
}

const EDGE = 24;
const LOCK = 10;
const EASE = 'cubic-bezier(.2, .8, .3, 1)';
/** Distance d'arrivée du contenu suivant après un balayage (px), selon le style choisi. */
const inFrom = (w: number) => {
  const f = feelSpec().swipeFrom;
  return f.endsWith('%') ? (w * parseFloat(f)) / 100 : parseFloat(f);
};

/* ---------- L'étiquette au bord de l'écran (style « Repères ») ---------- */

let hintEl: HTMLDivElement | null = null;
function showHint(side: 'left' | 'right', y: number, text: string, p: number, ready: boolean) {
  if (!hintEl) {
    hintEl = document.createElement('div');
    hintEl.className = 'swipehint';
    hintEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(hintEl);
  }
  hintEl.textContent = side === 'right' ? text + ' ›' : '‹ ' + text;
  hintEl.className = 'swipehint ' + side + (ready ? ' ready' : '');
  hintEl.style.top = Math.max(70, Math.min(window.innerHeight - 140, y - 18)) + 'px';
  hintEl.style.opacity = String(Math.min(1, p * 1.4));
  hintEl.style.transform = `translateX(${(side === 'right' ? 1 : -1) * (1 - p) * 40}px)`;
}
function hideHint() {
  if (hintEl) {
    hintEl.style.opacity = '0';
    hintEl.className = 'swipehint';
  }
}

/** L'indicateur qui glisse (onglet actif, oreilles du menu) suit le doigt pendant le balayage. */
function setIndicatorDrag(el: Element | null, v: number | null) {
  if (!(el instanceof HTMLElement)) return;
  if (v === null) {
    el.classList.remove('dragging');
    el.style.removeProperty('--drag');
  } else {
    el.classList.add('dragging');
    el.style.setProperty('--drag', String(v));
  }
}

/** Un élément (ou un parent) défile-t-il de côté ? On lui laisse alors le geste. */
function scrollsSideways(el: Element | null): boolean {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2) {
      const o = getComputedStyle(n).overflowX;
      if (o === 'auto' || o === 'scroll') return true;
    }
  }
  return false;
}

/** La barre d'onglets de la page affichée (la première), avec l'onglet actif. */
function tabBar() {
  const list = document.querySelector('main [role="tablist"]');
  if (!list) return null;
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
  const cur = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  return cur < 0 ? null : { list, tabs, cur };
}

/** Ce qui bouge sous la barre d'onglets : tout ce qui la suit dans la page (la barre reste en place). */
function belowBar(list: Element): HTMLElement[] {
  const main = list.closest('main');
  const out: HTMLElement[] = [];
  for (let n: Element | null = list; n && n !== main; n = n.parentElement) {
    for (let sib = n.nextElementSibling; sib; sib = sib.nextElementSibling) out.push(sib as HTMLElement);
  }
  return out;
}

const setStyle = (els: HTMLElement[], transform: string, opacity: string, transition: string) => {
  for (const el of els) {
    el.style.transition = transition;
    el.style.transform = transform;
    el.style.opacity = opacity;
  }
};
const clear = (els: HTMLElement[]) => setStyle(els, '', '', '');

/** Le contenu suivant arrive du côté d'où on l'a fait venir. */
function slideIn(els: HTMLElement[], step: 1 | -1) {
  const spec = feelSpec();
  const dist = inFrom(window.innerWidth);
  const spring = spec.id === 'D';
  for (const el of els) {
    if (!el.isConnected) continue;
    el.animate(
      [
        { opacity: spec.dragFade ? 0 : 1, transform: `translateX(${step * dist}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: spec.id === 'C' ? 240 : spring ? 300 : spec.id === 'A' ? 180 : 140, easing: spring ? 'cubic-bezier(.34, 1.5, .6, 1)' : EASE },
    );
  }
}

export function useSwipe(pages: SwipePages, enabled: boolean) {
  const cb = useRef(pages);
  cb.current = pages;
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(() => {
    interface Drag {
      x: number;
      y: number;
      t: number;
      zone: SwipeZone;
      lock: 'x' | 'y' | null;
      els: HTMLElement[];
      /** Pour chaque sens : y a-t-il un voisin ? */
      can: { [k in 1 | -1]: boolean };
      /** Les onglets, si on change d'onglet. */
      bar: ReturnType<typeof tabBar>;
      /** L'indicateur qui glisse avec le doigt (barre d'onglets ou menu du bas). */
      ind: Element | null;
      /** A-t-on déjà vibré au seuil ? */
      buzzed: boolean;
    }
    let d: Drag | null = null;
    let busy = false;

    const onStart = (e: TouchEvent) => {
      d = null;
      if (!on.current || busy || e.touches.length !== 1) return;
      const t = e.touches[0];
      const target = e.target as Element | null;
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"], .sheet, .overlay, .noswipe')) return;
      if (scrollsSideways(target)) return;
      d = { x: t.clientX, y: t.clientY, t: Date.now(), zone: t.clientY > (window.innerHeight * 2) / 3 ? 'pages' : 'tabs', lock: null, els: [], can: { 1: false, [-1]: false } as Drag['can'], bar: null, ind: null, buzzed: false };
    };

    const prepare = (g: Drag) => {
      const bar = g.zone === 'tabs' ? tabBar() : null;
      if (g.zone === 'tabs' && !bar) {
        // Pas d'onglets (ou la page se charge encore) : rien à faire dans le haut de l'écran
        g.lock = 'y';
        return;
      }
      if (g.zone === 'tabs' && bar) {
        g.bar = bar;
        g.els = belowBar(bar.list);
        g.can = { 1: !!bar.tabs[bar.cur + 1], [-1]: !!bar.tabs[bar.cur - 1] } as Drag['can'];
        g.ind = bar.list.querySelector('.subpill') ? bar.list : null;
      } else {
        const main = document.querySelector('main');
        g.els = main ? [main as HTMLElement] : [];
        g.can = { 1: cb.current.has(1), [-1]: cb.current.has(-1) } as Drag['can'];
        g.ind = document.querySelector('nav.nav');
      }
    };

    const onMove = (e: TouchEvent) => {
      const g = d;
      if (!g || g.lock === 'y') return;
      const t = e.touches[0];
      const dx = t.clientX - g.x;
      const dy = t.clientY - g.y;
      if (!g.lock) {
        if (Math.abs(dy) > LOCK && Math.abs(dy) >= Math.abs(dx)) {
          g.lock = 'y';
          return;
        }
        if (Math.abs(dx) < LOCK || Math.abs(dx) < 1.3 * Math.abs(dy)) return;
        g.lock = 'x';
        prepare(g);
        if (g.lock !== 'x') return;
      }
      // Pendant le balayage, la page ne défile pas de haut en bas
      if (e.cancelable) e.preventDefault();
      const step: 1 | -1 = dx < 0 ? 1 : -1;
      const w = window.innerWidth;
      const spec = feelSpec();
      // Sans voisin de ce côté : ça résiste
      const shift = g.can[step] ? dx : dx * 0.25;
      const fade = g.can[step] && spec.dragFade ? Math.min(0.45, (Math.abs(dx) / w) * 0.8) : 0;
      setStyle(g.els, `translateX(${shift}px)`, String(1 - fade), 'none');
      // L'onglet actif (ou les oreilles du menu) avance vers sa prochaine place
      setIndicatorDrag(g.ind, -shift / w);
      if (spec.hint && g.can[step]) {
        const p = Math.min(1, Math.abs(dx) / (w * 0.28));
        const label = g.zone === 'tabs' && g.bar ? g.bar.tabs[g.bar.cur + step].textContent?.trim() ?? '' : cb.current.label(step);
        showHint(step === 1 ? 'right' : 'left', g.y, label, p, p >= 1);
        if (p >= 1 && !g.buzzed) {
          g.buzzed = true;
          tick(6);
        } else if (p < 1) g.buzzed = false;
      } else hideHint();
    };

    const onEnd = (e: TouchEvent) => {
      const g = d;
      d = null;
      if (!g || g.lock !== 'x') return;
      const t = e.changedTouches[0];
      const dx = t.clientX - g.x;
      const step: 1 | -1 = dx < 0 ? 1 : -1;
      const w = window.innerWidth;
      const fast = Date.now() - g.t < 350 && Math.abs(dx) > 50;
      const go = g.can[step] && on.current && (Math.abs(dx) > w * 0.28 || fast);
      hideHint();
      if (!go) {
        // Retour en place
        setIndicatorDrag(g.ind, null);
        setStyle(g.els, 'none', '1', `transform 180ms ${EASE}, opacity 180ms ${EASE}`);
        window.setTimeout(() => clear(g.els), 200);
        return;
      }
      busy = true;
      const spec = feelSpec();
      // Le contenu actuel finit de partir du côté du doigt…
      setStyle(g.els, `translateX(${-step * w * spec.outTo}px)`, spec.dragFade ? '0' : '1', `transform ${spec.outMs}ms ease-in, opacity ${spec.outMs}ms ease-in`);
      window.setTimeout(() => {
        // …puis le suivant arrive de l'autre côté
        // La page suivante arrive de plus loin qu'en touchant un onglet (sans relancer d'animation ensuite)
        document.documentElement.style.setProperty('--page-from', spec.swipeFrom);
        tick();
        // Rendu tout de suite : pas d'image intermédiaire avec l'ancien contenu remis en place
        flushSync(() => {
          if (g.zone === 'tabs' && g.bar) g.bar.tabs[g.bar.cur + step].click();
          else cb.current.go(step);
        });
        // Tout de suite après le rendu, avant que l'écran ne se redessine : pas d'image intermédiaire
        clear(g.els);
        setIndicatorDrag(g.ind, null);
        // Les onglets dans la page (Courses, Finances…) : leur contenu n'est pas une nouvelle page
        if (g.zone === 'tabs' && g.bar && g.bar.list.closest('.page')) slideIn(belowBar(g.bar.list), step);
        busy = false;
        window.setTimeout(() => document.documentElement.style.removeProperty('--page-from'), 400);
      }, spec.outMs);
    };

    const cancel = () => {
      hideHint();
      if (d?.lock === 'x') {
        setIndicatorDrag(d.ind, null);
        const els = d.els;
        setStyle(els, 'none', '1', `transform 180ms ${EASE}, opacity 180ms ${EASE}`);
        window.setTimeout(() => clear(els), 200);
      }
      d = null;
    };

    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', cancel);
    };
  }, []);
}

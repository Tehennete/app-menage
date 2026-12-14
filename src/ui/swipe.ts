/*
 * Balayer l'écran de gauche à droite (ou l'inverse) :
 * - dans le tiers bas, on passe d'une page à l'autre (Ménage, Courses, Finances…) ;
 * - dans les deux tiers hauts, d'un onglet à l'autre de la page (Aujourd'hui, Pièces, Semaine…).
 * Les champs, les curseurs, les zones qui défilent sur le côté et les bords de l'écran
 * (le geste « retour » du téléphone) ne déclenchent rien.
 */
import { useEffect, useRef } from 'react';

export type SwipeZone = 'pages' | 'tabs';

const MIN_DX = 60;
const MAX_MS = 700;
const EDGE = 24;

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

export function useSwipe(onSwipe: (zone: SwipeZone, step: 1 | -1) => void, enabled: boolean) {
  const cb = useRef(onSwipe);
  cb.current = onSwipe;
  const on = useRef(enabled);
  on.current = enabled;
  useEffect(() => {
    let start: { x: number; y: number; t: number; zone: SwipeZone } | null = null;
    const onStart = (e: TouchEvent) => {
      start = null;
      if (!on.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      const target = e.target as Element | null;
      if (t.clientX < EDGE || t.clientX > window.innerWidth - EDGE) return;
      if (target?.closest('input, textarea, select, [contenteditable="true"], .sheet, .overlay, .noswipe')) return;
      if (scrollsSideways(target)) return;
      start = { x: t.clientX, y: t.clientY, t: Date.now(), zone: t.clientY > (window.innerHeight * 2) / 3 ? 'pages' : 'tabs' };
    };
    const onEnd = (e: TouchEvent) => {
      const s = start;
      start = null;
      if (!s || !on.current) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - s.x;
      const dy = t.clientY - s.y;
      if (Date.now() - s.t > MAX_MS || Math.abs(dx) < MIN_DX || Math.abs(dx) < 1.6 * Math.abs(dy)) return;
      // Le doigt va vers la gauche : la suite, à droite
      cb.current(s.zone, dx < 0 ? 1 : -1);
    };
    const cancel = () => {
      start = null;
    };
    document.addEventListener('touchstart', onStart, { passive: true });
    document.addEventListener('touchend', onEnd, { passive: true });
    document.addEventListener('touchcancel', cancel, { passive: true });
    return () => {
      document.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', cancel);
    };
  }, []);
}

/**
 * Passe à l'onglet voisin de la page affichée (la première barre d'onglets de la page).
 * Faux s'il n'y a pas d'onglet de ce côté (ou pas d'onglets du tout).
 */
export function stepTab(step: 1 | -1, animate: boolean): boolean | null {
  const list = document.querySelector('main [role="tablist"]');
  if (!list) return null;
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
  const cur = tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true');
  const next = tabs[cur + step];
  if (cur < 0 || !next) return false;
  next.click();
  if (animate) {
    // Le contenu sous la barre d'onglets arrive du côté de l'onglet choisi (la barre, elle, ne bouge pas)
    requestAnimationFrame(() => {
      const page = list.closest('.page');
      if (!page) return;
      for (let n: Element | null = list; n && n !== page; n = n.parentElement) {
        for (let sib = n.nextElementSibling; sib; sib = sib.nextElementSibling) {
          sib.animate(
            [
              { opacity: 0, transform: `translateX(${step * 14}px)` },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 170, easing: 'cubic-bezier(.2, .8, .3, 1)' },
          );
        }
      }
    });
  }
  return true;
}

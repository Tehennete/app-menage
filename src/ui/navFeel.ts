import { useEffect, useState } from 'react';

/*
 * Arène « sensation de navigation » : plusieurs façons de passer d'une page ou d'un onglet à l'autre,
 * à essayer au doigt avant d'en garder une. Le choix vaut pour cet appareil.
 */

export type NavFeel = 'A' | 'B' | 'C' | 'D' | 'E';

export interface FeelSpec {
  id: NavFeel;
  name: string;
  idea: string;
  /** D'où arrive la page suivante après un balayage (px, ou '100%' pour toute la largeur). */
  swipeFrom: string;
  /** Jusqu'où part la page actuelle quand on lâche (fraction de la largeur). */
  outTo: number;
  /** Durée de ce départ (ms). */
  outMs: number;
  /** La page pâlit-elle pendant qu'on la tire ? */
  dragFade: boolean;
  /** Petite vibration en changeant de page ou d'onglet (Android). */
  haptic: boolean;
  /** Étiquette sur le bord de l'écran pendant le balayage : où l'on va. */
  hint: boolean;
}

export const FEELS: FeelSpec[] = [
  { id: 'A', name: 'Actuel', idea: 'La version d’aujourd’hui, pour comparer.', swipeFrom: '48px', outTo: 0.45, outMs: 110, dragFade: true, haptic: false, hint: false },
  { id: 'B', name: 'Vif', idea: 'Plus court et plus net, les boutons s’enfoncent sous le doigt, une petite vibration à chaque changement.', swipeFrom: '40px', outTo: 0.35, outMs: 80, dragFade: true, haptic: true, hint: false },
  { id: 'C', name: 'Carrousel', idea: 'La page entière glisse, sans fondu, comme un carrousel ; l’onglet actif et les oreilles du menu se déplacent jusqu’au suivant.', swipeFrom: '100%', outTo: 1, outMs: 140, dragFade: false, haptic: false, hint: false },
  { id: 'D', name: 'Ressort', idea: 'Comme le carrousel en plus court, avec un léger rebond à l’arrivée ; l’onglet actif rebondit aussi.', swipeFrom: '64px', outTo: 0.5, outMs: 100, dragFade: true, haptic: true, hint: false },
  { id: 'E', name: 'Repères', idea: 'Le style Vif, plus une étiquette au bord de l’écran pendant le balayage : elle dit où l’on va et s’allume quand on peut lâcher.', swipeFrom: '40px', outTo: 0.35, outMs: 80, dragFade: true, haptic: true, hint: true },
];

const KEY = 'menage.navfeel';
const BAR_KEY = 'menage.navfeel.bar';
const EVENT = 'menage-navfeel';

export function loadFeel(): NavFeel {
  try {
    const v = localStorage.getItem(KEY);
    return FEELS.some((f) => f.id === v) ? (v as NavFeel) : 'A';
  } catch {
    return 'A';
  }
}

export const feelSpec = (id: NavFeel = loadFeel()): FeelSpec => FEELS.find((f) => f.id === id) ?? FEELS[0];

/** Applique le style à toute l'app (les règles CSS lisent data-feel). */
export function applyFeel(id: NavFeel = loadFeel()) {
  document.documentElement.dataset.feel = id;
}

export function saveFeel(id: NavFeel) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* stockage indisponible : le choix vaut pour cette session */
  }
  applyFeel(id);
  window.dispatchEvent(new Event(EVENT));
}

/** Le petit sélecteur flottant de l'arène : affiché tant qu'on ne l'a pas fermé. */
export function loadFeelBar(): boolean {
  try {
    return localStorage.getItem(BAR_KEY) !== 'non';
  } catch {
    return true;
  }
}

export function saveFeelBar(on: boolean) {
  try {
    localStorage.setItem(BAR_KEY, on ? 'oui' : 'non');
  } catch {
    /* rien */
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useFeel(): { feel: NavFeel; bar: boolean } {
  const read = () => ({ feel: loadFeel(), bar: loadFeelBar() });
  const [v, setV] = useState(read);
  useEffect(() => {
    const on = () => setV(read());
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return v;
}

/** Une petite vibration (Android ; ailleurs, rien). */
export function tick(ms = 8) {
  if (feelSpec().haptic) navigator.vibrate?.(ms);
}

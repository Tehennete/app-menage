/*
 * Les nouveautés de l'app : la liste est dans src/nouveautes.json (la plus récente en premier).
 * Elle est à la fois dans l'app (ce que contient la version installée) et publiée à côté de l'app,
 * pour qu'une version plus ancienne puisse lire ce qu'apporte la suivante avant de recharger.
 */
import RAW from '../nouveautes.json';

export interface Release {
  id: string;
  date: string;
  items: string[];
}

export const isReleaseList = (x: unknown): x is Release[] =>
  Array.isArray(x) &&
  x.every((r) => !!r && typeof (r as Release).id === 'string' && typeof (r as Release).date === 'string' && Array.isArray((r as Release).items) && (r as Release).items.every((i) => typeof i === 'string'));

/** Les nouveautés que contient la version installée. */
export const NOTES: Release[] = isReleaseList(RAW) ? RAW : [];
/** La version installée : sa nouveauté la plus récente. */
export const CURRENT = NOTES[0]?.id ?? '';

/** Ce qui est arrivé depuis la version `current` (les trois dernières si on ne la retrouve pas). */
export function newsSince(all: Release[], current: string): Release[] {
  const i = all.findIndex((r) => r.id === current);
  return i === -1 ? all.slice(0, 3) : all.slice(0, i);
}

/** La liste publiée avec la dernière version en ligne (jamais celle gardée hors ligne). */
export async function fetchNews(): Promise<Release[] | null> {
  try {
    const res = await fetch('./nouveautes.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    return isReleaseList(data) ? data : null;
  } catch {
    return null;
  }
}

/*
 * Ce que devient une tâche quand le logement est vide (tout le foyer en vacances). Le réglage est facultatif :
 * sans lui, le nom, le groupe et les animaux de la tâche suffisent presque toujours à deviner.
 */
import type { AwayMode, Task } from './types';

const plain = (s: string) => ` ${s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
const PETS = / (chats?|chatons?|chiens?|chiots?|animal|animaux|litieres?|croquettes?|gamelles?|nourrir|lapins?|aquariums?|poissons?|oiseaux?|cage) /;
const PLANTS = / (plantes?|fleurs?|arros\w*|jardin|potager|jardinieres?|semis) /;
const FLOORS = / (balais?|balayer|aspirateur|aspirer|serpillieres?|serpilleres?|sols?) /;
const DUST = / (poussieres?|vitres?|fenetres?|miroirs?) /;
const TRASH = / (poubelles?|dechets?|recyclage|compost\w*|ordures?) /;
/** Au-delà, ce n'est plus de l'entretien courant qu'on demande à quelqu'un qui passe (laver l'arbre à chat). */
const ROUTINE_DAYS = 14;

const everyDays = (t: Task) => (t.cycle.kind === 'interval' ? t.cycle.every : t.cycle.kind === 'weekdays' ? 7 : 99);

export function guessAway(t: Task): AwayMode {
  const text = plain(`${t.name} ${t.group}`);
  const routine = everyDays(t) <= ROUTINE_DAYS;
  if (t.cycle.kind === 'once') return 'grow';
  if (t.animals?.length || PETS.test(text)) return routine ? 'pets-do' : 'pets-grow';
  if (PLANTS.test(text)) return routine ? 'do' : 'grow';
  if (FLOORS.test(text)) return 'pets-grow';
  if (DUST.test(text)) return 'grow';
  return 'pause';
}

export const awayModeOf = (t: Task): AwayMode => t.away ?? guessAway(t);

export const isTrash = (t: Task): boolean => TRASH.test(plain(`${t.name} ${t.group}`));

/** Les noms des choix, dans la fiche d'une tâche. */
export const AWAY_LABELS: Record<AwayMode, string> = {
  pause: 'En pause',
  grow: "S'accumule, à faire au retour",
  do: 'À faire si quelqu’un passe',
  'pets-grow': "S'accumule si des animaux restent",
  'pets-do': 'À faire si des animaux restent',
};

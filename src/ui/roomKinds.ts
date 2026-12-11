/*
 * Les genres de pièces (chambre, cuisine...) : choisis à la main ou devinés d'après le nom.
 * Le dessin de chaque pièce est dans roomHD.ts.
 */

export type RoomKind = 'chambre' | 'salon' | 'cuisine' | 'bain' | 'wc' | 'bureau' | 'cabinet' | 'terrasse' | 'entree' | 'rangement' | 'logement' | 'autre';

const KINDS: [RoomKind, RegExp][] = [
  ['wc', /\b(wc|toilettes?)\b/i],
  ['bain', /bain|douche|\bsdb\b/i],
  ['cuisine', /cuisine|kitchen/i],
  ['chambre', /chambre|dortoir|nursery/i],
  ['salon', /salon|séjour|sejour|living|salle à manger|salle a manger/i],
  ['cabinet', /cabinet|consultation|salle d'attente/i],
  ['bureau', /bureau|atelier|studio/i],
  ['terrasse', /terrasse|balcon|jardin|cour\b|véranda|veranda/i],
  ['entree', /entrée|entree|hall|couloir|palier/i],
  ['rangement', /buanderie|cellier|cave|garage|grenier|débarras|debarras|dressing|placard/i],
];

/** Le genre de pièce, deviné d'après son nom. */
export const roomKind = (name: string): RoomKind => KINDS.find(([, re]) => re.test(name))?.[0] ?? 'autre';

/** Les genres qu'on peut choisir pour une pièce. */
export const ROOM_KINDS: { id: RoomKind; label: string }[] = [
  { id: 'chambre', label: 'Chambre' },
  { id: 'salon', label: 'Salon' },
  { id: 'cuisine', label: 'Cuisine' },
  { id: 'bain', label: 'Salle de bains' },
  { id: 'wc', label: 'Toilettes' },
  { id: 'bureau', label: 'Bureau' },
  { id: 'cabinet', label: 'Cabinet' },
  { id: 'terrasse', label: 'Terrasse, balcon' },
  { id: 'entree', label: 'Entrée, couloir' },
  { id: 'rangement', label: 'Rangement, buanderie' },
  { id: 'autre', label: 'Autre' },
];

/** Le genre d'une pièce : celui choisi, sinon celui deviné d'après le nom. */
export const kindOf = (room: { name: string; kind?: string | null }): RoomKind =>
  room.kind && ROOM_KINDS.some((k) => k.id === room.kind) ? (room.kind as RoomKind) : roomKind(room.name);

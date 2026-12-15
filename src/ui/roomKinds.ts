/*
 * Les genres de pièces (chambre, cuisine...) : choisis à la main ou devinés d'après le nom.
 * Le dessin de chaque pièce est dans roomHD.ts.
 */

export type RoomKind =
  | 'chambre' | 'salon' | 'cuisine' | 'bain' | 'wc' | 'bureau' | 'cabinet' | 'terrasse' | 'entree' | 'rangement' | 'logement' | 'autre'
  // Intérieur
  | 'escalier' | 'cave' | 'grenier' | 'sallemanger' | 'buanderie' | 'dressing' | 'cellier' | 'enfant' | 'amis' | 'veranda' | 'atelier' | 'sport' | 'garage'
  // Extérieur
  | 'jardin' | 'exterieur' | 'cour' | 'piscine' | 'abri' | 'potager'
  // Pas vraiment des pièces
  | 'voiture' | 'communes' | 'animaux';

/* Du plus précis au plus général : « chambre d'amis » avant « chambre », « salle de jeux » avant « salle ». */
const KINDS: [RoomKind, RegExp][] = [
  ['wc', /\b(wc|toilettes?)\b/i],
  ['piscine', /piscine|spa\b|jacuzzi/i],
  ['sallemanger', /salle à manger|salle a manger/i],
  ['sport', /salle de sport|\bsport\b|\bgym|musculation|fitness/i],
  ['enfant', /enfant|bébé|bebe|nursery|salle de jeux?|\bjeux\b/i],
  ['amis', /d'amis|d’amis|\bamis\b|invités|invites/i],
  ['animaux', /animaux|litière|litiere|aquarium|clapier|poulailler|niche/i],
  ['communes', /communes?\b|local (à |a )?(vélos|velos|poubelles)|cage d'escalier|immeuble/i],
  ['escalier', /escalier|palier|marches/i],
  ['bain', /bain|douche|\bsdb\b/i],
  ['buanderie', /buanderie|lingerie|laverie/i],
  ['cuisine', /cuisine|kitchen/i],
  ['chambre', /chambre|dortoir/i],
  ['salon', /salon|séjour|sejour|living/i],
  ['cabinet', /cabinet|consultation|salle d'attente/i],
  ['atelier', /atelier|studio|bricolage|établi|etabli/i],
  ['bureau', /bureau/i],
  ['veranda', /véranda|veranda|jardin d'hiver/i],
  ['potager', /potager|\bserre\b/i],
  ['abri', /abri|cabanon|remise/i],
  ['exterieur', /extérieur|exterieur|façade|facade|toiture|toit\b|gouttière|gouttiere/i],
  ['jardin', /jardin|pelouse/i],
  ['cour', /\bcour\b|allée|allee|portail/i],
  ['terrasse', /terrasse|balcon/i],
  ['garage', /garage|carport/i],
  ['voiture', /voiture|\bauto\b|véhicule|vehicule/i],
  ['cave', /\bcave\b|sous-sol|sous sol/i],
  ['grenier', /grenier|combles/i],
  ['dressing', /dressing|penderie/i],
  ['cellier', /cellier|garde-manger|garde manger|arrière-cuisine/i],
  ['entree', /entrée|entree|hall|couloir/i],
  ['rangement', /rangement|débarras|debarras|placard/i],
];

/** Le genre de pièce, deviné d'après son nom. */
export const roomKind = (name: string): RoomKind => KINDS.find(([, re]) => re.test(name))?.[0] ?? 'autre';

export type KindGroup = 'Intérieur' | 'Extérieur' | 'Et aussi';
export const KIND_GROUPS: KindGroup[] = ['Intérieur', 'Extérieur', 'Et aussi'];

/** Les genres qu'on peut choisir pour une pièce. */
export const ROOM_KINDS: { id: RoomKind; label: string; group: KindGroup }[] = [
  { id: 'chambre', label: 'Chambre', group: 'Intérieur' },
  { id: 'amis', label: "Chambre d'amis", group: 'Intérieur' },
  { id: 'enfant', label: "Chambre d'enfant, jeux", group: 'Intérieur' },
  { id: 'salon', label: 'Salon', group: 'Intérieur' },
  { id: 'sallemanger', label: 'Salle à manger', group: 'Intérieur' },
  { id: 'cuisine', label: 'Cuisine', group: 'Intérieur' },
  { id: 'cellier', label: 'Cellier, garde-manger', group: 'Intérieur' },
  { id: 'bain', label: 'Salle de bains', group: 'Intérieur' },
  { id: 'wc', label: 'Toilettes', group: 'Intérieur' },
  { id: 'buanderie', label: 'Buanderie', group: 'Intérieur' },
  { id: 'dressing', label: 'Dressing', group: 'Intérieur' },
  { id: 'bureau', label: 'Bureau', group: 'Intérieur' },
  { id: 'atelier', label: 'Atelier, studio', group: 'Intérieur' },
  { id: 'sport', label: 'Salle de sport', group: 'Intérieur' },
  { id: 'cabinet', label: 'Cabinet', group: 'Intérieur' },
  { id: 'entree', label: 'Entrée, couloir', group: 'Intérieur' },
  { id: 'escalier', label: 'Escaliers, palier', group: 'Intérieur' },
  { id: 'rangement', label: 'Rangement, débarras', group: 'Intérieur' },
  { id: 'cave', label: 'Cave, sous-sol', group: 'Intérieur' },
  { id: 'grenier', label: 'Grenier, combles', group: 'Intérieur' },
  { id: 'veranda', label: 'Véranda', group: 'Intérieur' },
  { id: 'garage', label: 'Garage', group: 'Intérieur' },
  { id: 'terrasse', label: 'Terrasse, balcon', group: 'Extérieur' },
  { id: 'jardin', label: 'Jardin', group: 'Extérieur' },
  { id: 'potager', label: 'Potager, serre', group: 'Extérieur' },
  { id: 'abri', label: 'Abri de jardin', group: 'Extérieur' },
  { id: 'piscine', label: 'Piscine, spa', group: 'Extérieur' },
  { id: 'cour', label: 'Cour, allée, portail', group: 'Extérieur' },
  { id: 'exterieur', label: 'Façade et toiture', group: 'Extérieur' },
  { id: 'voiture', label: 'Voiture', group: 'Et aussi' },
  { id: 'communes', label: 'Parties communes', group: 'Et aussi' },
  { id: 'animaux', label: 'Coin des animaux', group: 'Et aussi' },
  { id: 'autre', label: 'Autre', group: 'Et aussi' },
];

/** Le genre d'une pièce : celui choisi, sinon celui deviné d'après le nom. */
export const kindOf = (room: { name: string; kind?: string | null }): RoomKind =>
  room.kind && ROOM_KINDS.some((k) => k.id === room.kind) ? (room.kind as RoomKind) : roomKind(room.name);

/*
 * Vie à plusieurs : liste de courses, envies et sorties, petits mots.
 * Fonctions pures, comme le reste du moteur.
 */
import type { AppState, Aisle, Note, PersonId, ShopItem, Wish, WishKind } from './types';
import { uid } from './actions';

/* ---------- Courses ---------- */

export const AISLES: { id: Aisle; label: string }[] = [
  { id: 'fruits', label: 'Fruits et légumes' },
  { id: 'frais', label: 'Frais' },
  { id: 'epicerie', label: 'Épicerie' },
  { id: 'surgeles', label: 'Surgelés' },
  { id: 'boissons', label: 'Boissons' },
  { id: 'hygiene', label: 'Hygiène' },
  { id: 'maison', label: 'Maison' },
  { id: 'animaux', label: 'Animaux' },
  { id: 'autre', label: 'Autre' },
];

const AISLE_WORDS: [Aisle, RegExp][] = [
  ['animaux', /croquette|pâtée|patee|litière|litiere|friandise.*chat|chat|chien|vermifuge/i],
  ['surgeles', /surgel|glace|congel/i],
  ['fruits', /pomme|poire|banane|orange|citron|fraise|raisin|kiwi|mangue|ananas|tomate|salade|carotte|courgette|aubergine|poivron|oignon|ail\b|échalote|echalote|pomme de terre|patate|champignon|brocoli|chou|épinard|epinard|avocat|concombre|herbe|persil|basilic|coriandre|menthe|légume|legume|fruit/i],
  ['frais', /lait|beurre|crème|creme|yaourt|yogourt|fromage|oeuf|œuf|jambon|poulet|viande|steak|boeuf|bœuf|porc|saucisse|lardon|poisson|saumon|thon frais|tofu|houmous|pâte fraîche|pate fraiche|emmental|mozza|feta|chorizo/i],
  ['boissons', /eau\b|eaux|jus|soda|coca|bière|biere|vin\b|café|cafe|thé\b|the\b|sirop|tisane|lait d'avoine|kombucha/i],
  ['hygiene', /savon|shampo|dentifrice|brosse à dent|déo|deo|gel douche|coton|rasoir|papier toilette|pq\b|mouchoir|crème main|serviette hygi|tampon|protège/i],
  ['maison', /éponge|eponge|liquide vaisselle|pastille|lessive|adoucissant|sac poubelle|sacs poubelle|javel|nettoyant|essuie|sopalin|papier alu|film|ampoule|pile|vinaigre blanc|bicarbonate|aluminium/i],
  ['epicerie', /pâtes|pates|riz|farine|sucre|sel\b|poivre|huile|vinaigre|conserve|sauce|moutarde|ketchup|mayo|céréale|cereale|biscuit|chocolat|confiture|miel|pain|baguette|croissant|brioche|biscotte|gâteau|gateau|lentille|pois chiche|haricot|semoule|épice|epice|bouillon|thon|sardine|chips|noix|amande|compote/i],
];

/** Devine le rayon d'un article à partir de son nom. */
export const guessAisle = (name: string): Aisle => AISLE_WORDS.find(([, re]) => re.test(name))?.[0] ?? 'autre';

/** « 2 baguettes », « lait x3 » : sépare une quantité simple du nom. */
export function parseItem(text: string): { name: string; qty?: string } {
  const t = text.trim().replace(/\s+/g, ' ');
  let m = t.match(/^(\d+(?:[.,]\d+)?\s*(?:kg|g|l|cl|ml|x)?)\s+(.+)$/i);
  if (m) return { qty: m[1].replace(/\s+/g, ''), name: m[2] };
  m = t.match(/^(.+?)\s+(?:x\s*(\d+)|(\d+(?:[.,]\d+)?\s*(?:kg|g|l|cl|ml)))$/i);
  if (m) return { name: m[1], qty: m[2] ? `x${m[2]}` : m[3].replace(/\s+/g, '') };
  return { name: t };
}

/** Le nom d'une ligne, avec sa sorte : « Steak végétal (falafels, Garden Gourmet) ». */
export const lineLabel = (x: ShopItem): string => {
  const sort = [x.type, x.brand].filter(Boolean).join(', ');
  return sort ? `${x.name} (${sort})` : x.name;
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Ajoute des articles (un par ligne ou séparés par des virgules). Un article déjà sur la liste n'est pas doublé. */
export function addShopItems(state: AppState, text: string, by: PersonId | null, now: number, aisle?: Aisle): AppState {
  const parts = text.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean);
  let shop = state.shop;
  parts.forEach((p, i) => {
    const { name, qty } = parseItem(p);
    const open = shop.find((x) => !x.doneAt && same(x.name, name));
    if (open) {
      if (qty && qty !== open.qty) shop = shop.map((x) => (x === open ? { ...x, qty } : x));
      return;
    }
    // Déjà acheté une fois : on reprend son rayon
    const known = [...shop].reverse().find((x) => same(x.name, name));
    shop = [...shop, { id: uid(), name: name.charAt(0).toUpperCase() + name.slice(1), qty, aisle: aisle ?? known?.aisle ?? guessAisle(name), by, at: now + i }];
  });
  return { ...state, shop };
}

export function toggleBought(state: AppState, id: string, by: PersonId | null, now: number): AppState {
  return { ...state, shop: state.shop.map((x) => (x.id === id ? (x.doneAt ? { ...x, doneAt: null, doneBy: null } : { ...x, doneAt: now, doneBy: by }) : x)) };
}

export function updateShopItem(state: AppState, id: string, patch: Partial<Pick<ShopItem, 'name' | 'qty' | 'aisle'>>): AppState {
  return { ...state, shop: state.shop.map((x) => (x.id === id ? { ...x, ...patch } : x)) };
}

export function removeShopItem(state: AppState, id: string): AppState {
  return { ...state, shop: state.shop.filter((x) => x.id !== id) };
}

/** Vide le panier : les articles achetés disparaissent de la liste mais restent dans les habituels. */
export function clearBought(state: AppState): AppState {
  return { ...state, shop: state.shop.map((x) => (x.doneAt && !x.cleared ? { ...x, cleared: true } : x)) };
}

/** Passer en caisse : ce qu'on retient du panier pour la dépense (nom et quantité), et qui a le plus acheté. */
export function cartSummary(state: AppState, now: number): { items: string[]; lines: string[]; buyer: PersonId | null } {
  const cart = inCart(state, now);
  const count = new Map<PersonId, number>();
  for (const x of cart) if (x.doneBy) count.set(x.doneBy, (count.get(x.doneBy) ?? 0) + 1);
  const buyer = [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  return { items: cart.map((x) => `${lineLabel(x)}${x.qty ? ` ${x.qty}` : ''}`), lines: cart.map((x) => x.id), buyer };
}

/** La dernière dépense faite depuis le panier. */
export const lastCheckout = (state: AppState) =>
  state.expenses.filter((e) => e.items?.length).sort((a, b) => b.at - a.at)[0] ?? null;

/** Le panier : ce qui vient d'être acheté (moins de 12 heures) et pas encore rangé. */
export const inCart = (state: AppState, now: number): ShopItem[] =>
  state.shop.filter((x) => x.doneAt && !x.cleared && now - x.doneAt < 12 * 3_600_000).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));

/** Les articles souvent achetés qui ne sont pas sur la liste, pour les remettre d'un geste. */
export function usualItems(state: AppState, max = 12): ShopItem[] {
  // Ni ce qui est sur la liste, ni ce qui est encore dans le panier
  const open = new Set(state.shop.filter((x) => !x.doneAt || !x.cleared).map((x) => x.name.toLowerCase()));
  const seen = new Map<string, ShopItem>();
  for (const x of [...state.shop].reverse()) if (x.doneAt && !open.has(x.name.toLowerCase()) && !seen.has(x.name.toLowerCase())) seen.set(x.name.toLowerCase(), x);
  return [...seen.values()].slice(0, max);
}

/* ---------- Envies et sorties ---------- */

export const WISH_KINDS: { id: WishKind; label: string }[] = [
  { id: 'sortie', label: 'Sortie' },
  { id: 'resto', label: 'Resto' },
  { id: 'film', label: 'Film, série' },
  { id: 'voyage', label: 'Voyage' },
  { id: 'maison', label: 'Pour la maison' },
  { id: 'autre', label: 'Autre' },
];

const WISH_WORDS: [WishKind, RegExp][] = [
  ['resto', /resto|restaurant|manger|dîner|diner|brunch|pizza|sushi|burger|crêpe|crepe|bistrot|bar\b|apéro|apero/i],
  ['film', /film|série|serie|ciné|cine|netflix|regarder|saison|documentaire|anime/i],
  ['voyage', /voyage|week-end|weekend|vacances|partir|séjour|sejour|road trip|train pour|avion|camping/i],
  ['maison', /acheter|canapé|canape|plante|meuble|déco|deco|peindre|repeindre|étagère|etagere|rideau|lampe|tapis/i],
  ['sortie', /concert|expo|musée|musee|balade|randonnée|rando|plage|piscine|festival|théâtre|theatre|parc|bal\b|danse|marché|marche|escape|bowling|karaok/i],
];

export const guessWishKind = (text: string): WishKind => WISH_WORDS.find(([, re]) => re.test(text))?.[0] ?? 'autre';

export function addWish(state: AppState, text: string, by: PersonId | null, now: number, kind?: WishKind): AppState {
  const t = text.trim();
  if (!t) return state;
  const wish: Wish = { id: uid(), text: t, kind: kind ?? guessWishKind(t), by, at: now, likes: by ? [by] : [] };
  return { ...state, wishes: [...state.wishes, wish] };
}

export function toggleLike(state: AppState, id: string, who: PersonId): AppState {
  return { ...state, wishes: state.wishes.map((w) => (w.id === id ? { ...w, likes: w.likes.includes(who) ? w.likes.filter((p) => p !== who) : [...w.likes, who] } : w)) };
}

export function setWishDone(state: AppState, id: string, done: boolean, now: number): AppState {
  return { ...state, wishes: state.wishes.map((w) => (w.id === id ? { ...w, doneAt: done ? now : null } : w)) };
}

export function updateWish(state: AppState, id: string, patch: Partial<Pick<Wish, 'text' | 'kind'>>): AppState {
  return { ...state, wishes: state.wishes.map((w) => (w.id === id ? { ...w, ...patch } : w)) };
}

export function removeWish(state: AppState, id: string): AppState {
  return { ...state, wishes: state.wishes.filter((w) => w.id !== id) };
}

/** Une envie au hasard parmi celles pas encore faites, en favorisant celles que tout le monde partage. */
export function pickWish(state: AppState, kinds: WishKind[] | null, rand = Math.random): Wish | null {
  const pool = state.wishes.filter((w) => !w.doneAt && (!kinds?.length || kinds.includes(w.kind)));
  if (!pool.length) return null;
  const weights = pool.map((w) => 1 + w.likes.length * 2);
  let r = rand() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r < 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/* ---------- Petits mots ---------- */

export function addNote(state: AppState, from: PersonId, to: PersonId | null, text: string, now: number): AppState {
  const t = text.trim().slice(0, 500);
  if (!t) return state;
  return { ...state, notes: [...state.notes, { id: uid(), from, to, text: t, at: now, readBy: [from], hearts: [] }] };
}

/** Les mots pour cette personne qu'elle n'a pas encore lus. */
export const unreadNotes = (state: AppState, me: PersonId): Note[] =>
  state.notes.filter((n) => n.from !== me && (n.to === null || n.to === me) && !n.readBy.includes(me));

/** À qui un mot est destiné : la personne nommée, sinon tous les autres du foyer. */
export const noteReaders = (state: AppState, n: Note): PersonId[] =>
  state.people.filter((p) => !p.left && p.id !== n.from && (n.to === null || n.to === p.id)).map((p) => p.id);

/** Parmi ceux à qui le mot est destiné, qui ne l'a pas encore lu. */
export const noteWaiting = (state: AppState, n: Note): PersonId[] => noteReaders(state, n).filter((p) => !n.readBy.includes(p));

/** Le jour d'un instant, à l'heure de l'appareil. */
const sameDay = (a: number, b: number): boolean => new Date(a).toDateString() === new Date(b).toDateString();

/**
 * Les mots à montrer sur l'écran Aujourd'hui.
 * Ceux qu'on m'a laissés : tant que je ne les ai pas lus, puis jusqu'au soir pour ceux du jour, comme un mot
 * qu'on laisse sur le frigo. Les miens : tant qu'ils attendent d'être lus (trois jours au plus) ou viennent de l'être
 * (dans la journée). Les mots à lire d'abord, puis les plus récents ; quelques-uns seulement, la suite est dans
 * Foyer, onglet Mots.
 */
export function todayNotes(state: AppState, me: PersonId, now: number): { received: Note[]; sent: Note[] } {
  const recent = (a: Note, b: Note) => b.at - a.at;
  const unread = (n: Note) => !n.readBy.includes(me);
  const received = state.notes
    .filter((n) => n.from !== me && (n.to === null || n.to === me))
    .filter((n) => unread(n) || sameDay(n.at, now))
    .sort((a, b) => Number(unread(b)) - Number(unread(a)) || recent(a, b))
    .slice(0, 3);
  const sent = state.notes
    .filter((n) => n.from === me && noteReaders(state, n).length > 0)
    .filter((n) => (noteWaiting(state, n).length ? now - n.at < 3 * DAY : now - n.at < DAY))
    .sort(recent)
    .slice(0, 2);
  return { received, sent };
}

export function markRead(state: AppState, id: string, me: PersonId): AppState {
  return { ...state, notes: state.notes.map((n) => (n.id === id && !n.readBy.includes(me) ? { ...n, readBy: [...n.readBy, me] } : n)) };
}

export function toggleHeart(state: AppState, id: string, me: PersonId): AppState {
  return {
    ...state,
    notes: state.notes.map((n) => {
      if (n.id !== id) return n;
      const hearts = n.hearts ?? [];
      return { ...n, hearts: hearts.includes(me) ? hearts.filter((p) => p !== me) : [...hearts, me], readBy: n.readBy.includes(me) ? n.readBy : [...n.readBy, me] };
    }),
  };
}

export function removeNote(state: AppState, id: string): AppState {
  return { ...state, notes: state.notes.filter((n) => n.id !== id) };
}

/* ---------- Rangement automatique ---------- */

const DAY = 86_400_000;

/**
 * Range ce qui n'a plus besoin d'être gardé : les achats de plus d'un an (en gardant le dernier
 * achat de chaque article, pour les « habituels », jusqu'à 60 articles) et les mots lus de plus de 60 jours.
 */
export function pruneTogether(state: AppState, now: number): AppState {
  const lastOf = new Map<string, ShopItem>();
  for (const x of state.shop) if (x.doneAt) {
    const k = x.name.toLowerCase();
    const cur = lastOf.get(k);
    if (!cur || (cur.doneAt ?? 0) < x.doneAt) lastOf.set(k, x);
  }
  const keep = new Set([...lastOf.values()].sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)).slice(0, 60));
  // Les achats de l'année restent, pour le bilan des courses
  const shop = state.shop.filter((x) => !x.doneAt || now - x.doneAt < 400 * DAY || keep.has(x));
  const notes = state.notes.filter((n) => now - n.at < 60 * DAY || state.people.some((p) => !p.left && !n.readBy.includes(p.id) && (n.to === null || n.to === p.id) && n.from !== p.id));
  if (shop.length === state.shop.length && notes.length === state.notes.length) return state;
  return { ...state, shop, notes };
}

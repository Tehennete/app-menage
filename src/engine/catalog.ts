/*
 * Catalogue de courses : sections (Alimentation), sous-sections (Fruits) et articles (Bananes).
 * Tout article saisi dans la liste y est enregistré, pour l'ajouter ensuite d'un toucher.
 */
import type { AppState, CatItem, CatSection, CatSort, PersonId, PricePoint, ShopItem } from './types';
import { uid } from './actions';
import { guessAisle, parseItem } from './together';

/* ---------- Catalogue de départ ---------- */

type Seed = [id: string, name: string, items: string[]];
const SEED: [id: string, name: string, subs: Seed[]][] = [
  ['alim', 'Alimentation', [
    ['fruits', 'Fruits', ['Bananes', 'Pommes', 'Poires', 'Oranges', 'Clémentines', 'Citrons', 'Fraises', 'Raisin', 'Kiwis', 'Avocats', 'Mangue', 'Ananas']],
    ['legumes', 'Légumes', ['Tomates', 'Salade', 'Carottes', 'Courgettes', 'Poivrons', 'Oignons', 'Ail', 'Échalotes', 'Pommes de terre', 'Champignons', 'Brocoli', 'Concombre', 'Épinards', 'Herbes fraîches']],
    ['cremerie', 'Crèmerie et œufs', ['Lait', "Lait d'avoine", 'Beurre', 'Crème fraîche', 'Yaourts', 'Fromage râpé', 'Emmental', 'Mozzarella', 'Feta', 'Œufs']],
    ['viandes', 'Viandes et poissons', ['Poulet', 'Steak haché', 'Jambon', 'Lardons', 'Saucisses', 'Saumon', 'Crevettes', 'Tofu']],
    ['boulangerie', 'Boulangerie', ['Pain', 'Baguette', 'Pain de mie', 'Croissants', 'Brioche']],
    ['sale', 'Épicerie salée', ['Pâtes', 'Riz', 'Semoule', 'Farine', 'Lentilles', 'Pois chiches', 'Tomates en boîte', 'Sauce tomate', "Huile d'olive", 'Vinaigre', 'Moutarde', 'Ketchup', 'Mayonnaise', 'Sel', 'Poivre', 'Épices', 'Bouillon', 'Thon en boîte', 'Chips']],
    ['sucre', 'Épicerie sucrée', ['Sucre', 'Chocolat', 'Biscuits', 'Confiture', 'Miel', 'Céréales', 'Compote']],
    ['boissons', 'Boissons', ['Eau', "Jus d'orange", 'Café', 'Thé', 'Tisane', 'Sirop', 'Bière', 'Vin', 'Soda']],
    ['surgeles', 'Surgelés', ['Légumes surgelés', 'Pizza surgelée', 'Glace', 'Frites', 'Poisson pané']],
  ]],
  ['hyg', 'Hygiène et beauté', [
    ['bain', 'Salle de bain', ['Gel douche', 'Shampooing', 'Après-shampooing', 'Savon', 'Déodorant', 'Dentifrice', 'Brosses à dents', 'Coton-tiges', 'Cotons']],
    ['soins', 'Papier et soins', ['Papier toilette', 'Mouchoirs', 'Rasoirs', 'Crème hydratante', 'Protections hygiéniques', 'Pansements']],
  ]],
  ['maison', 'Maison et entretien', [
    ['entretien', 'Entretien', ['Liquide vaisselle', 'Pastilles lave-vaisselle', 'Lessive', 'Adoucissant', 'Éponges', 'Nettoyant multi-usage', 'Vinaigre blanc', 'Bicarbonate', 'Javel', 'Sacs poubelle', 'Gants de ménage']],
    ['cuisine', 'Cuisine', ['Essuie-tout', 'Papier aluminium', 'Film alimentaire', 'Papier cuisson', 'Sacs congélation']],
  ]],
  ['elec', 'Électroménager et bricolage', [
    ['entretien', 'Entretien', ['Piles', 'Batteries', 'Ampoules', 'Détartrant', 'Filtre à eau', 'Sacs aspirateur']],
    ['bricolage', 'Bricolage', ['Scotch', 'Colle', 'Vis et chevilles', 'Rallonge']],
  ]],
  ['animaux', 'Animaux', [
    ['chats', 'Chats', ['Croquettes', 'Pâtée', 'Litière', 'Friandises', 'Vermifuge']],
    ['chiens', 'Chiens', ['Croquettes chien', 'Friandises chien', 'Sacs à crottes']],
  ]],
  ['divers', 'Divers', [['autre', 'Autre', []]]],
];

export const OTHER_SECTION = 'cs-divers-autre';

/** Le catalogue de départ, avec des identifiants fixes : deux appareils qui le créent en même temps tombent d'accord. */
export function defaultCatalog(): { sections: CatSection[]; items: CatItem[] } {
  const sections: CatSection[] = [];
  const items: CatItem[] = [];
  SEED.forEach(([sid, sname, subs], i) => {
    sections.push({ id: 'cs-' + sid, name: sname, parent: null, order: i });
    subs.forEach(([bid, bname, names], j) => {
      const id = `cs-${sid}-${bid}`;
      sections.push({ id, name: bname, parent: 'cs-' + sid, order: j });
      for (const n of names) items.push({ id: 'ci-' + slug(sid + '-' + n), name: n, section: id, uses: 0 });
    });
  });
  return { sections, items };
}

/* ---------- Noms ---------- */

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Pour comparer deux noms : sans accents ni majuscules, au singulier. */
export const normName = (s: string) =>
  slug(s)
    .split('-')
    .map((w) => (w.length > 3 ? w.replace(/(s|x)$/, '') : w))
    .join(' ');

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- Rangement ---------- */

/** D'où vient l'ancienne étiquette de rayon (avant le catalogue). */
const AISLE_TO_SECTION: Record<string, string> = {
  fruits: 'cs-alim-fruits', frais: 'cs-alim-cremerie', epicerie: 'cs-alim-sale', surgeles: 'cs-alim-surgeles', boissons: 'cs-alim-boissons',
  hygiene: 'cs-hyg-bain', maison: 'cs-maison-entretien', animaux: 'cs-animaux-chats', autre: OTHER_SECTION,
};

const LEGUMES = /tomate|salade|carotte|courgette|aubergine|poivron|oignon|\bail\b|échalote|echalote|pomme de terre|patate|champignon|brocoli|chou|épinard|epinard|concombre|herbe|persil|basilic|coriandre|menthe|légume|legume|poireau|navet|radis|haricot vert|petits? pois/i;
const SUCRE = /sucre|chocolat|biscuit|confiture|miel|céréale|cereale|compote|gâteau|gateau|bonbon|nutella|pâte à tartiner/i;
const VIANDE = /poulet|viande|steak|boeuf|bœuf|porc|jambon|saucisse|lardon|poisson|saumon|cabillaud|crevette|dinde|canard|tofu|chorizo/i;
const BOULANGERIE = /pain|baguette|croissant|brioche|biscotte/i;
const ELEC = /pile|batterie|ampoule|chargeur|câble|cable|rallonge|détartrant|detartrant|filtre|sac aspirateur|scotch|colle|vis\b|clou/i;
const SOINS = /papier toilette|\bpq\b|mouchoir|rasoir|crème main|creme main|pansement|protection|tampon|serviette hygi/i;

/** La sous-section la plus probable pour un nouvel article. */
export function guessSection(state: AppState, name: string): string {
  const has = (id: string) => state.catSections.some((s) => s.id === id);
  const pick = (id: string) => (has(id) ? id : OTHER_SECTION);
  if (ELEC.test(name)) return pick('cs-elec-entretien');
  if (SOINS.test(name)) return pick('cs-hyg-soins');
  if (/chien/i.test(name)) return pick('cs-animaux-chiens');
  const aisle = guessAisle(name);
  if (aisle === 'fruits') return pick(LEGUMES.test(name) ? 'cs-alim-legumes' : 'cs-alim-fruits');
  if (aisle === 'frais') return pick(VIANDE.test(name) ? 'cs-alim-viandes' : 'cs-alim-cremerie');
  if (aisle === 'epicerie') return pick(BOULANGERIE.test(name) ? 'cs-alim-boulangerie' : SUCRE.test(name) ? 'cs-alim-sucre' : 'cs-alim-sale');
  if (VIANDE.test(name)) return pick('cs-alim-viandes');
  return pick(AISLE_TO_SECTION[aisle] ?? OTHER_SECTION);
}

export const findItem = (state: AppState, name: string): CatItem | undefined => {
  const n = normName(name);
  return state.catItems.find((i) => normName(i.name) === n);
};

/** Le chemin d'un article : ['Alimentation', 'Fruits']. */
export function sectionPath(state: AppState, sectionId: string): CatSection[] {
  const s = state.catSections.find((x) => x.id === sectionId);
  if (!s) return [];
  const p = s.parent ? state.catSections.find((x) => x.id === s.parent) : undefined;
  return p ? [p, s] : [s];
}

/* ---------- Mise en place et reprise de l'ancienne liste ---------- */

/** Crée le catalogue de départ s'il n'existe pas, et relie au catalogue les articles de la liste qui ne le sont pas. */
export function ensureCatalog(state: AppState): AppState {
  let s = state;
  if (!s.catSections.length) {
    const d = defaultCatalog();
    s = { ...s, catSections: d.sections, catItems: [...d.items, ...s.catItems.filter((i) => !d.items.some((x) => x.id === i.id))] };
  }
  if (!s.shop.some((x) => !x.cat)) return s;
  let items = s.catItems;
  const shop = s.shop.map((x) => {
    if (x.cat) return x;
    let item = items.find((i) => normName(i.name) === normName(x.name));
    if (!item) {
      item = { id: 'ci-' + uid(), name: x.name, section: AISLE_TO_SECTION[x.aisle] ?? guessSection(s, x.name), uses: 0 };
      items = [...items, item];
    }
    if (x.doneAt) item = { ...item, uses: item.uses + 1, lastAt: Math.max(item.lastAt ?? 0, x.doneAt) };
    const id = item.id;
    items = items.map((i) => (i.id === id ? item! : i));
    return { ...x, cat: id };
  });
  return { ...s, shop, catItems: items };
}

/* ---------- La liste ---------- */

const openOf = (state: AppState, itemId: string): ShopItem | undefined => state.shop.find((x) => x.cat === itemId && !x.doneAt);

export const isOnList = (state: AppState, itemId: string): boolean => !!openOf(state, itemId);

/** Les lignes de la liste (pas encore achetées) pour un article du catalogue : une par sorte. */
export const openLinesOf = (state: AppState, itemId: string): ShopItem[] => state.shop.filter((x) => x.cat === itemId && !x.doneAt);

const bump = (items: CatItem[], id: string, now: number) => items.map((i) => (i.id === id ? { ...i, uses: i.uses + 1, lastAt: now } : i));

/* ---------- Les sortes (type et marque) ---------- */

/** Une sorte : un type, une marque, ou les deux (chaînes vides : pas de sorte). */
export interface SortInput {
  type?: string;
  brand?: string;
}

const clean = (v?: string) => v?.trim().replace(/\s+/g, ' ') || undefined;
const cleanSort = (x?: SortInput): SortInput => ({ type: clean(x?.type), brand: clean(x?.brand) });

/** La clé d'une sorte, pour retrouver « Falafels / garden gourmet » et « falafels / Garden Gourmet ». */
export const sortKey = (x?: SortInput): string => normName(x?.type ?? '') + '|' + normName(x?.brand ?? '');
const hasSort = (x?: SortInput) => !!(x?.type?.trim() || x?.brand?.trim());
const sameSort = (a?: SortInput, b?: SortInput) => sortKey(a) === sortKey(b);
const withSort = <T extends object>(o: T, x: SortInput): T => {
  const out = { ...o, type: x.type, brand: x.brand } as T & SortInput;
  if (!x.type) delete out.type;
  if (!x.brand) delete out.brand;
  return out;
};

/** Garde la sorte en tête des sortes connues de l'article (12 au plus), avec sa photo s'il en avait une. */
function remember(items: CatItem[], id: string | undefined, sort: SortInput): CatItem[] {
  if (!id || !hasSort(sort)) return items;
  return items.map((i) => {
    if (i.id !== id) return i;
    const old = (i.sorts ?? []).find((x) => sameSort(x, sort));
    const next: CatSort = withSort(old?.photo ? { photo: old.photo } : {}, sort);
    return { ...i, sorts: [next, ...(i.sorts ?? []).filter((x) => !sameSort(x, sort))].slice(0, 12) };
  });
}

/**
 * Lit « steak végétal (falafels) » ou « steak végétal (falafels / Garden Gourmet) » :
 * l'article, puis le type et la marque entre parenthèses.
 */
export function splitVariant(name: string): { name: string } & SortInput {
  const m = name.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
  if (!m) return { name };
  const [type, brand] = m[2].split('/').map((x) => x.trim());
  return { name: m[1].trim(), ...cleanSort({ type, brand }) };
}

/**
 * Met un article du catalogue sur la liste. Déjà sur la liste : seule la quantité change.
 * Avec une sorte : la ligne de cette sorte, sinon une ligne encore sans sorte, sinon une nouvelle ligne.
 */
export function addFromCatalog(state: AppState, itemId: string, by: PersonId | null, now: number, qty?: string, sort?: SortInput): AppState {
  const item = state.catItems.find((i) => i.id === itemId);
  if (!item) return state;
  const v = cleanSort(sort);
  const lines = openLinesOf(state, itemId);
  const open = hasSort(v) ? lines.find((x) => sameSort(x, v)) ?? lines.find((x) => !hasSort(x)) : lines[0];
  if (open) {
    let next: ShopItem = open;
    if (qty && qty !== open.qty) next = { ...next, qty };
    if (hasSort(v) && !hasSort(open)) next = withSort(next, v);
    if (next === open) return state;
    return { ...state, shop: state.shop.map((x) => (x === open ? next : x)), catItems: remember(state.catItems, itemId, v) };
  }
  const entry: ShopItem = withSort({ id: uid(), name: item.name, qty, aisle: 'autre', by, at: now, cat: item.id }, v);
  if (!qty) delete entry.qty;
  // Une autre sorte d'un article déjà sur la liste ne compte pas deux fois pour les favoris
  const catItems = lines.length ? state.catItems : bump(state.catItems, item.id, now);
  return { ...state, shop: [...state.shop, entry], catItems: remember(catItems, itemId, v) };
}

/** Ajoute une autre sorte du même article, juste après la ligne donnée. Renvoie l'id de la nouvelle ligne. */
export function addVariantLine(state: AppState, lineId: string, by: PersonId | null, now: number, sort?: SortInput): { state: AppState; id: string | null } {
  const line = state.shop.find((x) => x.id === lineId);
  if (!line) return { state, id: null };
  const v = cleanSort(sort);
  const entry: ShopItem = withSort({ id: uid(), name: line.name, aisle: line.aisle, by, at: now, ...(line.cat ? { cat: line.cat } : {}) }, v);
  const i = state.shop.indexOf(line);
  const shop = [...state.shop.slice(0, i + 1), entry, ...state.shop.slice(i + 1)];
  return { state: { ...state, shop, catItems: remember(state.catItems, line.cat, v) }, id: entry.id };
}

/** Change la sorte d'une ligne (vide : plus de sorte) ; le prix déjà noté suit. */
export function setLineSort(state: AppState, lineId: string, sort: SortInput): AppState {
  const line = state.shop.find((x) => x.id === lineId);
  if (!line) return state;
  const v = cleanSort(sort);
  if (v.type === line.type && v.brand === line.brand) return state;
  const shop = state.shop.map((x) => (x.id === lineId ? withSort(x, v) : x));
  const catItems = remember(state.catItems, line.cat, v).map((i) => {
    if (i.id !== line.cat || !i.prices?.some((p) => p.shop === lineId)) return i;
    return { ...i, prices: i.prices.map((p) => (p.shop === lineId ? withSort(p, v) : p)) };
  });
  return { ...state, shop, catItems };
}

/** Oublie une sorte proposée pour un article (les lignes et les prix ne changent pas). */
export function forgetSort(state: AppState, itemId: string, sort: SortInput): AppState {
  const s = { ...state, catItems: state.catItems.map((i) => (i.id === itemId ? { ...i, sorts: (i.sorts ?? []).filter((x) => !sameSort(x, sort)) } : i)) };
  return dropUnusedPhotos(s);
}

/** Les sortes proposées pour un article. */
export const sortsOf = (state: AppState, itemId: string | undefined): CatSort[] => state.catItems.find((i) => i.id === itemId)?.sorts ?? [];

/** « falafels · Garden Gourmet » */
export const sortLabel = (x?: SortInput): string => [x?.type, x?.brand].filter(Boolean).join(' · ');

/** Avant : une seule « sorte » en texte libre ; elle devient le type. */
export function migrateSorts(state: AppState): AppState {
  type Old = { variant?: string; variants?: string[]; var?: string };
  const oldLine = (x: ShopItem) => (x as ShopItem & Old).variant !== undefined;
  const oldItem = (i: CatItem) => (i as CatItem & Old).variants !== undefined || (i.prices ?? []).some((p) => (p as PricePoint & Old).var !== undefined);
  if (!state.shop.some(oldLine) && !state.catItems.some(oldItem)) return state;
  const shop = state.shop.map((x) => {
    if (!oldLine(x)) return x;
    const { variant, ...rest } = x as ShopItem & Old;
    return variant && !rest.type ? { ...rest, type: variant } : rest;
  });
  const catItems = state.catItems.map((i) => {
    if (!oldItem(i)) return i;
    const { variants, ...rest } = i as CatItem & Old;
    const sorts = [...(rest.sorts ?? [])];
    for (const v of variants ?? []) if (!sorts.some((x) => sameSort(x, { type: v }))) sorts.push({ type: v });
    const prices = rest.prices?.map((p) => {
      const { var: v, ...q } = p as PricePoint & Old;
      return v && !q.type ? { ...q, type: v } : q;
    });
    const out: CatItem = { ...rest, ...(prices ? { prices } : {}) };
    if (sorts.length) out.sorts = sorts.slice(0, 12);
    return out;
  });
  return { ...state, shop, catItems };
}

/* ---------- Les photos ---------- */

/** La photo d'une ligne ou d'une sorte : celle de la sorte, sinon celle de l'article. */
export function photoOf(state: AppState, itemId: string | undefined, sort?: SortInput): string | null {
  const item = state.catItems.find((i) => i.id === itemId);
  if (!item) return null;
  const own = hasSort(sort) ? item.sorts?.find((x) => sameSort(x, sort))?.photo : undefined;
  const id = own ?? item.photo;
  return (id && state.photos?.find((p) => p.id === id)?.data) || null;
}

/** Le propriétaire d'une photo précise : la sorte si elle en a une, sinon l'article. */
export function ownPhoto(state: AppState, itemId: string | undefined, sort?: SortInput): string | null {
  const item = state.catItems.find((i) => i.id === itemId);
  if (!item) return null;
  const id = hasSort(sort) ? item.sorts?.find((x) => sameSort(x, sort))?.photo : item.photo;
  return (id && state.photos?.find((p) => p.id === id)?.data) || null;
}

/** Les photos que plus rien n'utilise disparaissent (pour ne pas alourdir la synchronisation). */
function dropUnusedPhotos(state: AppState): AppState {
  if (!state.photos?.length) return state;
  const used = new Set<string>();
  for (const i of state.catItems) {
    if (i.photo) used.add(i.photo);
    for (const x of i.sorts ?? []) if (x.photo) used.add(x.photo);
  }
  const photos = state.photos.filter((p) => used.has(p.id));
  return photos.length === state.photos.length ? state : { ...state, photos };
}

/**
 * Met une photo (data URL) sur un article, ou sur une de ses sortes ; `null` l'enlève.
 * Une sorte encore inconnue est ajoutée aux sortes de l'article.
 */
export function setPhoto(state: AppState, itemId: string, sort: SortInput | undefined, data: string | null, now: number, id = 'ph-' + uid()): AppState {
  const v = cleanSort(sort);
  let s = hasSort(v) ? { ...state, catItems: remember(state.catItems, itemId, v) } : state;
  // remember met la sorte en tête : on la remet où elle était si elle existait déjà
  if (hasSort(v)) {
    const before = state.catItems.find((i) => i.id === itemId)?.sorts ?? [];
    if (before.some((x) => sameSort(x, v))) s = { ...state };
  }
  const photos = data ? [...(s.photos ?? []), { id, data, at: now }] : s.photos ?? [];
  const catItems = s.catItems.map((i) => {
    if (i.id !== itemId) return i;
    if (!hasSort(v)) {
      const out: CatItem = { ...i, photo: data ? id : undefined };
      if (!data) delete out.photo;
      return out;
    }
    return {
      ...i,
      sorts: (i.sorts ?? []).map((x) => {
        if (!sameSort(x, v)) return x;
        const out: CatSort = { ...x, photo: data ? id : undefined };
        if (!data) delete out.photo;
        return out;
      }),
    };
  });
  return dropUnusedPhotos({ ...s, photos, catItems });
}

/** Retire de la liste un article du catalogue. */
export function removeFromList(state: AppState, itemId: string): AppState {
  if (!isOnList(state, itemId)) return state;
  return {
    ...state,
    shop: state.shop.filter((x) => !(x.cat === itemId && !x.doneAt)),
    // Ajouté puis retiré : ça ne compte pas pour les favoris
    catItems: state.catItems.map((i) => (i.id === itemId ? { ...i, uses: Math.max(0, i.uses - 1) } : i)),
  };
}

/**
 * Ajoute ce qui est tapé (« lait, 2 baguettes ») : chaque article est retrouvé dans le catalogue,
 * ou y est enregistré dans la sous-section la plus probable.
 */
export function addTyped(state: AppState, text: string, by: PersonId | null, now: number, section?: string): AppState {
  let s = ensureCatalog(state);
  const parts = text.split(/[\n,;]+/).map((p) => p.trim()).filter(Boolean);
  parts.forEach((p, i) => {
    const parsed = parseItem(p);
    const { name, ...sort } = splitVariant(parsed.name);
    const qty = parsed.qty;
    let item = findItem(s, name);
    if (!item) {
      item = { id: 'ci-' + uid(), name: capital(name), section: section ?? guessSection(s, name), uses: 0 };
      s = { ...s, catItems: [...s.catItems, item] };
    }
    s = addFromCatalog(s, item.id, by, now + i, qty, sort);
  });
  return s;
}

/** Les favoris : les articles les plus souvent mis sur la liste. */
export function favorites(state: AppState, count = state.shopPrefs?.favCount ?? 10): CatItem[] {
  return state.catItems
    .filter((i) => i.uses > 0)
    .sort((a, b) => b.uses - a.uses || (b.lastAt ?? 0) - (a.lastAt ?? 0) || a.name.localeCompare(b.name, 'fr'))
    .slice(0, count);
}

/** Suggestions pendant la saisie. */
export function suggest(state: AppState, text: string, max = 6): CatItem[] {
  const q = normName(text.split(/[,;\n]/).pop() ?? '');
  if (q.length < 2) return [];
  return state.catItems
    .filter((i) => normName(i.name).includes(q) && !isOnList(state, i.id))
    .sort((a, b) => Number(normName(b.name).startsWith(q)) - Number(normName(a.name).startsWith(q)) || b.uses - a.uses || a.name.localeCompare(b.name, 'fr'))
    .slice(0, max);
}

export const setFavCount = (state: AppState, favCount: number): AppState => ({ ...state, shopPrefs: { ...state.shopPrefs, favCount } });

/* ---------- Modifier le catalogue ---------- */

export function addSection(state: AppState, name: string, parent: string | null, id = 'cs-' + uid()): AppState {
  const n = name.trim();
  if (!n) return state;
  const order = Math.max(-1, ...state.catSections.filter((s) => s.parent === parent).map((s) => s.order)) + 1;
  return { ...state, catSections: [...state.catSections, { id, name: capital(n), parent, order }] };
}

/** Monter (-1) ou descendre (+1) une section parmi ses voisines ; l'ordre sert aussi pour la liste de courses. */
export function moveSection(state: AppState, id: string, delta: -1 | 1): AppState {
  const sec = state.catSections.find((s) => s.id === id);
  if (!sec) return state;
  const sibs = state.catSections.filter((s) => s.parent === sec.parent).sort((a, b) => a.order - b.order);
  const i = sibs.findIndex((s) => s.id === id);
  const j = i + delta;
  if (j < 0 || j >= sibs.length) return state;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  const order = new Map(sibs.map((s, k) => [s.id, k]));
  return { ...state, catSections: state.catSections.map((s) => (order.has(s.id) && s.order !== order.get(s.id) ? { ...s, order: order.get(s.id)! } : s)) };
}

export const itemSortOf = (state: AppState): 'alpha' | 'custom' => state.shopPrefs.itemSort ?? 'alpha';
export const setItemSort = (state: AppState, itemSort: 'alpha' | 'custom'): AppState => ({ ...state, shopPrefs: { ...state.shopPrefs, itemSort } });

const alpha = (a: CatItem, b: CatItem) => a.name.localeCompare(b.name, 'fr');
/** L'ordre personnalisé : les articles placés d'abord, puis les autres par ordre alphabétique. */
const custom = (a: CatItem, b: CatItem) => (a.order ?? Infinity) - (b.order ?? Infinity) || alpha(a, b);

/** Trie les articles d'un rayon selon le choix du foyer. */
export function sortCatItems(state: AppState, list: CatItem[]): CatItem[] {
  return [...list].sort(itemSortOf(state) === 'custom' ? custom : alpha);
}

/** Avancer (-1) ou reculer (+1) un article dans son rayon (ordre personnalisé). */
export function moveCatItem(state: AppState, id: string, delta: -1 | 1): AppState {
  const item = state.catItems.find((i) => i.id === id);
  if (!item) return state;
  const sibs = state.catItems.filter((i) => i.section === item.section).sort(custom);
  const i = sibs.findIndex((x) => x.id === id);
  const j = i + delta;
  if (j < 0 || j >= sibs.length) return state;
  [sibs[i], sibs[j]] = [sibs[j], sibs[i]];
  const order = new Map(sibs.map((x, k) => [x.id, k]));
  return { ...state, catItems: state.catItems.map((x) => (order.has(x.id) && x.order !== order.get(x.id) ? { ...x, order: order.get(x.id)! } : x)) };
}

export function renameSection(state: AppState, id: string, name: string): AppState {
  const n = name.trim();
  return n ? { ...state, catSections: state.catSections.map((s) => (s.id === id ? { ...s, name: n } : s)) } : state;
}

/** Supprime une section ou une sous-section : ses articles vont dans « Divers > Autre ». */
export function deleteSection(state: AppState, id: string): AppState {
  if (id === OTHER_SECTION || id === 'cs-divers') return state;
  const gone = new Set([id, ...state.catSections.filter((s) => s.parent === id).map((s) => s.id)]);
  let s = state;
  if (!s.catSections.some((x) => x.id === OTHER_SECTION)) s = addSection(addSection(s, 'Divers', null, 'cs-divers'), 'Autre', 'cs-divers', OTHER_SECTION);
  return {
    ...s,
    catSections: s.catSections.filter((x) => !gone.has(x.id)),
    catItems: s.catItems.map((i) => (gone.has(i.section) ? { ...i, section: OTHER_SECTION } : i)),
  };
}

export function addCatalogItem(state: AppState, name: string, section: string): AppState {
  const n = name.trim();
  if (!n || findItem(state, n)) return state;
  return { ...state, catItems: [...state.catItems, { id: 'ci-' + uid(), name: capital(n), section, uses: 0 }] };
}

export function updateCatalogItem(state: AppState, id: string, patch: Partial<Pick<CatItem, 'name' | 'section'>>): AppState {
  const name = patch.name?.trim();
  return {
    ...state,
    // Changé de rayon : il arrive à la fin du nouveau
    catItems: state.catItems.map((i) => (i.id === id ? { ...i, ...patch, name: name || i.name, ...(patch.section && patch.section !== i.section ? { order: undefined } : {}) } : i)),
    // La liste suit le nouveau nom
    shop: name ? state.shop.map((x) => (x.cat === id ? { ...x, name } : x)) : state.shop,
  };
}

export function deleteCatalogItem(state: AppState, id: string): AppState {
  return dropUnusedPhotos({ ...state, catItems: state.catItems.filter((i) => i.id !== id), shop: state.shop.filter((x) => !(x.cat === id && !x.doneAt)) });
}

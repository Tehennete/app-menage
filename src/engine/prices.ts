/*
 * Les prix des courses (option à activer) : chaque prix noté s'ajoute à l'historique de l'article,
 * et le prix retenu est la médiane des derniers prix. Un passage dans un autre magasin, une promo
 * ou une erreur de frappe ne fausse donc pas l'estimation.
 */
import type { AppState, CatItem, PricePoint, ShopItem } from './types';

/** On garde les 12 derniers prix de chaque article. */
/** Prix gardés par article (pour la courbe) ; le prix habituel se calcule sur les 12 derniers. */
const KEEP = 40;
const RECENT = 12;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/** Comment se compte le prix d'un article : à la pièce, au kilo ou au litre. */
export type PriceBasis = 'piece' | 'kg' | 'l';
export const basisOf = (item: CatItem | undefined): PriceBasis => item?.per ?? 'piece';
const pointBasis = (p: PricePoint): PriceBasis => p.per ?? 'piece';

const same = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/**
 * Le prix habituel d'un article (une pièce, un kilo ou un litre) : la médiane de ses derniers prix.
 * Pour une sorte déjà achetée, ses prix à elle ; sinon ceux du même type, puis de la même marque,
 * sinon tous les prix de l'article.
 */
export function usualPrice(item: CatItem | undefined, sort?: { type?: string; brand?: string }): number | null {
  const b = basisOf(item);
  const all = (item?.prices ?? []).filter((p) => pointBasis(p) === b);
  let list = all;
  if (sort?.type || sort?.brand) {
    const steps = [
      all.filter((p) => same(p.type, sort.type) && same(p.brand, sort.brand)),
      sort.type ? all.filter((p) => same(p.type, sort.type)) : [],
      sort.brand ? all.filter((p) => same(p.brand, sort.brand)) : [],
    ];
    list = steps.find((x) => x.length) ?? all;
  }
  list = list.slice(-RECENT);
  return list.length ? median(list.map((p) => p.v)) : null;
}

/**
 * Le dernier prix noté d'un article (une pièce, un kilo ou un litre) : celui qu'on reprend d'une semaine à
 * l'autre, puisqu'il bouge rarement. Même ordre de recherche que le prix habituel (la sorte, son type, sa marque).
 */
export function lastPrice(item: CatItem | undefined, sort?: { type?: string; brand?: string }): number | null {
  const b = basisOf(item);
  const all = (item?.prices ?? []).filter((p) => pointBasis(p) === b);
  let list = all;
  if (sort?.type || sort?.brand) {
    const steps = [
      all.filter((p) => same(p.type, sort.type) && same(p.brand, sort.brand)),
      sort.type ? all.filter((p) => same(p.type, sort.type)) : [],
      sort.brand ? all.filter((p) => same(p.brand, sort.brand)) : [],
    ];
    list = steps.find((x) => x.length) ?? all;
  }
  return list.length ? list[list.length - 1].v : null;
}

/**
 * Lit une quantité : « 2 », « x3 », « 3x » (des pièces), « 500 g », « 1,2 kg » (un poids, en kilos),
 * « 75 cl », « 1 l », « 500 ml » (un volume, en litres). Sinon : une pièce, sans quantité précise.
 */
export function parseQty(qty?: string): { basis: PriceBasis; amount: number; explicit: boolean } {
  const t = (qty ?? '').trim().toLowerCase().replace(/\s+/g, '');
  const m = t.match(/^(?:[x×])?(\d+(?:[.,]\d+)?)(kg|g|l|cl|ml|x|×)?$/);
  if (!m) return { basis: 'piece', amount: 1, explicit: false };
  const n = Number(m[1].replace(',', '.'));
  if (!(n > 0)) return { basis: 'piece', amount: 1, explicit: false };
  switch (m[2]) {
    case 'kg': return { basis: 'kg', amount: n, explicit: true };
    case 'g': return { basis: 'kg', amount: n / 1000, explicit: true };
    case 'l': return { basis: 'l', amount: n, explicit: true };
    case 'cl': return { basis: 'l', amount: n / 100, explicit: true };
    case 'ml': return { basis: 'l', amount: n / 1000, explicit: true };
    default: return { basis: 'piece', amount: n, explicit: true };
  }
}

/** Combien de pièces dans « 2 », « x3 »... ; un poids ou un volume compte pour une. */
export function qtyFactor(qty?: string): number {
  const q = parseQty(qty);
  return q.basis === 'piece' ? q.amount : 1;
}

/** Un poids ou un volume tapé à la caisse : « 650 g », « 0,65 » (en kilos ou litres), « 75 cl »... */
export function normalizeAmount(text: string, basis: 'kg' | 'l'): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, '');
  if (!t) return null;
  const q = parseQty(/^\d+(?:[.,]\d+)?$/.test(t) ? t + (basis === 'kg' ? 'kg' : 'l') : t);
  if (!q.explicit || q.basis !== basis) return null;
  const r = Math.round(q.amount * 1000);
  if (basis === 'kg') return r < 1000 ? `${r}g` : `${String(r / 1000).replace('.', ',')}kg`;
  return r < 1000 ? `${Math.round(r / 10)}cl` : `${String(r / 1000).replace('.', ',')}l`;
}

/** Choisir comment se compte le prix d'un article. */
export const setItemBasis = (state: AppState, itemId: string, basis: PriceBasis): AppState => ({
  ...state,
  catItems: state.catItems.map((i) => {
    if (i.id !== itemId) return i;
    const out: CatItem = { ...i, per: basis === 'piece' ? undefined : basis };
    if (!out.per) delete out.per;
    return out;
  }),
});

/** « l’unité », « /kg », « /L » pour afficher un prix. */
export const basisSuffix = (b: PriceBasis): string => (b === 'kg' ? '/kg' : b === 'l' ? '/L' : '');

export const pricesOn = (state: AppState): boolean => !!state.shopPrefs?.prices;

export const setPricesOn = (state: AppState, on: boolean): AppState => ({ ...state, shopPrefs: { ...state.shopPrefs, prices: on } });

const withPoint = (item: CatItem, point: PricePoint | null, shop?: string): CatItem => {
  let list = (item.prices ?? []).filter((p) => !shop || p.shop !== shop);
  if (point) list = [...list, point].sort((a, b) => a.at - b.at).slice(-KEEP);
  const out: CatItem = { ...item, prices: list };
  if (!list.length) delete out.prices;
  return out;
};

/**
 * Le prix d'une ligne ramené à l'unité de l'article : par pièce (prix ÷ nombre), au kilo ou au litre
 * (prix ÷ poids ou volume). `null` si on ne peut pas encore le calculer (un article au kilo sans poids).
 */
export function unitOfLine(item: CatItem | undefined, qty: string | undefined, price: number): { v: number; per: PriceBasis; amt?: number } | null {
  const b = basisOf(item);
  const q = parseQty(qty);
  if (b === 'piece') return q.basis === 'piece' ? { v: Math.round(price / q.amount), per: b, amt: q.explicit ? q.amount : undefined } : { v: price, per: b };
  return q.basis === b ? { v: Math.round(price / q.amount), per: b, amt: q.amount } : null;
}

/** Le prix payé pour une ligne du panier (null pour l'effacer) ; il rejoint l'historique de l'article. */
export function setLinePrice(state: AppState, shopId: string, price: number | null, now: number): AppState {
  const line = state.shop.find((x) => x.id === shopId);
  if (!line) return state;
  const paid = price && price > 0 ? price : null;
  const shop = state.shop.map((x) => {
    if (x.id !== shopId) return x;
    const next: ShopItem = { ...x, price: paid ?? undefined };
    if (!paid) delete next.price;
    return next;
  });
  let catItems = state.catItems;
  if (line.cat) {
    catItems = catItems.map((i) => {
      if (i.id !== line.cat) return i;
      // Un article sans prix acheté au poids (« 500 g ») passe au kilo, au volume (« 1 l ») au litre
      const q = parseQty(line.qty);
      const item: CatItem = !i.per && !i.prices?.length && q.basis !== 'piece' ? { ...i, per: q.basis as 'kg' | 'l' } : i;
      const u = paid ? unitOfLine(item, line.qty, paid) : null;
      const point: PricePoint | null = u ? { v: u.v, at: line.doneAt ?? now, shop: shopId, ...(u.per !== 'piece' ? { per: u.per } : {}), ...(u.amt ? { amt: u.amt } : {}), ...(line.type ? { type: line.type } : {}), ...(line.brand ? { brand: line.brand } : {}) } : null;
      return withPoint(item, point, shopId);
    });
  }
  return { ...state, shop, catItems };
}

/** La quantité d'une ligne du panier (un poids pesé à la caisse...) ; le prix déjà tapé est recalculé. */
export function setLineQty(state: AppState, shopId: string, qty: string | undefined, now: number): AppState {
  const line = state.shop.find((x) => x.id === shopId);
  if (!line) return state;
  const s = { ...state, shop: state.shop.map((x) => (x.id === shopId ? { ...x, qty } : x)) };
  return line.price ? setLinePrice(s, shopId, line.price, now) : s;
}

/** Ajouter un prix à la main dans le catalogue. */
export const addCatPrice = (state: AppState, itemId: string, price: number, now: number): AppState => ({
  ...state,
  catItems: state.catItems.map((i) => (i.id === itemId ? withPoint(i, { v: price, at: now, ...(i.per ? { per: i.per } : {}) }) : i)),
});

/** Retirer un prix de l'historique (une erreur de frappe...). */
export const removeCatPrice = (state: AppState, itemId: string, at: number): AppState => ({
  ...state,
  catItems: state.catItems.map((i) => {
    if (i.id !== itemId) return i;
    const list = (i.prices ?? []).filter((p) => p.at !== at);
    const out: CatItem = { ...i, prices: list };
    if (!list.length) delete out.prices;
    return out;
  }),
});

/** Ce qu'on achète d'habitude (en kilos, litres ou pièces) : pour estimer quand la liste ne le dit pas. */
function usualAmount(item: CatItem): number | null {
  const b = basisOf(item);
  return median((item.prices ?? []).filter((p) => pointBasis(p) === b && p.amt).slice(-RECENT).map((p) => Math.round(p.amt! * 1000))) ?? null;
}

/**
 * Le prix d'une ligne : ce qui a été payé, sinon le prix habituel × la quantité.
 * Au kilo ou au litre sans poids sur la liste, on prend la quantité achetée d'habitude.
 */
export function linePrice(state: AppState, x: ShopItem): { v: number; paid: boolean } | null {
  if (x.price) return { v: x.price, paid: true };
  return lineFrom(state, x, usualPrice);
}

/** Le prix d'une ligne au dernier prix noté (× la quantité) : ce qu'on propose dans le champ du prix. */
export function lastLinePrice(state: AppState, x: ShopItem): number | null {
  return lineFrom(state, { ...x, price: undefined }, lastPrice)?.v ?? null;
}

function lineFrom(state: AppState, x: ShopItem, unitOf: (item: CatItem | undefined, sort?: { type?: string; brand?: string }) => number | null): { v: number; paid: boolean } | null {
  const item = state.catItems.find((i) => i.id === x.cat);
  const u = unitOf(item, x);
  if (!u || !item) return null;
  const b = basisOf(item);
  const q = parseQty(x.qty);
  if (b === 'piece') return { v: u * (q.basis === 'piece' ? q.amount : 1), paid: false };
  if (q.basis === b) return { v: Math.round(u * q.amount), paid: false };
  const usual = usualAmount(item);
  return usual ? { v: Math.round((u * usual) / 1000), paid: false } : null;
}

/** Le prix à l'unité d'une ligne payée, pour l'afficher (« 3,40 €/kg »). */
export function lineUnit(state: AppState, x: ShopItem): { v: number; per: PriceBasis } | null {
  if (!x.price) return null;
  const u = unitOfLine(state.catItems.find((i) => i.id === x.cat), x.qty, x.price);
  return u && (u.per !== 'piece' || qtyFactor(x.qty) > 1) ? { v: u.v, per: u.per } : null;
}

export interface Estimate {
  /** Total : prix payés + estimations. */
  total: number;
  /** Combien de lignes ont un prix (payé ou estimé). */
  known: number;
  /** Prix réellement notés. */
  paid: number;
  paidTotal: number;
  count: number;
}

export function estimate(state: AppState, items: ShopItem[]): Estimate {
  const out: Estimate = { total: 0, known: 0, paid: 0, paidTotal: 0, count: items.length };
  for (const x of items) {
    const p = linePrice(state, x);
    if (!p) continue;
    out.total += p.v;
    out.known++;
    if (p.paid) {
      out.paid++;
      out.paidTotal += p.v;
    }
  }
  return out;
}

/**
 * Où un prix a été payé : le nom de la dépense du passage en caisse (« Courses Carrefour », « Froumal »…).
 * Les anciens prix se retrouvent par le nom de l'article et l'heure d'achat ; un prix ajouté à la main
 * n'a pas de magasin.
 */
export function priceStore(state: AppState, item: CatItem, p: PricePoint): string | null {
  if (!p.shop) return null;
  const exact = state.expenses.find((e) => e.lines?.includes(p.shop!));
  if (exact) return exact.name;
  const name = item.name.toLowerCase();
  const near = state.expenses
    .filter((e) => e.items?.some((x) => x.toLowerCase().startsWith(name)) && e.at >= p.at - 60_000 && e.at - p.at < 12 * 3_600_000)
    .sort((a, b) => a.at - b.at)[0];
  return near?.name ?? null;
}

/** Les points de la courbe d'un article, dans sa base actuelle, du plus ancien au plus récent. */
export function priceSeries(state: AppState, item: CatItem): { v: number; at: number; store: string | null }[] {
  const b = basisOf(item);
  return (item.prices ?? []).filter((p) => pointBasis(p) === b).map((p) => ({ v: p.v, at: p.at, store: priceStore(state, item, p) }));
}

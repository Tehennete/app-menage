/*
 * Les prix des courses (option à activer) : chaque prix noté s'ajoute à l'historique de l'article,
 * et le prix retenu est la médiane des derniers prix. Un passage dans un autre magasin, une promo
 * ou une erreur de frappe ne fausse donc pas l'estimation.
 */
import type { AppState, CatItem, ShopItem } from './types';

/** On garde les 12 derniers prix de chaque article. */
const KEEP = 12;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/** Le prix habituel d'un article (une unité) : la médiane de ses derniers prix. */
export const usualPrice = (item: CatItem | undefined): number | null => (item?.prices?.length ? median(item.prices.map((p) => p.v)) : null);

/** Combien d'unités dans « 2 », « x3 », « 3x », « ×2 » ; sinon une seule (1 kg, un paquet...). */
export function qtyFactor(qty?: string): number {
  const m = (qty ?? '').trim().toLowerCase().match(/^(?:[x×]\s*)?(\d{1,2})(?:\s*[x×])?$/);
  const n = m ? Number(m[1]) : 1;
  return n >= 1 ? n : 1;
}

export const pricesOn = (state: AppState): boolean => !!state.shopPrefs?.prices;

export const setPricesOn = (state: AppState, on: boolean): AppState => ({ ...state, shopPrefs: { ...state.shopPrefs, prices: on } });

const withPoint = (item: CatItem, point: { v: number; at: number; shop?: string } | null, shop?: string): CatItem => {
  let list = (item.prices ?? []).filter((p) => !shop || p.shop !== shop);
  if (point) list = [...list, point].sort((a, b) => a.at - b.at).slice(-KEEP);
  const out: CatItem = { ...item, prices: list };
  if (!list.length) delete out.prices;
  return out;
};

/** Le prix payé pour une ligne du panier (null pour l'effacer) ; il rejoint l'historique de l'article. */
export function setLinePrice(state: AppState, shopId: string, price: number | null, now: number): AppState {
  const line = state.shop.find((x) => x.id === shopId);
  if (!line) return state;
  const unit = price && price > 0 ? Math.round(price / qtyFactor(line.qty)) : null;
  const shop = state.shop.map((x) => {
    if (x.id !== shopId) return x;
    const next: ShopItem = { ...x, price: unit ? price! : undefined };
    if (!unit) delete next.price;
    return next;
  });
  const catItems = line.cat ? state.catItems.map((i) => (i.id === line.cat ? withPoint(i, unit ? { v: unit, at: line.doneAt ?? now, shop: shopId } : null, shopId) : i)) : state.catItems;
  return { ...state, shop, catItems };
}

/** Ajouter un prix à la main dans le catalogue. */
export const addCatPrice = (state: AppState, itemId: string, price: number, now: number): AppState => ({
  ...state,
  catItems: state.catItems.map((i) => (i.id === itemId ? withPoint(i, { v: price, at: now }) : i)),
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

/** Le prix d'une ligne : ce qui a été payé, sinon le prix habituel × la quantité. */
export function linePrice(state: AppState, x: ShopItem): { v: number; paid: boolean } | null {
  if (x.price) return { v: x.price, paid: true };
  const u = usualPrice(state.catItems.find((i) => i.id === x.cat));
  return u ? { v: u * qtyFactor(x.qty), paid: false } : null;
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

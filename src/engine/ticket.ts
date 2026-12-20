/*
 * Les articles d'un ancien ticket de courses (une dépense faite depuis le panier) : on corrige une quantité, une
 * sorte, un article coché à la place d'un autre, on retire une ligne ou on ajoute un oubli. Le prix noté suit
 * la ligne, et la liste lisible de la dépense (`items`) reste à jour.
 */
import type { AppState, Expense, PersonId, ShopItem } from './types';
import { addCatalogItem, findItem, guessSection, setLineSort, splitVariant, type SortInput } from './catalog';
import { lineLabel, parseItem } from './together';
import { setLinePrice, setLineQty } from './prices';
import { uid } from './actions';

/** Le libellé d'une ligne dans la dépense : « Lait (bio) x2 ». */
export const ticketLabel = (x: ShopItem): string => `${lineLabel(x)}${x.qty ? ` ${x.qty}` : ''}`;

/** Les lignes d'un ticket encore présentes dans la liste (les très anciennes ont pu être effacées). */
export function ticketLines(state: AppState, e: Expense | undefined): ShopItem[] {
  const byId = new Map(state.shop.map((x) => [x.id, x]));
  return (e?.lines ?? []).map((id) => byId.get(id)).filter((x): x is ShopItem => !!x);
}

/** Remet la liste lisible du ticket d'accord avec ses lignes (une ligne effacée garde son ancien libellé). */
export function refreshTicket(state: AppState, expId: string): AppState {
  const byId = new Map(state.shop.map((x) => [x.id, x]));
  return {
    ...state,
    expenses: state.expenses.map((e) => {
      if (e.id !== expId || !e.lines) return e;
      const items = e.lines.map((id, i) => {
        const x = byId.get(id);
        return x ? ticketLabel(x) : e.items?.[i] ?? '';
      });
      return items.join('\u0000') === (e.items ?? []).join('\u0000') ? e : { ...e, items };
    }),
  };
}

/** L'article du catalogue pour un nom (créé dans le rayon deviné s'il n'existe pas encore). */
function catFor(state: AppState, name: string): { state: AppState; id: string } {
  let s = state;
  if (!findItem(s, name)) s = addCatalogItem(s, name, guessSection(s, name));
  return { state: s, id: findItem(s, name)!.id };
}

export interface TicketEdit {
  /** Un autre article (coché à la place du bon) : le prix noté passe à celui-ci. */
  name?: string;
  qty?: string;
  sort?: SortInput;
}

/** Corrige une ligne d'un ticket. */
export function editTicketLine(state: AppState, expId: string, lineId: string, edit: TicketEdit, now: number): AppState {
  const line = state.shop.find((x) => x.id === lineId);
  if (!line) return state;
  let s = state;
  const price = line.price ?? null;
  const name = edit.name?.trim();
  if (name && name.toLowerCase() !== line.name.toLowerCase()) {
    // On retire le prix de l'ancien article, on change d'article, puis le prix rejoint le nouveau
    s = setLinePrice(s, lineId, null, now);
    const c = catFor(s, name);
    const item = c.state.catItems.find((i) => i.id === c.id)!;
    s = { ...c.state, shop: c.state.shop.map((x) => (x.id === lineId ? { ...x, name: item.name, cat: item.id } : x)) };
    if (price) s = setLinePrice(s, lineId, price, now);
  }
  if (edit.qty !== undefined) {
    const q = edit.qty.trim() || undefined;
    if (q !== line.qty) s = setLineQty(s, lineId, q, now);
  }
  if (edit.sort) s = setLineSort(s, lineId, edit.sort);
  return refreshTicket(s, expId);
}

/** Retire une ligne d'un ticket (et son prix de l'historique de l'article). */
export function removeTicketLine(state: AppState, expId: string, lineId: string, now: number): AppState {
  const s = setLinePrice(state, lineId, null, now);
  return {
    ...s,
    shop: s.shop.filter((x) => x.id !== lineId),
    expenses: s.expenses.map((e) => {
      if (e.id !== expId || !e.lines) return e;
      const i = e.lines.indexOf(lineId);
      if (i < 0) return e;
      return { ...e, lines: e.lines.filter((_, k) => k !== i), items: (e.items ?? []).filter((_, k) => k !== i) };
    }),
  };
}

/**
 * Ajoute un article oublié à un ticket : « lait x2 », « steak végétal (falafels / Garden Gourmet) ». La ligne est
 * achetée le jour du ticket et déjà rangée. Renvoie l'id de la nouvelle ligne.
 */
export function addTicketLine(state: AppState, expId: string, text: string, by: PersonId | null, now: number): { state: AppState; id: string | null } {
  const e = state.expenses.find((x) => x.id === expId);
  const { name: raw, qty } = parseItem(text);
  const v = splitVariant(raw);
  if (!e || !v.name.trim()) return { state, id: null };
  const c = catFor(state, v.name);
  let s = c.state;
  const item = s.catItems.find((i) => i.id === c.id)!;
  // Achetée au moment du ticket (pour la courbe des prix et le bilan), pas aujourd'hui
  const at = e.at || now;
  const line: ShopItem = { id: uid(), name: item.name, aisle: 'autre', by, at, doneAt: at, doneBy: e.paidBy, cleared: true, cat: item.id, ...(qty ? { qty } : {}) };
  s = {
    ...s,
    shop: [...s.shop, line],
    catItems: s.catItems.map((i) => (i.id === item.id ? { ...i, uses: i.uses + 1, lastAt: Math.max(i.lastAt ?? 0, at) } : i)),
    expenses: s.expenses.map((x) => (x.id === expId ? { ...x, lines: [...(x.lines ?? []), line.id], items: [...(x.items ?? []), ticketLabel(line)] } : x)),
  };
  if (v.type || v.brand) s = setLineSort(s, line.id, v);
  return { state: refreshTicket(s, expId), id: line.id };
}

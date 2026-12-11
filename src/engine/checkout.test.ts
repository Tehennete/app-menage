import { describe, expect, it } from 'vitest';
import { ensureTags, saveExpense } from './finance';
import { cartSummary, clearBought, inCart, lastCheckout } from './together';
import type { AppState } from './types';

const NOW = 1_800_000_000_000;
const state = (): AppState =>
  ({
    people: [{ id: 'h', name: 'Hugo' }, { id: 'j', name: 'Jennifer' }],
    shop: [
      { id: 'a', name: 'Bananes', aisle: 'frais', by: 'h', at: NOW - 9e5, doneAt: NOW - 6e5, doneBy: 'j' },
      { id: 'b', name: 'Lait', qty: '2', aisle: 'frais', by: 'h', at: NOW - 9e5, doneAt: NOW - 5e5, doneBy: 'j' },
      { id: 'c', name: 'Piles', aisle: 'maison', by: 'j', at: NOW - 9e5, doneAt: NOW - 4e5, doneBy: 'h' },
      { id: 'd', name: 'Pain', aisle: 'frais', by: 'j', at: NOW - 9e5 },
    ],
    expenses: [],
    tags: [],
    finance: { currency: 'EUR' },
  }) as unknown as AppState;

describe('passer en caisse', () => {
  it('résume le panier : articles avec quantité, et qui a le plus acheté', () => {
    const c = cartSummary(state(), NOW);
    expect(c.items.sort()).toEqual(['Bananes', 'Lait 2', 'Piles']);
    expect(c.buyer).toBe('j');
  });

  it('la dépense garde le contenu du panier, et le panier se vide', () => {
    const s0 = state();
    const { items, buyer } = cartSummary(s0, NOW);
    const s = clearBought(saveExpense(ensureTags(s0), { kind: 'depense', name: 'Courses', date: '2027-01-15', amount: 2340, currency: 'EUR', rate: 1, paidBy: buyer!, tag: 'tag-courses', split: { mode: 'egal', people: ['h', 'j'] }, items }, 'j', NOW));
    expect(inCart(s, NOW)).toHaveLength(0);
    expect(s.shop.find((x) => x.id === 'd')?.doneAt).toBeUndefined();
    const last = lastCheckout(s)!;
    expect(last).toMatchObject({ name: 'Courses', amount: 2340, paidBy: 'j', tag: 'tag-courses' });
    expect(last.items).toHaveLength(3);
  });
});

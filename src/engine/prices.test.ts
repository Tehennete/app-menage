import { describe, expect, it } from 'vitest';
import { addCatPrice, estimate, median, qtyFactor, removeCatPrice, setLinePrice, usualPrice } from './prices';
import type { AppState } from './types';

const base = (): AppState =>
  ({
    catItems: [{ id: 'lait', name: 'Lait', section: 's', uses: 3 }, { id: 'pain', name: 'Pain', section: 's', uses: 2 }],
    shop: [
      { id: 'a', name: 'Lait', qty: 'x2', aisle: 'frais', by: null, at: 1, doneAt: 10, cat: 'lait' },
      { id: 'b', name: 'Pain', aisle: 'frais', by: null, at: 1, cat: 'pain' },
      { id: 'c', name: 'Truc', aisle: 'autre', by: null, at: 1 },
    ],
    shopPrefs: { favCount: 10, prices: true },
  }) as unknown as AppState;

describe('prix des courses', () => {
  it('médiane et quantités', () => {
    expect(median([300, 100, 200])).toBe(200);
    expect(median([100, 200, 900, 250])).toBe(225);
    expect(median([])).toBeNull();
    expect(qtyFactor('x2')).toBe(2);
    expect(qtyFactor('3')).toBe(3);
    expect(qtyFactor('1kg')).toBe(1);
    expect(qtyFactor(undefined)).toBe(1);
  });

  it('un prix payé donne le prix à l’unité, corrigeable sans doublon', () => {
    let s = setLinePrice(base(), 'a', 230, 20);
    expect(s.shop[0].price).toBe(230);
    expect(s.catItems[0].prices).toEqual([{ v: 115, at: 10, shop: 'a' }]);
    s = setLinePrice(s, 'a', 250, 21);
    expect(s.catItems[0].prices).toEqual([{ v: 125, at: 10, shop: 'a' }]);
    s = setLinePrice(s, 'a', null, 22);
    expect(s.catItems[0].prices).toBeUndefined();
    expect(s.shop[0].price).toBeUndefined();
  });

  it('un autre magasin ou une promo ne fausse pas le prix habituel', () => {
    let s = base();
    for (const [v, at] of [[110, 1], [115, 2], [112, 3], [60, 4], [210, 5]]) s = addCatPrice(s, 'lait', v, at);
    expect(usualPrice(s.catItems[0])).toBe(112);
    s = removeCatPrice(s, 'lait', 5);
    expect(s.catItems[0].prices).toHaveLength(4);
  });

  it('estime la liste : prix payés, sinon habituels × quantité', () => {
    let s = addCatPrice(base(), 'pain', 130, 1);
    s = addCatPrice(s, 'lait', 110, 1);
    expect(estimate(s, s.shop)).toEqual({ total: 220 + 130, known: 2, paid: 0, paidTotal: 0, count: 3 });
    s = setLinePrice(s, 'a', 240, 30);
    // la médiane du lait est maintenant celle de 110 et 120
    expect(estimate(s, s.shop)).toMatchObject({ total: 240 + 130, paid: 1, paidTotal: 240 });
  });
});

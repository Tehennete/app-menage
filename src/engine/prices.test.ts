import { describe, expect, it } from 'vitest';
import { addCatPrice, estimate, lastLinePrice, lastPrice, linePrice, lineUnit, median, normalizeAmount, parseQty, qtyFactor, removeCatPrice, setItemBasis, setLinePrice, setLineQty, usualPrice } from './prices';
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
    expect(s.catItems[0].prices).toEqual([{ v: 115, at: 10, shop: 'a', amt: 2 }]);
    s = setLinePrice(s, 'a', 250, 21);
    expect(s.catItems[0].prices).toEqual([{ v: 125, at: 10, shop: 'a', amt: 2 }]);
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

describe('dernier prix repris', () => {
  it('le dernier prix noté, pas la médiane, et pour la bonne sorte', () => {
    let s = base();
    for (const [v, at] of [[110, 1], [115, 2], [130, 3]]) s = addCatPrice(s, 'lait', v, at);
    expect(lastPrice(s.catItems[0])).toBe(130);
    // × la quantité de la ligne (x2), même si la ligne a déjà un prix
    expect(lastLinePrice(s, s.shop[0])).toBe(260);
    expect(lastLinePrice(s, { ...s.shop[0], price: 999 })).toBe(260);
    // Une sorte : ses prix à elle d'abord
    s = { ...s, catItems: s.catItems.map((i) => (i.id === 'lait' ? { ...i, prices: [...(i.prices ?? []), { v: 200, at: 4, brand: 'Bio' }] } : i)) };
    expect(lastPrice(s.catItems[0], { brand: 'Bio' })).toBe(200);
    expect(lastPrice(s.catItems[0], { brand: 'Autre' })).toBe(200);
    // Sans prix ou sans article du catalogue : rien
    expect(lastLinePrice(s, s.shop[1])).toBeNull();
    expect(lastLinePrice(s, s.shop[2])).toBeNull();
  });
});

describe('prix au kilo et au litre', () => {
  const veg = (): AppState =>
    ({
      catItems: [{ id: 'tom', name: 'Tomates', section: 's', uses: 1 }, { id: 'jus', name: 'Jus', section: 's', uses: 1, per: 'l' }],
      shop: [
        { id: 'a', name: 'Tomates', qty: '500g', aisle: 'fruits', by: null, at: 1, doneAt: 10, cat: 'tom' },
        { id: 'b', name: 'Tomates', aisle: 'fruits', by: null, at: 2, cat: 'tom' },
        { id: 'c', name: 'Jus', qty: '75cl', aisle: 'boissons', by: null, at: 3, cat: 'jus' },
      ],
      shopPrefs: { favCount: 10, prices: true },
    }) as unknown as AppState;

  it('lit les quantités', () => {
    expect(parseQty('500g')).toEqual({ basis: 'kg', amount: 0.5, explicit: true });
    expect(parseQty('1,5 kg')).toEqual({ basis: 'kg', amount: 1.5, explicit: true });
    expect(parseQty('75cl')).toEqual({ basis: 'l', amount: 0.75, explicit: true });
    expect(parseQty('x3')).toEqual({ basis: 'piece', amount: 3, explicit: true });
    expect(parseQty('un paquet')).toEqual({ basis: 'piece', amount: 1, explicit: false });
    expect(qtyFactor('500g')).toBe(1);
    expect(normalizeAmount('650 g', 'kg')).toBe('650g');
    expect(normalizeAmount('1,2', 'kg')).toBe('1,2kg');
    expect(normalizeAmount('0,75', 'l')).toBe('75cl');
    expect(normalizeAmount('3', 'kg')).toBe('3kg');
    expect(normalizeAmount('x2', 'kg')).toBeNull();
  });

  it('un article acheté au poids passe au kilo, et le prix est ramené au kilo', () => {
    let s = setLinePrice(veg(), 'a', 170, 20);
    expect(s.catItems[0].per).toBe('kg');
    expect(s.catItems[0].prices).toEqual([{ v: 340, at: 10, shop: 'a', per: 'kg', amt: 0.5 }]);
    expect(usualPrice(s.catItems[0])).toBe(340);
    expect(lineUnit(s, s.shop[0])).toEqual({ v: 340, per: 'kg' });
    // sur la liste sans poids : on estime avec la quantité habituelle (500 g)
    expect(linePrice(s, s.shop[1])).toEqual({ v: 170, paid: false });
    // avec un poids : prix au kilo × poids
    s = { ...s, shop: s.shop.map((x) => (x.id === 'b' ? { ...x, qty: '2kg' } : x)) };
    expect(linePrice(s, s.shop[1])).toEqual({ v: 680, paid: false });
  });

  it('au litre ; poids ajouté après coup ; changement de base', () => {
    let s = setLinePrice(veg(), 'c', 150, 20);
    expect(s.catItems[1].prices).toEqual([{ v: 200, at: 20, shop: 'c', per: 'l', amt: 0.75 }]);
    // un article au kilo payé sans poids : pas de prix au kilo tant qu'on ne pèse pas
    s = setItemBasis(s, 'tom', 'kg');
    s = setLinePrice(s, 'b', 300, 30);
    expect(s.catItems[0].prices).toBeUndefined();
    s = setLineQty(s, 'b', '1,5kg', 31);
    expect(s.catItems[0].prices).toEqual([{ v: 200, at: 31, shop: 'b', per: 'kg', amt: 1.5 }]);
    // repasser à la pièce : les prix au kilo ne comptent plus
    s = setItemBasis(s, 'tom', 'piece');
    expect(usualPrice(s.catItems[0])).toBeNull();
    expect(estimate(s, s.shop).paidTotal).toBe(450);
  });
});

describe('courbe des prix', () => {
  it('retrouve le magasin de chaque prix', async () => {
    const { priceStore, priceSeries } = await import('./prices');
    const s = {
      catItems: [{ id: 'ban', name: 'Bananes', section: 's', uses: 1, prices: [
        { v: 180, at: 1000, shop: 'l1' },
        { v: 199, at: 5_000_000, shop: 'l2' },
        { v: 210, at: 9_000_000 },
      ] }],
      expenses: [
        { id: 'e1', name: 'Carrefour', items: ['Bananes x3'], lines: ['l1'], at: 2000 },
        { id: 'e2', name: 'Froumal', items: ['Bananes', 'Lait'], at: 5_100_000 },
      ],
      shop: [], shopPrefs: { favCount: 10 },
    } as unknown as AppState;
    const item = s.catItems[0];
    expect(priceStore(s, item, item.prices![0])).toBe('Carrefour');
    expect(priceStore(s, item, item.prices![1])).toBe('Froumal');
    expect(priceStore(s, item, item.prices![2])).toBeNull();
    expect(priceSeries(s, item).map((p) => p.store)).toEqual(['Carrefour', 'Froumal', null]);
  });

  it('garde 40 prix mais le prix habituel ne regarde que les 12 derniers', () => {
    let s = base();
    for (let i = 0; i < 30; i++) s = addCatPrice(s, 'lait', i < 18 ? 100 : 200, i + 1);
    expect(s.catItems[0].prices!.length).toBe(30);
    expect(usualPrice(s.catItems[0])).toBe(200);
  });
});

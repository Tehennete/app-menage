import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import { addFromCatalog, addTyped, addVariantLine, ensureCatalog, findItem, forgetVariant, openLinesOf, setLineVariant } from './catalog';
import { linePrice, setLinePrice } from './prices';
import { cartSummary, toggleBought } from './together';

const T = 1_000_000;
const fresh = () => ensureCatalog({ ...seedState('2026-12-07'), shopPrefs: { favCount: 10, prices: true } });

describe('plusieurs sortes du même article', () => {
  it('« steak végétal (falafels) x2 » : l’article, sa sorte et la quantité', () => {
    let s = addTyped(fresh(), 'steak végétal (Garden Gourmet) x2, steak végétal (falafels)', 'p1', T);
    const item = findItem(s, 'steak végétal')!;
    expect(openLinesOf(s, item.id).map((x) => [x.name, x.variant, x.qty ?? ''])).toEqual([
      ['Steak végétal', 'Garden Gourmet', 'x2'],
      ['Steak végétal', 'falafels', ''],
    ]);
    // Compté une seule fois pour les favoris, et les sortes sont retenues
    expect(findItem(s, 'steak végétal')!.uses).toBe(1);
    expect(findItem(s, 'steak végétal')!.variants).toEqual(['falafels', 'Garden Gourmet']);
    // Retaper la même sorte change sa quantité, sans doublon
    s = addTyped(s, 'steak végétal (garden gourmet) x3', 'p1', T + 5);
    expect(openLinesOf(s, item.id).map((x) => x.qty ?? '')).toEqual(['x3', '']);
  });

  it('une ligne sans sorte prend la première sorte donnée', () => {
    let s = addTyped(fresh(), 'steak végétal', 'p1', T);
    const id = findItem(s, 'steak végétal')!.id;
    s = addFromCatalog(s, id, 'p1', T + 1, undefined, 'Herta');
    expect(openLinesOf(s, id).map((x) => x.variant)).toEqual(['Herta']);
  });

  it('« une autre sorte » ajoute une ligne juste après, et la sorte se change', () => {
    let s = addTyped(fresh(), 'steak végétal, lait', 'p1', T);
    const line = s.shop[0];
    const r = addVariantLine(s, line.id, 'p2', T + 1, 'Falafels');
    s = r.state;
    expect(s.shop.map((x) => x.name + (x.variant ? ' · ' + x.variant : ''))).toEqual(['Steak végétal', 'Steak végétal · Falafels', 'Lait']);
    s = setLineVariant(s, line.id, 'Garden Gourmet');
    s = setLineVariant(s, r.id!, '  ');
    expect(s.shop.map((x) => x.variant ?? '')).toEqual(['Garden Gourmet', '', '']);
    expect(findItem(s, 'steak végétal')!.variants).toEqual(['Garden Gourmet', 'Falafels']);
    s = forgetVariant(s, line.cat!, 'Falafels');
    expect(findItem(s, 'steak végétal')!.variants).toEqual(['Garden Gourmet']);
  });

  it('chaque sorte a son prix habituel', () => {
    let s = addTyped(fresh(), 'steak végétal (Garden), steak végétal (Falafels)', 'p1', T);
    const [a, b] = s.shop;
    s = toggleBought(toggleBought(s, a.id, 'p1', T + 1), b.id, 'p1', T + 1);
    s = setLinePrice(s, a.id, 450, T + 2);
    s = setLinePrice(s, b.id, 300, T + 2);
    expect(cartSummary(s, T + 3).items).toEqual(['Steak végétal (Garden)', 'Steak végétal (Falafels)']);
    // La semaine suivante : le prix de chaque sorte, et la moyenne pour une sorte jamais achetée
    s = addTyped({ ...s, shop: [] }, 'steak végétal (garden) x2, steak végétal (falafels), steak végétal (Nouveau)', 'p1', T + 10);
    expect(s.shop.map((x) => linePrice(s, x)?.v)).toEqual([900, 300, 375]);
  });
});

import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import {
  addFromCatalog, addTyped, addVariantLine, deleteCatalogItem, ensureCatalog, findItem, forgetSort, migrateSorts, openLinesOf, ownPhoto, photoOf, setLineSort, setPhoto, sortLabel,
} from './catalog';
import { linePrice, setLinePrice } from './prices';
import { cartSummary, toggleBought } from './together';
import type { AppState } from './types';

const T = 1_000_000;
const fresh = () => ensureCatalog({ ...seedState('2026-12-07'), shopPrefs: { favCount: 10, prices: true } });
const sorts = (s: AppState, name: string) => (findItem(s, name)!.sorts ?? []).map(sortLabel);

describe('plusieurs sortes du même article : type et marque', () => {
  it('« steak végétal (falafels / Garden Gourmet) x2 » : l’article, le type, la marque et la quantité', () => {
    let s = addTyped(fresh(), 'steak végétal (nature / Garden Gourmet) x2, steak végétal (falafels)', 'p1', T);
    const item = findItem(s, 'steak végétal')!;
    expect(openLinesOf(s, item.id).map((x) => [x.name, x.type, x.brand, x.qty ?? ''])).toEqual([
      ['Steak végétal', 'nature', 'Garden Gourmet', 'x2'],
      ['Steak végétal', 'falafels', undefined, ''],
    ]);
    expect(findItem(s, 'steak végétal')!.uses).toBe(1);
    expect(sorts(s, 'steak végétal')).toEqual(['falafels', 'nature · Garden Gourmet']);
    // Retaper la même sorte change sa quantité, sans doublon
    s = addTyped(s, 'steak végétal (Nature / garden gourmet) x3', 'p1', T + 5);
    expect(openLinesOf(s, item.id).map((x) => x.qty ?? '')).toEqual(['x3', '']);
  });

  it('une ligne sans sorte prend la première sorte donnée', () => {
    let s = addTyped(fresh(), 'steak végétal', 'p1', T);
    const id = findItem(s, 'steak végétal')!.id;
    s = addFromCatalog(s, id, 'p1', T + 1, undefined, { brand: 'Herta' });
    expect(openLinesOf(s, id).map((x) => sortLabel(x))).toEqual(['Herta']);
  });

  it('« une autre sorte » ajoute une ligne juste après ; type et marque se changent', () => {
    let s = addTyped(fresh(), 'steak végétal, lait', 'p1', T);
    const line = s.shop[0];
    const r = addVariantLine(s, line.id, 'p2', T + 1, { type: 'Falafels' });
    s = r.state;
    expect(s.shop.map((x) => [x.name, sortLabel(x)])).toEqual([['Steak végétal', ''], ['Steak végétal', 'Falafels'], ['Lait', '']]);
    s = setLineSort(s, line.id, { type: ' nature ', brand: 'Garden Gourmet' });
    s = setLineSort(s, r.id!, { type: '', brand: '  ' });
    expect(s.shop.map((x) => [x.type, x.brand])).toEqual([['nature', 'Garden Gourmet'], [undefined, undefined], [undefined, undefined]]);
    expect(sorts(s, 'steak végétal')).toEqual(['nature · Garden Gourmet', 'Falafels']);
    s = forgetSort(s, line.cat!, { type: 'falafels' });
    expect(sorts(s, 'steak végétal')).toEqual(['nature · Garden Gourmet']);
  });

  it('chaque sorte a son prix habituel, sinon celui du même type ou de la même marque', () => {
    let s = addTyped(fresh(), 'steak végétal (nature / Garden), steak végétal (falafels / Herta)', 'p1', T);
    const [a, b] = s.shop;
    s = toggleBought(toggleBought(s, a.id, 'p1', T + 1), b.id, 'p1', T + 1);
    s = setLinePrice(s, a.id, 450, T + 2);
    s = setLinePrice(s, b.id, 300, T + 2);
    expect(cartSummary(s, T + 3).items).toEqual(['Steak végétal (nature, Garden)', 'Steak végétal (falafels, Herta)']);
    s = addTyped({ ...s, shop: [] }, 'steak végétal (nature / garden) x2, steak végétal (falafels / Lidl), steak végétal (/ Garden), steak végétal (épinards / Bio)', 'p1', T + 10);
    expect(s.shop.map((x) => linePrice(s, x)?.v)).toEqual([900, 300, 450, 375]);
  });

  it('reprend les « sortes » d’avant comme types', () => {
    const base = addTyped(fresh(), 'steak végétal', 'p1', T);
    const old = {
      ...base,
      shop: base.shop.map((x) => ({ ...x, variant: 'falafels' })),
      catItems: base.catItems.map((i) => (i.id === base.shop[0].cat ? { ...i, variants: ['falafels', 'Herta'], prices: [{ v: 300, at: T, var: 'falafels' }] } : i)),
    } as unknown as AppState;
    const s = migrateSorts(old);
    expect(s.shop.map((x) => [x.type, 'variant' in x])).toEqual([['falafels', false]]);
    const item = findItem(s, 'steak végétal')!;
    expect(item.sorts?.map(sortLabel)).toEqual(['falafels', 'Herta']);
    expect(item.prices).toEqual([{ v: 300, at: T, type: 'falafels' }]);
    expect('variants' in item).toBe(false);
    expect(migrateSorts(s)).toBe(s);
  });
});

describe('photos des articles', () => {
  it('une photo par article, une par sorte, et la sorte sans photo montre celle de l’article', () => {
    let s = addTyped(fresh(), 'steak végétal (falafels / Herta), steak végétal (nature)', 'p1', T);
    const id = findItem(s, 'steak végétal')!.id;
    s = setPhoto(s, id, undefined, 'data:image/webp;base64,ARTICLE', T, 'ph-a');
    s = setPhoto(s, id, { type: 'Falafels', brand: 'herta' }, 'data:image/webp;base64,HERTA', T, 'ph-h');
    const [h, n] = openLinesOf(s, id);
    expect(photoOf(s, id, h)).toBe('data:image/webp;base64,HERTA');
    expect(photoOf(s, id, n)).toBe('data:image/webp;base64,ARTICLE');
    expect(ownPhoto(s, id, n)).toBeNull();
    // L'ordre des sortes ne bouge pas quand on met une photo
    expect(sorts(s, 'steak végétal')).toEqual(['nature', 'falafels · Herta']);
    // Remplacer ou enlever une photo ne laisse pas de photo orpheline
    s = setPhoto(s, id, { type: 'falafels', brand: 'Herta' }, 'data:image/webp;base64,HERTA2', T + 1, 'ph-h2');
    expect(s.photos!.map((p) => p.id)).toEqual(['ph-a', 'ph-h2']);
    s = setPhoto(s, id, undefined, null, T + 2);
    expect(s.photos!.map((p) => p.id)).toEqual(['ph-h2']);
    s = forgetSort(s, id, { type: 'falafels', brand: 'Herta' });
    expect(s.photos).toEqual([]);
    // Une photo sur une sorte encore inconnue l'ajoute aux sortes
    s = setPhoto(s, id, { brand: 'Lidl' }, 'data:x', T + 3, 'ph-l');
    expect(sorts(s, 'steak végétal')).toEqual(['Lidl', 'nature']);
    s = deleteCatalogItem(s, id);
    expect(s.photos).toEqual([]);
  });
});

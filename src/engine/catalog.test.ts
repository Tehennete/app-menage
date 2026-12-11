import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import {
  OTHER_SECTION, addCatalogItem, addFromCatalog, addSection, addTyped, defaultCatalog, deleteSection, ensureCatalog, favorites,
  findItem, guessSection, isOnList, normName, removeFromList, sectionPath, suggest, updateCatalogItem,
} from './catalog';
import { addShopItems, toggleBought } from './together';

const T = 1_000_000;
const fresh = () => ensureCatalog(seedState('2026-12-07'));

describe('catalogue de courses', () => {
  it('a un catalogue de départ rangé en sections et sous-sections', () => {
    const s = fresh();
    const banane = findItem(s, 'banane')!;
    expect(banane.name).toBe('Bananes');
    expect(sectionPath(s, banane.section).map((x) => x.name)).toEqual(['Alimentation', 'Fruits']);
    expect(sectionPath(s, findItem(s, 'Batteries')!.section).map((x) => x.name)).toEqual(['Électroménager et bricolage', 'Entretien']);
    // Deux appareils qui le créent chacun de leur côté ont les mêmes identifiants
    expect(defaultCatalog().items.map((i) => i.id)).toEqual(defaultCatalog().items.map((i) => i.id));
    expect(normName('Œufs')).toBe(normName('oeuf'));
  });

  it('ce qui est tapé est retrouvé ou enregistré dans le catalogue', () => {
    let s = addTyped(fresh(), 'banane, 2 baguettes, poireaux, truc bizarre', 'p1', T);
    expect(s.shop.map((x) => [x.name, x.qty ?? ''])).toEqual([['Bananes', ''], ['Baguette', '2'], ['Poireaux', ''], ['Truc bizarre', '']]);
    expect(sectionPath(s, findItem(s, 'poireaux')!.section).map((x) => x.name)).toEqual(['Alimentation', 'Légumes']);
    expect(findItem(s, 'truc bizarre')!.section).toBe(OTHER_SECTION);
    expect(guessSection(s, 'Ampoule E27')).toBe('cs-elec-entretien');
    // Une fois enregistré, il revient en un toucher, sans doublon
    const truc = findItem(s, 'truc bizarre')!.id;
    s = addFromCatalog(s, truc, 'p2', T + 10);
    expect(s.shop.filter((x) => x.cat === truc)).toHaveLength(1);
    expect(isOnList(s, truc)).toBe(true);
    s = removeFromList(s, truc);
    expect(isOnList(s, truc)).toBe(false);
  });

  it('les favoris sont les articles les plus souvent mis sur la liste', () => {
    let s = fresh();
    const lait = findItem(s, 'lait')!.id;
    for (let i = 0; i < 3; i++) {
      s = addFromCatalog(s, lait, 'p1', T + i);
      s = toggleBought(s, s.shop[s.shop.length - 1].id, 'p1', T + i);
    }
    s = addTyped(s, 'pain', 'p1', T + 5);
    expect(favorites(s, 5).map((i) => i.name)).toEqual(['Lait', 'Pain']);
    expect(favorites(s, 1).map((i) => i.name)).toEqual(['Lait']);
    expect(suggest(s, 'poi').every((i) => normName(i.name).startsWith('poi'))).toBe(true);
    expect(suggest(s, 'lai').map((i) => i.name)).toContain('Lait'); // acheté, donc de nouveau proposé

  });

  it('se modifie : sections, articles, et la liste suit', () => {
    let s = addSection(fresh(), 'Apéro', 'cs-alim', 'cs-apero');
    s = addCatalogItem(s, 'olives', 'cs-apero');
    s = addCatalogItem(s, 'Olives', 'cs-apero'); // pas de doublon
    expect(s.catItems.filter((i) => normName(i.name) === 'olive')).toHaveLength(1);
    const olives = findItem(s, 'olives')!.id;
    s = addFromCatalog(s, olives, 'p1', T);
    s = updateCatalogItem(s, olives, { name: 'Olives vertes' });
    expect(s.shop.find((x) => x.cat === olives)?.name).toBe('Olives vertes');
    s = deleteSection(s, 'cs-apero');
    expect(findItem(s, 'olives vertes')!.section).toBe(OTHER_SECTION);
  });

  it("reprend l'ancienne liste (avant le catalogue)", () => {
    let s = addShopItems(seedState('2026-12-07'), 'lait, croquettes, gadget', 'p1', T);
    s = toggleBought(s, s.shop[0].id, 'p1', T + 1);
    s = ensureCatalog(s);
    expect(s.shop.every((x) => x.cat)).toBe(true);
    expect(findItem(s, 'lait')!.uses).toBe(1);
    expect(findItem(s, 'gadget')!.section).toBe(OTHER_SECTION);
  });
});

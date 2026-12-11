import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import {
  addNote, addShopItems, addWish, clearBought, guessAisle, guessWishKind, inCart, markRead, parseItem, pickWish,
  pruneTogether, toggleBought, toggleHeart, toggleLike, unreadNotes, usualItems,
} from './together';

const T0 = new Date('2026-12-07T10:00:00').getTime();
const H = 3_600_000;

describe('courses', () => {
  it('range les articles, lit les quantités et ne double pas', () => {
    expect(guessAisle('Croquettes chat')).toBe('animaux');
    expect(guessAisle('tomates cerise')).toBe('fruits');
    expect(guessAisle('Lait demi-écrémé')).toBe('frais');
    expect(guessAisle('Liquide vaisselle')).toBe('maison');
    expect(guessAisle('Truc bizarre')).toBe('autre');
    expect(parseItem('2 baguettes')).toEqual({ qty: '2', name: 'baguettes' });
    expect(parseItem('lait x3')).toEqual({ name: 'lait', qty: 'x3' });
    expect(parseItem('farine 1kg')).toEqual({ name: 'farine', qty: '1kg' });
    let s = seedState('2026-12-07');
    s = addShopItems(s, 'lait, 2 baguettes\ncroquettes', 'p1', T0);
    s = addShopItems(s, 'Lait x2', 'p2', T0 + 1);
    expect(s.shop.map((x) => [x.name, x.qty ?? '', x.aisle])).toEqual([['Lait', 'x2', 'frais'], ['Baguettes', '2', 'epicerie'], ['Croquettes', '', 'animaux']]);
  });

  it('panier, habituels et rangement', () => {
    let s = addShopItems(seedState('2026-12-07'), 'lait, pain, PQ', 'p1', T0);
    const [lait, pain] = s.shop;
    s = toggleBought(s, lait.id, 'p2', T0 + H);
    s = toggleBought(s, pain.id, 'p2', T0 + H);
    expect(inCart(s, T0 + 2 * H).map((x) => x.name)).toEqual(['Lait', 'Pain']);
    expect(inCart(s, T0 + 13 * H)).toHaveLength(0);
    s = clearBought(s);
    expect(inCart(s, T0 + 2 * H)).toHaveLength(0);
    expect(usualItems(s).map((x) => x.name).sort()).toEqual(['Lait', 'Pain']);
    // Racheter : le lait revient avec son rayon, et sort des habituels
    s = addShopItems(s, 'lait', 'p1', T0 + 5 * H);
    expect(usualItems(s).map((x) => x.name)).toEqual(['Pain']);
    // Plus d'un an plus tard, on ne garde que le dernier achat de chaque article
    s = toggleBought(s, s.shop[s.shop.length - 1].id, 'p1', T0 + 6 * H);
    const pruned = pruneTogether(s, T0 + 410 * 24 * H);
    expect(pruned.shop.filter((x) => x.name === 'Lait')).toHaveLength(1);
    expect(pruned.shop.some((x) => x.name === 'PQ' && !x.doneAt)).toBe(true);
  });
});

describe('envies', () => {
  it('devine le genre, compte les « moi aussi » et tire au sort', () => {
    expect(guessWishKind('Aller au concert de swing')).toBe('sortie');
    expect(guessWishKind('Tester le resto libanais')).toBe('resto');
    expect(guessWishKind('Week-end à Lyon')).toBe('voyage');
    let s = addWish(seedState('2026-12-07'), 'Expo au Mucem', 'p1', T0);
    s = addWish(s, 'Regarder Dune 3', 'p2', T0 + 1);
    s = toggleLike(s, s.wishes[0].id, 'p2');
    expect(s.wishes[0].likes).toEqual(['p1', 'p2']);
    expect(pickWish(s, null, () => 0)?.text).toBe('Expo au Mucem');
    expect(pickWish(s, ['film'], () => 0.99)?.text).toBe('Regarder Dune 3');
    expect(pickWish(s, ['voyage'])).toBeNull();
  });
});

describe('petits mots', () => {
  it("s'affichent à qui ils sont destinés jusqu'à être lus", () => {
    let s = addNote(seedState('2026-12-07'), 'p1', 'p2', 'Bonne journée !', T0);
    s = addNote(s, 'p2', null, 'Pense au pain', T0 + 1);
    expect(unreadNotes(s, 'p2').map((n) => n.text)).toEqual(['Bonne journée !']);
    expect(unreadNotes(s, 'p1').map((n) => n.text)).toEqual(['Pense au pain']);
    s = toggleHeart(s, s.notes[0].id, 'p2');
    expect(unreadNotes(s, 'p2')).toHaveLength(0);
    expect(s.notes[0].hearts).toEqual(['p2']);
    s = markRead(s, s.notes[1].id, 'p1');
    expect(pruneTogether(s, T0 + 61 * 24 * H).notes).toHaveLength(0);
    expect(pruneTogether(s, T0 + 10 * 24 * H).notes).toHaveLength(2);
  });
});

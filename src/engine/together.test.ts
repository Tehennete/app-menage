import { describe, expect, it } from 'vitest';
import { seedState } from './actions';
import {
  addNote, addShopItems, addWish, clearBought, guessAisle, guessWishKind, inCart, markRead, noteReaders, noteWaiting, parseItem, pickWish,
  pruneTogether, todayNotes, toggleBought, toggleHeart, toggleLike, unreadNotes, usualItems,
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
  it("sur l'écran Aujourd'hui : les mots reçus non lus, et les miens avec leur état", () => {
    let s = addNote(seedState('2026-12-07'), 'p1', 'p2', 'Bonne journée !', T0);
    const mine = s.notes[0];
    expect(noteReaders(s, mine)).toEqual(['p2']);
    expect(noteWaiting(s, mine)).toEqual(['p2']);
    // Celle qui l'a écrit le voit, en attente ; celle qui le reçoit le voit, à lire
    expect(todayNotes(s, 'p1', T0 + H)).toEqual({ received: [], sent: [mine] });
    expect(todayNotes(s, 'p2', T0 + H)).toEqual({ received: [mine], sent: [] });
    // Pas lu : il reste affiché trois jours chez celle qui l'a écrit, puis s'efface de l'écran
    expect(todayNotes(s, 'p1', T0 + 2 * 24 * H).sent).toHaveLength(1);
    expect(todayNotes(s, 'p1', T0 + 4 * 24 * H).sent).toHaveLength(0);
    // Lu : le mot s'enlève des deux côtés, tout de suite
    s = markRead(s, mine.id, 'p2');
    expect(noteWaiting(s, s.notes[0])).toEqual([]);
    expect(todayNotes(s, 'p2', T0 + H)).toEqual({ received: [], sent: [] });
    expect(todayNotes(s, 'p1', T0 + H)).toEqual({ received: [], sent: [] });
    // Un mot pour tout le monde attend chacun des autres ; les plus récents d'abord, pas plus de trois reçus
    for (let i = 0; i < 5; i++) s = addNote(s, 'p2', null, 'Mot ' + i, T0 + 100 + i);
    expect(todayNotes(s, 'p1', T0 + H).received.map((n) => n.text)).toEqual(['Mot 4', 'Mot 3', 'Mot 2']);
    // Un mot lu laisse sa place au suivant ; un mot non lu de la veille reste tant qu'il n'est pas lu
    const read4 = markRead(s, s.notes.find((n) => n.text === 'Mot 4')!.id, 'p1');
    expect(todayNotes(read4, 'p1', T0 + H).received.map((n) => n.text)).toEqual(['Mot 3', 'Mot 2', 'Mot 1']);
    expect(todayNotes(s, 'p1', T0 + 30 * H).received).toHaveLength(3);
    const allRead = s.notes.reduce((acc, n) => markRead(acc, n.id, 'p1'), s);
    expect(todayNotes(allRead, 'p1', T0 + H).received).toEqual([]);
    // Un mot pour tout le monde, à trois : il reste chez celle qui l'a écrit tant que tout le monde ne l'a pas lu
    let trio = { ...seedState('2026-12-07'), people: [...seedState('2026-12-07').people, { id: 'p3', name: 'Sam', fur: 'gris' as const }] };
    trio = addNote(trio, 'p1', null, 'À tous', T0);
    trio = markRead(trio, trio.notes[0].id, 'p2');
    expect(todayNotes(trio, 'p1', T0 + H).sent).toHaveLength(1);
    expect(todayNotes(trio, 'p2', T0 + H).received).toEqual([]);
    expect(todayNotes(trio, 'p3', T0 + H).received).toHaveLength(1);
    trio = markRead(trio, trio.notes[0].id, 'p3');
    expect(todayNotes(trio, 'p1', T0 + H).sent).toEqual([]);
    // Seul au foyer, un mot n'attend personne
    const solo = { ...s, people: s.people.map((p) => (p.id === 'p2' ? { ...p, left: true } : p)) };
    expect(todayNotes(addNote(solo, 'p1', null, 'À moi-même', T0), 'p1', T0 + H).sent).toEqual([]);
  });
});

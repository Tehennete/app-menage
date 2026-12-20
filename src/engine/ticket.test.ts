import { describe, expect, it } from 'vitest';
import type { AppState } from './types';
import { addTicketLine, editTicketLine, removeTicketLine, ticketLines } from './ticket';
import { setLinePrice } from './prices';

const base = (): AppState =>
  ({
    catSections: [{ id: 's', name: 'Alimentation', parent: null, order: 0 }],
    catItems: [
      { id: 'lait', name: 'Lait', section: 's', uses: 3 },
      { id: 'avoine', name: "Lait d'avoine", section: 's', uses: 1 },
      { id: 'pain', name: 'Pain', section: 's', uses: 2 },
    ],
    shop: [
      { id: 'a', name: 'Lait', qty: 'x2', aisle: 'frais', by: null, at: 1, doneAt: 10, cleared: true, cat: 'lait' },
      { id: 'b', name: 'Pain', aisle: 'frais', by: null, at: 1, doneAt: 10, cleared: true, cat: 'pain' },
    ],
    expenses: [{ id: 'e', kind: 'depense', name: 'Courses', date: '2026-12-20', amount: 410, currency: 'EUR', rate: 1, paidBy: 'h', tag: null, split: { mode: 'egal', people: ['h'] }, by: null, at: 10, items: ['Lait x2', 'Pain'], lines: ['a', 'b'] }],
    shopPrefs: { favCount: 10, prices: true },
    photos: [],
  }) as unknown as AppState;

const exp = (s: AppState) => s.expenses[0];

describe("articles d'un ancien ticket", () => {
  it('la quantité et la sorte se corrigent, le libellé suit, le prix à l’unité aussi', () => {
    let s = setLinePrice(base(), 'a', 240, 20);
    s = editTicketLine(s, 'e', 'a', { qty: 'x3', sort: { brand: 'Bio' } }, 30);
    expect(exp(s).items).toEqual(['Lait (Bio) x3', 'Pain']);
    expect(s.catItems.find((i) => i.id === 'lait')!.prices).toEqual([{ v: 80, at: 10, shop: 'a', amt: 3, brand: 'Bio' }]);
  });

  it('un article coché à la place d’un autre : le prix passe au bon article', () => {
    let s = setLinePrice(base(), 'a', 240, 20);
    s = editTicketLine(s, 'e', 'a', { name: "lait d'avoine" }, 30);
    expect(s.shop.find((x) => x.id === 'a')).toMatchObject({ name: "Lait d'avoine", cat: 'avoine', price: 240 });
    expect(s.catItems.find((i) => i.id === 'lait')!.prices).toBeUndefined();
    expect(s.catItems.find((i) => i.id === 'avoine')!.prices).toHaveLength(1);
    expect(exp(s).items).toEqual(["Lait d'avoine x2", 'Pain']);
  });

  it('un nom inconnu crée l’article dans le catalogue', () => {
    const s = editTicketLine(base(), 'e', 'b', { name: 'Brioche' }, 30);
    expect(s.catItems.some((i) => i.name === 'Brioche')).toBe(true);
    expect(exp(s).items![1]).toBe('Brioche');
  });

  it('retirer une ligne : hors du ticket, et son prix hors de l’historique', () => {
    let s = setLinePrice(base(), 'b', 170, 20);
    s = removeTicketLine(s, 'e', 'b', 30);
    expect(exp(s).lines).toEqual(['a']);
    expect(exp(s).items).toEqual(['Lait x2']);
    expect(s.shop.some((x) => x.id === 'b')).toBe(false);
    expect(s.catItems.find((i) => i.id === 'pain')!.prices).toBeUndefined();
  });

  it('ajouter un oubli : acheté le jour du ticket, déjà rangé, avec sa sorte', () => {
    const r = addTicketLine(base(), 'e', 'steak végétal (falafels / Garden Gourmet) x2', 'h', 99);
    const line = r.state.shop.find((x) => x.id === r.id)!;
    expect(line).toMatchObject({ name: 'Steak végétal', qty: 'x2', doneAt: 10, cleared: true, doneBy: 'h', type: 'falafels', brand: 'Garden Gourmet' });
    expect(exp(r.state).lines).toEqual(['a', 'b', r.id]);
    expect(exp(r.state).items!.at(-1)).toBe('Steak végétal (falafels, Garden Gourmet) x2');
    expect(ticketLines(r.state, exp(r.state))).toHaveLength(3);
    // Un nom vide n'ajoute rien
    expect(addTicketLine(base(), 'e', '  ', 'h', 99).id).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { DECOS, SEASONS } from './season';
import { SPRITES } from './seasonArt';
import { CARD_KINDS, LEDGE, ROWS, ROW_KINDS, compose, decoCss } from './seasonDeco';

const seasons = SEASONS.map((s) => s.id);
const styles = DECOS.map((d) => d.id);

describe('objets de saison', () => {
  it('chaque dessin est un rectangle, et chaque lettre a sa couleur', () => {
    for (const season of seasons) {
      const ids = new Set<string>();
      for (const sp of SPRITES[season]) {
        const where = `${season}/${sp.id}`;
        expect([where, ids.has(sp.id)]).toEqual([where, false]);
        ids.add(sp.id);
        expect([where, new Set(sp.rows.map((r) => r.length)).size]).toEqual([where, 1]);
        for (const ch of sp.rows.join('')) if (ch !== '.') expect([where, ch, /^[0-9a-f]{6}$/.test(sp.pal[ch] ?? '')]).toEqual([where, ch, true]);
        // Tout tient dans le calque : 8 rangées au-dessus du cadre et 2 dessus pour ce qui est posé, 6 dessous pour ce qui pend
        expect([where, sp.rows.length <= (sp.hang ? ROWS - LEDGE - 1 : LEDGE + 2)]).toEqual([where, true]);
        // Aucune rangée vide en bas d'un objet posé : il flotterait au-dessus du cadre (sauf ce qui vole)
        if (!sp.hang && !sp.bare) expect([where, /[^.]/.test(sp.rows[sp.rows.length - 1])]).toEqual([where, true]);
      }
    }
  });

  it('chaque thème a de quoi varier : des objets pour les cartes, de petits pour les lignes, et son chat curieux', () => {
    for (const season of seasons) {
      const standing = SPRITES[season].filter((sp) => !sp.hang && !sp.water && !sp.peek);
      expect([season, standing.length >= 6]).toEqual([season, true]);
      expect([season, standing.filter((sp) => sp.rows.length <= 7).length >= 3]).toEqual([season, true]);
      expect([season, SPRITES[season].filter((sp) => sp.peek).length >= 1]).toEqual([season, true]);
    }
    expect(SPRITES.ete.some((sp) => sp.water)).toBe(true);
    expect(SPRITES.halloween.some((sp) => sp.hang)).toBe(true);
  });
});

describe('décors des cadres', () => {
  it('quatre styles, et pour chaque thème une feuille de style toujours identique', () => {
    expect(styles).toEqual(['paysage', 'touches', 'cartes', 'coins']);
    for (const season of seasons) {
      for (const style of styles) {
        const css = decoCss(season, style);
        expect(decoCss(season, style)).toBe(css);
        expect([season, style, css.length < 24_000]).toEqual([season, style, true]);
        // Toutes les images citées existent
        const defined = new Set([...css.matchAll(/--di(\d+):url/g)].map((m) => m[1]));
        for (const m of css.matchAll(/var\(--di(\d+)\)/g)) expect([season, style, m[1], defined.has(m[1])]).toEqual([season, style, m[1], true]);
        // Tout est remis à zéro avant les règles par rang : une ligne dans une carte n'hérite pas du décor de la carte
        expect(css).toContain(':root[data-deco] .screen :is(.card,.row){--d-dep:none');
      }
    }
  });

  it('aucun cadre ne ressemble à son voisin : les rangs portent des décors différents', () => {
    for (const season of seasons) {
      const { cards, rows } = compose(season, 'paysage');
      expect(cards.length).toBe(CARD_KINDS);
      expect(rows.length).toBe(ROW_KINDS);
      const key = (c: (typeof cards)[number]) => JSON.stringify(c);
      expect([season, new Set(cards.map(key)).size]).toEqual([season, CARD_KINDS]);
      expect([season, new Set(rows.map(key)).size >= ROW_KINDS - 1]).toEqual([season, true]);
      // Deux objets d'une même carte ne sont jamais le même
      for (const c of cards) expect(new Set(c.items.map((i) => i.img)).size).toBe(c.items.length);
    }
  });

  it('chaque style tient sa promesse', () => {
    for (const season of seasons) {
      const paysage = compose(season, 'paysage');
      expect([season, paysage.cards.every((c) => c.dep?.repeat)]).toEqual([season, true]);
      const touches = compose(season, 'touches');
      expect([season, [...touches.cards, ...touches.rows].every((c) => !c.dep)]).toEqual([season, true]);
      expect([season, touches.rows.filter((c) => c.items.length).length]).toEqual([season, 3]);
      const cartes = compose(season, 'cartes');
      expect([season, cartes.rows.every((c) => !c.dep && !c.items.length)]).toEqual([season, true]);
      expect([season, cartes.cards.every((c) => c.dep && c.items.length >= 2)]).toEqual([season, true]);
      expect(decoCss(season, 'cartes')).not.toContain('.row:nth-child');
      const coins = compose(season, 'coins');
      expect([season, coins.cards.every((c) => c.dep && !c.dep.repeat)]).toEqual([season, true]);
      expect([season, coins.cards.map((c) => c.dep?.x)]).toEqual([season, ['0px', '100%', '0px', '100%', '0px']]);
    }
  });

  it("l'été, la mer bouge et le sable non ; seul l'été a des vagues", () => {
    const { cards, rows } = compose('ete', 'paysage');
    expect(cards.filter((c) => c.dep?.tide).length).toBeGreaterThan(0);
    expect(cards.filter((c) => c.dep && !c.dep.tide).length).toBeGreaterThan(0);
    // Une ligne sur trois reste sèche
    expect(rows.filter((c) => !c.dep).length).toBeGreaterThanOrEqual(2);
    for (const season of seasons.filter((s) => s !== 'ete')) expect(decoCss(season, 'paysage')).not.toContain('deco-tide');
  });
});

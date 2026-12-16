import { describe, expect, it } from 'vitest';
import { SEASONS } from './season';
import { SPRITES } from './seasonArt';
import { CARD_KINDS, LEDGE, MIXES, ROWS, ROW_KINDS, compose, decoCss } from './seasonDeco';

const seasons = SEASONS.map((s) => s.id);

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
  it('pour chaque thème, une feuille de style toujours identique et complète', () => {
    for (const season of seasons) {
      const css = decoCss(season);
      expect(decoCss(season)).toBe(css);
      expect([season, css.length < 40_000]).toEqual([season, true]);
      // Toutes les images citées existent
      const defined = new Set([...css.matchAll(/--di(\d+):url/g)].map((m) => m[1]));
      for (const m of css.matchAll(/var\(--di(\d+)\)/g)) expect([season, m[1], defined.has(m[1])]).toEqual([season, m[1], true]);
      // Tout est remis à zéro avant les règles par rang : une ligne dans une carte n'hérite pas du décor de la carte
      expect(css).toContain(':root[data-deco] .screen :is(.card,.row){--d-dep:none');
    }
  });

  it('aucun cadre ne ressemble à son voisin : les rangs portent des décors différents', () => {
    for (const season of seasons) {
      const { cards, rows } = compose(season);
      expect(cards.length).toBe(CARD_KINDS);
      expect(rows.length).toBe(ROW_KINDS);
      const key = (c: (typeof cards)[number]) => JSON.stringify(c);
      expect([season, new Set(cards.map(key)).size]).toEqual([season, CARD_KINDS]);
      // Les tâches décorées le sont toutes différemment (les autres ne portent rien)
      const decorated = rows.filter((c) => c.dep || c.items.length);
      expect([season, new Set(decorated.map(key)).size]).toEqual([season, decorated.length]);
      // Deux objets d'une même carte ne sont jamais le même
      for (const c of cards) expect(new Set(c.items.map((i) => i.img)).size).toBe(c.items.length);
    }
  });

  it('le décor reste léger : pas de neige sur tous les cadres, et des tâches qui ne portent rien', () => {
    for (const season of seasons) {
      const { cards, rows } = compose(season);
      // Quatre cartes sur sept portent un dépôt, les trois autres seulement des objets posés
      expect([season, cards.map((c) => !!c.dep)]).toEqual([season, [true, false, true, false, true, false, true]]);
      expect([season, cards.every((c) => c.items.length >= 1)]).toEqual([season, true]);
      // Sur onze tâches : trois avec un dépôt, trois avec un objet seul, cinq sans rien
      expect([season, rows.filter((c) => c.dep).length]).toEqual([season, 3]);
      expect([season, rows.filter((c) => !c.dep && c.items.length).length]).toEqual([season, 3]);
      expect([season, rows.filter((c) => !c.dep && !c.items.length).length]).toEqual([season, 5]);
    }
  });

  it('le dépôt ne prend jamais deux fois la même forme : congère à gauche, butte, coins, congère à droite', () => {
    for (const season of seasons.filter((s) => s !== 'ete')) {
      const { cards, rows, hero } = compose(season);
      expect([season, cards.map((c) => c.dep?.form ?? '')]).toEqual([season, ['gauche', '', 'butte', '', 'coins', '', 'droite']]);
      expect([season, rows.flatMap((c) => (c.dep ? [c.dep.form] : []))]).toEqual([season, ['droite', 'butte', 'gauche']]);
      // La première carte de la page est coiffée d'un bout à l'autre, d'un motif qui se répète
      expect([season, hero.form, hero.layers.map((l) => l.repeat)]).toEqual([season, 'chape', [true]]);
      // Les tas ne se répètent pas le long du bord, et aucune image de dépôt ne sert deux fois
      const piles = [...cards, ...rows].flatMap((c) => c.dep?.layers ?? []);
      expect([season, piles.every((l) => !l.repeat)]).toEqual([season, true]);
      const imgs = [...piles, ...hero.layers].map((l) => l.img);
      expect([season, new Set(imgs).size]).toEqual([season, imgs.length]);
      // Une congère tient à son coin, une butte est quelque part sur le bord
      expect(cards[0].dep!.layers[0].pos).toBe('0 0');
      expect(cards[6].dep!.layers[0].pos).toBe('100% 0');
      expect(cards[4].dep!.layers.map((l) => l.pos)).toEqual(['0 0', '100% 0']);
      expect(cards[2].dep!.layers[0].pos).toMatch(/^[2-8]\d% 0$/);
    }
  });

  it("d'une page à l'autre les rangs tournent, et la première carte garde sa chape", () => {
    for (const season of seasons) {
      const css = decoCss(season);
      const { cards, rows } = compose(season);
      for (let mix = 1; mix < MIXES; mix++) {
        const scope = `:root[data-deco] [data-mix="${mix}"] .screen`;
        // Le rang 1 d'un autre mélange porte ce que le rang 4 (cartes) ou 5 (lignes) porte dans le premier
        const card = css.split('\n').find((r) => r.startsWith(`${scope} .card:nth-child(${CARD_KINDS}n+1){`))!;
        const base = css.split('\n').find((r) => r.startsWith(`:root[data-deco] .screen .card:nth-child(${CARD_KINDS}n+${((mix * 3) % CARD_KINDS) + 1}){`))!;
        expect([season, mix, card.slice(card.indexOf('{'))]).toEqual([season, mix, base.slice(base.indexOf('{'))]);
        // Un rang nu dans ce mélange efface ce que le premier y avait posé
        rows.forEach((first, k) => {
          const here = rows[(k + mix * 4) % ROW_KINDS];
          const rule = css.split('\n').find((r) => r.startsWith(`${scope} .row:nth-child(${ROW_KINDS}n+${k + 1}){`));
          const bare = !here.dep && !here.items.length;
          const firstBare = !first.dep && !first.items.length;
          expect([season, mix, k, !!rule]).toEqual([season, mix, k, !(bare && firstBare)]);
          if (rule && bare) expect(rule).toContain('{--d-dep:none;');
        });
      }
      expect(cards.length).toBe(CARD_KINDS);
      // La règle de la première carte vient en dernier : elle l'emporte sur son rang, sans toucher à ses objets
      const last = css.split('\n').at(-1)!;
      expect(last.startsWith(':root[data-deco] .screen>.card:not(.card~.card){--d-dep:var(--di')).toBe(true);
      expect(last).not.toContain('--d-img');
      // Les motifs répétés glissent d'une page à l'autre
      expect(last).toContain('var(--d-shift, 0px)');
    }
  });

  it("l'été, la mer bouge et le sable non ; seul l'été a des vagues", () => {
    const { cards, rows, hero } = compose('ete');
    // Les cartes comme les lignes montrent les deux : de la mer sur un rang, du sable en tas sur les autres
    for (const list of [cards, rows]) {
      expect(list.filter((c) => c.dep?.tide).length).toBe(1);
      expect(list.filter((c) => c.dep && !c.dep.tide).length).toBeGreaterThanOrEqual(2);
    }
    // La première carte de la page est coiffée par la mer
    expect([hero.form, hero.tide, hero.layers[0].pos]).toEqual(['mer', true, 'var(--d-depx) 0']);
    for (const season of seasons.filter((s) => s !== 'ete')) expect(decoCss(season)).not.toContain('deco-tide');
  });
});

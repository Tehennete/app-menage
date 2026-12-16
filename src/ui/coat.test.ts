import { describe, expect, it } from 'vitest';
import type { Coat, Species } from '../engine/types';
import { COAT_IDS, catArt, coatDef, coatLabel, coatUi } from './catArt';
import { DEFAULT_LOOK, EYE_IDS, HAIRS, MOTIFS, PATCHES, TINT_IDS, encodeCoat, isCustom, lookLabel, lookOf, parseCoat } from './coat';
import { smallPet } from './petSmall';

const SPECIES: Species[] = ['chat', 'chien', 'lapin', 'rongeur', 'oiseau', 'tortue'];
/** Les couleurs d'une tête : chaque lettre du dessin remplacée par sa teinte. */
const colors = (coat: Coat, species: Species = 'chat') => {
  const { rows, pal } = catArt(coat, 'normal', 'aucun', species);
  return rows.map((r) => [...r].map((ch) => (ch === '.' ? '' : pal[ch])));
};

describe('pelage sur mesure', () => {
  it("s'écrit en une courte chaîne et se relit à l'identique", () => {
    const look = { motif: 'tigre', base: 'roux', marks: 'brun', patches: 'plastron', patch: 'blanc', patch2: 'noir', eyes: 'vert', hair: 'long' } as const;
    const code = encodeCoat(look);
    expect(code).toBe('c:tigre:roux:brun:plastron:blanc:noir:vert:l');
    expect(isCustom(code)).toBe(true);
    expect(parseCoat(code)).toEqual(look);
    expect(lookLabel(look)).toBe('Tigré roux, museau et front blanc, poil long, yeux verts');
    expect(coatLabel(code)).toBe(lookLabel(look));
    // Toutes les combinaisons de motif, de taches, de poil et d'yeux font l'aller-retour
    for (const m of MOTIFS) for (const p of PATCHES) for (const h of HAIRS) for (const e of EYE_IDS) {
      const l = { ...DEFAULT_LOOK, motif: m.id, patches: p.id, hair: h.id, eyes: e };
      expect(parseCoat(encodeCoat(l))).toEqual(l);
    }
  });

  it('un mot inconnu ou une chaîne abîmée ne casse rien : le réglage de base prend sa place', () => {
    expect(parseCoat('roux')).toBeNull();
    expect(parseCoat('c:zebre:fuchsia:or:partout:x:y:laser:z')).toEqual({ ...DEFAULT_LOOK, motif: 'tigre', base: 'gris', marks: 'ombre' });
    expect(parseCoat('c:')).toEqual(DEFAULT_LOOK);
    // Dessiné quand même, sur toutes les espèces
    for (const sp of SPECIES) expect(catArt('c:zebre' as Coat, 'ok', 'aucun', sp).rows).toHaveLength(16);
    expect(coatDef('inconnu' as Coat)).toBe(coatDef('gris'));
  });

  it('chaque modèle se redit avec les mêmes mots, et donne presque le même dessin', () => {
    for (const preset of COAT_IDS) {
      const look = lookOf(preset);
      expect([preset, parseCoat(encodeCoat(look))]).toEqual([preset, look]);
      const a = colors(preset).flat();
      const b = colors(encodeCoat(look)).flat();
      const same = a.filter((c, i) => c.toLowerCase() === b[i].toLowerCase()).length / a.length;
      // Les contours, les yeux et les motifs sont aux mêmes endroits ; seules quelques teintes voisines diffèrent
      expect([preset, a.map((c) => !!c)]).toEqual([preset, b.map((c) => !!c)]);
      expect([preset, same > 0.6]).toEqual([preset, true]);
    }
    expect(lookOf('roux')).toMatchObject({ motif: 'tigre', base: 'roux', patches: 'museau' });
    expect(lookOf('calico')).toMatchObject({ patches: 'deux', patch: 'roux', patch2: 'noir' });
  });

  it('le motif, les taches, les couleurs et les yeux se voient sur la tête', () => {
    const base = { ...DEFAULT_LOOK, motif: 'uni', base: 'blanc' } as const;
    const plain = colors(encodeCoat(base));
    const differs = (other: string[][]) => other.flat().filter((c, i) => c !== plain.flat()[i]).length;
    for (const m of MOTIFS.filter((x) => x.id !== 'uni')) expect([m.id, differs(colors(encodeCoat({ ...base, motif: m.id, marks: 'noir' }))) >= 6]).toEqual([m.id, true]);
    for (const p of PATCHES.filter((x) => x.id !== 'aucune')) expect([p.id, differs(colors(encodeCoat({ ...base, patches: p.id, patch: 'roux', patch2: 'noir' }))) >= 6]).toEqual([p.id, true]);
    // Deux côtés : deux couleurs de taches, toutes deux présentes
    const two = colors(encodeCoat({ ...base, patches: 'deux', patch: 'roux', patch2: 'noir' })).flat();
    expect(two.includes('#F2994A') && two.includes('#3A3550')).toBe(true);
    // Une tache recouvre le motif qu'elle croise : le museau blanc d'un tigré reste blanc
    const tabby = colors(encodeCoat({ ...DEFAULT_LOOK, base: 'roux', patches: 'plastron', patch: 'blanc' }));
    expect(tabby[12][11]).toBe('#F4F0FF');
    // Yeux vairons : un œil bleu à gauche, doré à droite
    const odd = catArt(encodeCoat({ ...base, eyes: 'vairons' }));
    expect(odd.pal.E).toBe('#4FA8FF');
    expect(odd.pal.X).toBe('#FFD34D');
    expect(odd.rows[8].slice(0, 12)).toContain('E');
    expect(odd.rows[8].slice(12)).toContain('X');
    expect(odd.rows[8].slice(12)).not.toContain('E');
    // Chaque couleur de fond donne sa teinte
    for (const t of TINT_IDS) expect(new Set(colors(encodeCoat({ ...base, base: t })).flat()).size).toBeGreaterThan(4);
  });

  it('le poil long élargit les joues, sauf pour l’oiseau et la tortue', () => {
    const wide = (coat: Coat, sp: Species) => catArt(coat, 'normal', 'aucun', sp).rows[10].replace(/[.H]/g, '').length;
    const short = encodeCoat({ ...DEFAULT_LOOK, hair: 'court' });
    const long = encodeCoat({ ...DEFAULT_LOOK, hair: 'long' });
    // Deux pixels de plus de chaque côté, à la hauteur des joues
    for (const sp of ['chat', 'lapin', 'rongeur'] as Species[]) expect([sp, wide(long, sp) - wide(short, sp)]).toEqual([sp, 4]);
    for (const sp of ['oiseau', 'tortue'] as Species[]) expect([sp, wide(long, sp) - wide(short, sp)]).toEqual([sp, 0]);
  });

  it('toutes les lettres du dessin ont une couleur, pour toutes les espèces et toutes les humeurs', () => {
    const coats = [encodeCoat({ ...DEFAULT_LOOK, motif: 'point', patches: 'deux', eyes: 'vairons', hair: 'long' }), encodeCoat({ ...DEFAULT_LOOK, motif: 'ecaille', patches: 'oeil' }), encodeCoat({ ...DEFAULT_LOOK, motif: 'tachete', patches: 'cote' })];
    for (const coat of coats) for (const sp of SPECIES) for (const mood of ['normal', 'ok', 'todo', 'urgent', 'sleep'] as const) {
      const { rows, pal } = catArt(coat, mood, 'couronne', sp);
      expect(new Set(rows.map((r) => r.length))).toEqual(new Set([24]));
      for (const ch of new Set(rows.join(''))) if (ch !== '.') expect([sp, mood, ch, /^#[0-9a-f]{6}$/i.test(pal[ch] ?? '')]).toEqual([sp, mood, ch, true]);
    }
  });

  it('le petit animal des pièces porte les mêmes couleurs', () => {
    const tints = (coat: Coat, sp: Species = 'chat') => new Set(smallPet(coat, 'Mimi', 0, sp).flat().filter(Boolean).map((c) => c.toLowerCase()));
    const roux = tints(encodeCoat({ ...DEFAULT_LOOK, motif: 'tigre', base: 'roux', marks: 'brun', patches: 'plastron', patch: 'blanc', eyes: 'vert' }));
    for (const c of ['#f2994a', '#9a6a45', '#f4f0ff', '#8fe0a0']) expect([c, roux.has(c)]).toEqual([c, true]);
    const calico = tints(encodeCoat({ ...DEFAULT_LOOK, motif: 'uni', base: 'blanc', patches: 'deux', patch: 'roux', patch2: 'noir' }));
    expect(calico.has('#f2994a') && calico.has('#3a3550')).toBe(true);
    // Un modèle tout fait reste dessiné comme avant
    expect(tints('roux').has('#c96f23')).toBe(true);
    for (const sp of SPECIES) expect(smallPet(encodeCoat(DEFAULT_LOOK), 'Rex', 1, sp).length).toBeGreaterThan(10);
  });

  it('la couleur des barres d’une personne reste lisible, même avec un pelage sombre', () => {
    expect(coatUi(encodeCoat({ ...DEFAULT_LOOK, base: 'noir' }))).toBe('#B9B2D6');
    expect(coatUi(encodeCoat({ ...DEFAULT_LOOK, base: 'roux' }))).toBe('#F2994A');
    expect(coatUi('roux')).toBe('#F2994A');
  });
});

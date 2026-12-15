import { describe, expect, it } from 'vitest';
import type { Species } from '../engine/types';
import { ACCESSORY_IDS, COAT_IDS, catArt } from './catArt';
import { SH, SW, smallPet } from './petSmall';
import { ACTIVITY_IDEAS, OUTING_PLACES, SPECIES, VACCINS, speciesLabel } from '../engine/health';
import { aboutSpecies } from '../engine/actions';

const ALL: Species[] = ['chat', 'chien', 'lapin', 'rongeur', 'oiseau', 'tortue'];
const POSES = ['marche', 'trot', 'debout', 'assis', 'pain', 'dodo', 'toilette', 'gratte', 'etire', 'guette', 'bond', 'atterrit', 'dos', 'petrit', 'herisse', 'renifle', 'salut', 'ebroue'];

describe('animaux', () => {
  it('chaque espèce a son nom, ses soins et sa tête, distincte des autres', () => {
    expect(SPECIES.map((s) => s.id)).toEqual(ALL);
    const heads = new Set<string>();
    for (const sp of ALL) {
      expect(speciesLabel(sp).length).toBeGreaterThan(2);
      expect(ACTIVITY_IDEAS[sp].length).toBeGreaterThan(2);
      expect(OUTING_PLACES[sp].length).toBeGreaterThan(0);
      expect(Array.isArray(VACCINS[sp])).toBe(true);
      const a = catArt('gris', 'normal', 'aucun', sp);
      expect(a.rows.length).toBe(16);
      expect(a.rows.every((r) => r.length === 24)).toBe(true);
      // Toutes les couleurs utilisées existent dans la palette
      for (const ch of new Set(a.rows.join(''))) if (ch !== '.') expect([sp, ch, typeof a.pal[ch]]).toEqual([sp, ch, 'string']);
      heads.add(a.rows.join('\n'));
    }
    // Oiseau et tortue ont la même tête ronde, au bec près : six têtes différentes
    expect(heads.size).toBe(6);
  });

  it('les accessoires se posent sur toutes les têtes', () => {
    expect(ACCESSORY_IDS.length).toBe(17);
    for (const acc of ACCESSORY_IDS) for (const sp of ALL) {
      const a = catArt('roux', 'ok', acc, sp);
      for (const ch of new Set(a.rows.join(''))) if (ch !== '.') expect([acc, ch, typeof a.pal[ch]]).toEqual([acc, ch, 'string']);
      if (acc !== 'aucun') expect([acc, sp, a.rows.join('') !== catArt('roux', 'ok', 'aucun', sp).rows.join('')]).toEqual([acc, sp, true]);
    }
  });

  it('chaque espèce a son petit animal pour toutes les poses et tous les pelages', () => {
    for (const sp of ALL) {
      for (const name of POSES) for (let k = 0; k < 4; k++) {
        const img = smallPet('gris', name, k, sp);
        expect(img.length).toBe(SH);
        expect(img.every((r) => r.length === SW)).toBe(true);
        expect([sp, name, img.flat().filter(Boolean).length > 20]).toEqual([sp, name, true]);
      }
      for (const fur of COAT_IDS) expect(smallPet(fur, 'marche', 1, sp).flat().some(Boolean)).toBe(true);
    }
    // L'oiseau et la tortue ne ressemblent pas au chat
    const flat = (sp: Species) => smallPet('gris', 'debout', 0, sp).map((r) => r.join(',')).join('\n');
    expect(new Set(ALL.map(flat)).size).toBe(6);
  });

  it('les tâches se relient à la bonne espèce', () => {
    expect(aboutSpecies('Nettoyer le clapier', 'lapin')).toBe(true);
    expect(aboutSpecies('Nettoyer la volière', 'oiseau')).toBe(true);
    expect(aboutSpecies('Nettoyer le terrarium', 'tortue')).toBe(true);
    expect(aboutSpecies('Changer la cage du hamster', 'rongeur')).toBe(true);
    expect(aboutSpecies('Nettoyer le clapier', 'chat')).toBe(false);
    expect(aboutSpecies('Laver le sol', 'lapin')).toBe(false);
  });
});

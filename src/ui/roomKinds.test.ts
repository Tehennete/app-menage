import { describe, expect, it } from 'vitest';
import { KIND_GROUPS, ROOM_KINDS, type RoomKind, kindOf, roomKind } from './roomKinds';
import { FLOOR_WALK, HD_H, HD_W, perchesOf, roomArtHD } from './roomHD';

describe('genres de pièces', () => {
  it('devine le genre d’après le nom, du plus précis au plus général', () => {
    const cases: [string, RoomKind][] = [
      ['Chambre', 'chambre'], ["Chambre d'amis", 'amis'], ['Chambre des enfants', 'enfant'], ['Salle de jeux', 'enfant'],
      ['Salon', 'salon'], ['Salle à manger', 'sallemanger'], ['Cuisine', 'cuisine'], ['Cellier', 'cellier'],
      ['Salle de bain', 'bain'], ['WC', 'wc'], ['Buanderie', 'buanderie'], ['Dressing', 'dressing'],
      ['Bureau', 'bureau'], ['Atelier', 'atelier'], ['Studio', 'atelier'], ['Salle de sport', 'sport'],
      ['Entrée', 'entree'], ['Couloir', 'entree'], ['Escaliers', 'escalier'], ['Palier', 'escalier'],
      ['Cave', 'cave'], ['Sous-sol', 'cave'], ['Grenier', 'grenier'], ['Combles', 'grenier'], ['Véranda', 'veranda'],
      ['Garage', 'garage'], ['Terrasse', 'terrasse'], ['Balcon', 'terrasse'], ['Jardin', 'jardin'], ['Potager', 'potager'],
      ['Abri de jardin', 'abri'], ['Piscine', 'piscine'], ['Cour', 'cour'], ['Allée', 'cour'],
      ['Extérieur', 'exterieur'], ['Façade et toiture', 'exterieur'], ['Voiture', 'voiture'],
      ['Parties communes', 'communes'], ['Coin des animaux', 'animaux'], ['Débarras', 'rangement'], ['Chatchat', 'autre'],
    ];
    for (const [name, kind] of cases) expect([name, roomKind(name)]).toEqual([name, kind]);
    expect(kindOf({ name: 'Garage', kind: 'atelier' })).toBe('atelier');
    expect(kindOf({ name: 'Garage', kind: 'inconnu' })).toBe('garage');
  });

  it('chaque genre a un nom, un groupe, un dessin aux trois états et des perchoirs dans l’image', () => {
    expect(new Set(ROOM_KINDS.map((k) => k.id)).size).toBe(ROOM_KINDS.length);
    expect(ROOM_KINDS.length).toBe(33);
    for (const k of ROOM_KINDS) {
      expect(KIND_GROUPS).toContain(k.group);
      const images = (['ok', 'todo', 'urgent', null] as const).map((level) => {
        const a = roomArtHD(k.id, level, 'essai');
        // L'image est pleine : chaque ligne couverte d'un bord à l'autre
        const perRow = new Array(HD_H).fill(0);
        for (const r of a.rects) perRow[r.y] += r.w;
        expect([k.id, level, perRow.every((w) => w === HD_W)]).toEqual([k.id, level, true]);
        return JSON.stringify(a.rects);
      });
      // La saleté se voit : trois états, trois images différentes
      expect([k.id, new Set(images.slice(0, 3)).size]).toEqual([k.id, 3]);
      for (const p of perchesOf(k.id)) {
        expect(p.x0).toBeGreaterThanOrEqual(0);
        expect(p.x1).toBeLessThan(HD_W);
        expect(p.x0).toBeLessThan(p.x1);
        expect(p.y).toBeLessThan(FLOOR_WALK.y0);
      }
    }
    // Le dessin d'une pièce ne change pas d'un affichage à l'autre
    expect(roomArtHD('jardin', 'urgent', 'a')).toEqual(roomArtHD('jardin', 'urgent', 'a'));
  });
});

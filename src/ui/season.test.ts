import { describe, expect, it } from 'vitest';
import { ARENA_ORDER, SEASONS, decoMix, seasonDates, seasonFor, seasonOn } from './season';
import { ACCESSORIES } from './catArt';
import { roomArtHD } from './roomHD';
import { ROOM_KINDS } from './roomKinds';
import { addDays, diffDays } from '../engine/dates';

describe('thèmes de saison', () => {
  it('six thèmes, deux à trois semaines chacun, qui ne se chevauchent pas', () => {
    expect(SEASONS.length).toBe(6);
    for (const s of SEASONS) {
      const from = `2026-${String(s.from[0]).padStart(2, '0')}-${String(s.from[1]).padStart(2, '0')}`;
      const to = `2026-${String(s.to[0]).padStart(2, '0')}-${String(s.to[1]).padStart(2, '0')}`;
      const days = diffDays(to, from) + 1;
      expect([s.id, days >= 14 && days <= 21]).toEqual([s.id, true]);
      // Le premier et le dernier jour comptent, la veille et le lendemain non
      expect(seasonOn(from)).toBe(s.id);
      expect(seasonOn(to)).toBe(s.id);
      expect(seasonOn(addDays(from, -1))).not.toBe(s.id);
      expect(seasonOn(addDays(to, 1))).not.toBe(s.id);
      expect(ACCESSORIES[s.hat]).toBeTruthy();
    }
    // Chaque jour de l'année n'a qu'un thème au plus
    let themed = 0;
    for (let d = '2026-01-01'; d <= '2026-12-31'; d = addDays(d, 1)) if (seasonOn(d)) themed++;
    expect(themed).toBe(SEASONS.reduce((a, s) => a + diffDays(`2026-${String(s.to[0]).padStart(2, '0')}-${String(s.to[1]).padStart(2, '0')}`, `2026-${String(s.from[0]).padStart(2, '0')}-${String(s.from[1]).padStart(2, '0')}`) + 1, 0));
    expect(seasonOn('2026-12-16')).toBe('noel');
    expect(seasonOn('2026-10-31')).toBe('halloween');
    expect(seasonOn('2026-02-14')).toBe('valentin');
    expect(seasonOn('2026-06-10')).toBeNull();
  });

  it('le choix de l’appareil passe avant la date', () => {
    expect(seasonFor('auto', '2026-12-16')).toBe('noel');
    expect(seasonFor('off', '2026-12-16')).toBeNull();
    expect(seasonFor('ete', '2026-12-16')).toBe('ete');
    expect(ARENA_ORDER).toEqual(['auto', 'valentin', 'printemps', 'ete', 'automne', 'halloween', 'noel', 'off']);
    expect(seasonDates(SEASONS[5])).toBe('du 8 au 26 déc.');
    expect(seasonDates(SEASONS[1])).toBe('du 20 mars au 9 avr.');
    expect(seasonDates(SEASONS[0])).toBe('du 1er au 14 févr.');
  });

  it('chaque pièce se décore à chaque saison, sans toucher au dessin hors saison', () => {
    for (const k of ROOM_KINDS) {
      const plain = JSON.stringify(roomArtHD(k.id, 'ok', 'essai').rects);
      expect(JSON.stringify(roomArtHD(k.id, 'ok', 'essai', undefined, null).rects)).toBe(plain);
      for (const s of SEASONS) {
        const themed = roomArtHD(k.id, 'ok', 'essai', undefined, s.id);
        expect([k.id, s.id, JSON.stringify(themed.rects) !== plain]).toEqual([k.id, s.id, true]);
        const perRow = new Array(themed.h).fill(0);
        for (const r of themed.rects) perRow[r.y] += r.w;
        expect(perRow.every((w) => w === themed.w)).toBe(true);
      }
    }
    // Toutes les pièces dans toutes les saisons : quelques secondes sur une machine lente (la publication)
  }, 30000);

  it('le décor des cadres change d’une page à l’autre, et reste le même à chaque visite', () => {
    const pages = ['menage:today', 'menage:rooms', 'menage:week', 'courses', 'finances', 'nous', 'bilan'];
    const mixes = pages.map((p) => decoMix(p));
    // Chaque page principale a son décalage ; trois mélanges se partagent les pages, jamais le même deux fois de suite
    expect(new Set(mixes.map((m) => m.shift)).size).toBe(pages.length);
    expect(mixes.map((m) => m.mix)).toEqual([0, 1, 2, 0, 1, 2, 0]);
    expect(decoMix('menage:today')).toEqual({ mix: 0, shift: '0px' });
    expect(decoMix('nous')).toEqual(decoMix('nous'));
    // Une page de pièce tire le sien de son nom
    const rooms = ['menage:rooms:r1', 'menage:rooms:r2', 'menage:rooms:cuisine', 'menage:rooms:global'].map((p) => decoMix(p));
    for (const m of rooms) {
      expect([0, 1, 2]).toContain(m.mix);
      expect(m.shift).toMatch(/^-?\d+px$/);
    }
    expect(new Set(rooms.map((m) => m.mix + '/' + m.shift)).size).toBeGreaterThan(1);
  });
});

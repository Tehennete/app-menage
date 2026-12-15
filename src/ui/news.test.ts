import { describe, expect, it } from 'vitest';
import { CURRENT, NOTES, type Release, isReleaseList, newsSince } from './news';

describe('nouveautés de l’app', () => {
  it('la liste est bien formée : la plus récente en premier, sans doublon, des phrases courtes', () => {
    expect(NOTES.length).toBeGreaterThan(0);
    expect(new Set(NOTES.map((r) => r.id)).size).toBe(NOTES.length);
    expect(CURRENT).toBe(NOTES[0].id);
    for (let i = 1; i < NOTES.length; i++) expect(NOTES[i - 1].id > NOTES[i].id).toBe(true);
    for (const r of NOTES) {
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.items.length).toBeGreaterThan(0);
      for (const it of r.items) {
        expect(it.length).toBeGreaterThan(10);
        expect(it.length).toBeLessThan(200);
        expect(it).not.toContain('—');
      }
    }
  });

  it('ne montre que ce qui est arrivé depuis la version installée', () => {
    const all: Release[] = ['d', 'c', 'b', 'a'].map((id) => ({ id, date: '2026-12-15', items: ['Nouveauté ' + id] }));
    expect(newsSince(all, 'b').map((r) => r.id)).toEqual(['d', 'c']);
    expect(newsSince(all, 'd')).toEqual([]);
    // Version inconnue (très ancienne) : les trois dernières
    expect(newsSince(all, 'zzz').map((r) => r.id)).toEqual(['d', 'c', 'b']);
    expect(newsSince(NOTES, CURRENT)).toEqual([]);
  });

  it('refuse une liste mal formée', () => {
    expect(isReleaseList([{ id: 'a', date: '2026-12-15', items: ['x'] }])).toBe(true);
    expect(isReleaseList([{ id: 'a', items: 'x' }])).toBe(false);
    expect(isReleaseList({})).toBe(false);
    expect(isReleaseList(null)).toBe(false);
  });
});

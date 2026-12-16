import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { emptyState, seedState } from '../engine/actions';
import { dayPlan } from '../engine/engine';
import { fromEntities, toEntities } from '../sync/entities';
import { DEFAULT_PREFS, localNow, notesFor } from './plan';

/** Ce que fait la fonction serveur : relire le foyer depuis ses données synchronisées, puis calculer les rappels. */
describe('rappels vus par le serveur', () => {
  it('retrouve les mêmes rappels que l’app à partir des seules données synchronisées', () => {
    const MON = '2026-12-07';
    const s = seedState(MON);
    // Les données passent par du JSON, comme dans la base
    const items = new Map(JSON.parse(JSON.stringify([...toEntities(s)])) as [string, unknown][]);
    const server = fromEntities(items, emptyState(MON));
    for (const p of ['p1', 'p2']) {
      const local = notesFor(s, p, DEFAULT_PREFS, MON, '08:35', new Set());
      const remote = notesFor(server, p, DEFAULT_PREFS, MON, '08:35', new Set());
      expect(remote).toEqual(local);
      expect(remote.some((n) => n.tag === 'matin')).toBe(dayPlan(s, MON).rows.some((r) => r.assigned === p));
    }
    const { today, clock } = localNow(new Date('2026-12-07T07:35:00Z'), 'Europe/Paris');
    expect(notesFor(server, 'p1', DEFAULT_PREFS, today, clock, new Set()).map((n) => n.tag)).toContain('matin');
  });

  it('la version assemblée, celle qu’on colle dans Supabase, est à jour avec sa source', async () => {
    const { rolldown } = await import('rolldown');
    // @ts-expect-error fichier de réglages sans types
    const config = (await import('../../supabase/functions-src/rolldown.config.mjs')).default as { input: string; external: RegExp[]; platform: 'neutral'; output: { file: string; format: 'esm'; banner: string } };
    const bundle = await rolldown({ input: config.input, external: config.external, platform: config.platform, logLevel: 'silent' });
    const { output } = await bundle.generate({ format: config.output.format, banner: config.output.banner });
    // Si ce test échoue : npm run build:notify, puis recoller la fonction dans Supabase
    expect(readFileSync(config.output.file, 'utf8')).toBe(output[0].code);
  });
});

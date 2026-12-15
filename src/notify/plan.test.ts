import { describe, expect, it } from 'vitest';
import { checkTask, seedState } from '../engine/actions';
import { dayPlan } from '../engine/engine';
import { DEFAULT_PREFS, localNow, notesFor } from './plan';

const MON = '2026-12-07';

describe('rappels', () => {
  it("donne l'heure locale dans le fuseau demandé", () => {
    expect(localNow(new Date('2026-12-07T07:05:00Z'), 'Europe/Paris')).toEqual({ today: '2026-12-07', clock: '08:05' });
    expect(localNow(new Date('2026-07-01T22:30:00Z'), 'Europe/Paris')).toEqual({ today: '2026-07-02', clock: '00:30' });
    expect(localNow(new Date('2026-12-07T07:05:00Z'), 'Pas/UnFuseau').clock).toBe('08:05');
  });

  it('le résumé du matin part une fois, dans sa fenêtre, avec les tâches de la personne', () => {
    const s = seedState(MON);
    const mine = dayPlan(s, MON).rows.filter((r) => r.assigned === 'p1');
    const prefs = { ...DEFAULT_PREFS, fixed: false };
    expect(notesFor(s, 'p1', prefs, MON, '08:00', new Set())).toEqual([]);
    const [n] = notesFor(s, 'p1', prefs, MON, '08:35', new Set());
    expect(n.tag).toBe('matin');
    expect(n.title).toMatch(new RegExp(`^Hugo, ${mine.length} tâche`));
    expect(notesFor(s, 'p1', prefs, MON, '08:40', new Set(['matin']))).toEqual([]);
    expect(notesFor(s, 'p1', prefs, MON, '12:00', new Set())).toEqual([]); // trop tard
  });

  it("les tâches à heure fixe sonnent à l'heure pour la personne prévue, sauf si c'est fait", () => {
    let s = seedState(MON);
    const row = dayPlan(s, MON).rows.find((r) => r.task.id === 't-chats-soir')!;
    const who = row.assigned;
    const other = who === 'p1' ? 'p2' : 'p1';
    const prefs = { ...DEFAULT_PREFS, morning: false };
    expect(notesFor(s, who, prefs, MON, '19:10', new Set()).map((n) => n.tag)).toEqual(['heure:t-chats-soir']);
    expect(notesFor(s, other, prefs, MON, '19:10', new Set())).toEqual([]);
    expect(notesFor(s, who, prefs, MON, '18:55', new Set())).toEqual([]);
    s = checkTask(s, 't-chats-soir', [other], MON, 1);
    expect(notesFor(s, who, prefs, MON, '19:10', new Set())).toEqual([]);
    expect(notesFor(s, who, { ...prefs, fixed: false }, MON, '19:10', new Set())).toEqual([]);
  });

  it('le résumé du soir : ce qui reste, demain, les mots non lus', () => {
    let s = seedState(MON);
    const prefs = { ...DEFAULT_PREFS, morning: false, fixed: false, evening: true };
    const [n] = notesFor(s, 'p2', prefs, MON, '20:31', new Set());
    expect(n.tag).toBe('soir');
    expect(n.body).toMatch(/^Il reste aujourd'hui : /);
    expect(n.body).toMatch(/Demain, \d+ tâche/);
    // Tout fait aujourd'hui : il reste le programme de demain
    for (const r of dayPlan(s, MON).rows.filter((x) => x.assigned === 'p2')) s = checkTask(s, r.task.id, ['p2'], MON, 2);
    const [m] = notesFor(s, 'p2', prefs, MON, '20:31', new Set());
    expect(m.title).toBe('Jennifer, demain');
    expect(m.body).not.toMatch(/Il reste/);
    // Un mot non lu
    s = { ...s, notes: [{ id: 'n1', from: 'p1', to: 'p2', text: 'Merci !', at: 1, readBy: [] }] } as typeof s;
    expect(notesFor(s, 'p2', prefs, MON, '20:31', new Set())[0].body).toContain('1 mot non lu de Hugo');
    expect(notesFor(s, 'p2', prefs, MON, '20:31', new Set(['soir']))).toEqual([]);
    expect(notesFor(s, 'inconnu', prefs, MON, '20:31', new Set())).toEqual([]);
  });
});

describe('rappels de santé des animaux', () => {
  it('une semaine avant et le jour même, avec le résumé du matin', async () => {
    const { saveHealth } = await import('../engine/health');
    let s = seedState(MON);
    s = { ...s, health: [], animals: [{ id: 'm', name: 'Mimi', species: 'chat', fur: 'roux' }] };
    s = saveHealth(s, { animal: 'm', kind: 'vaccin', date: '2025-12-19', name: 'Rage', next: '2026-12-19' }, null, 1);
    const p = s.people[0].id;
    const at = (d: string) => notesFor(s, p, DEFAULT_PREFS, d, '08:40', new Set()).filter((n) => n.tag.startsWith('sante'));
    expect(at('2026-12-12').map((n) => n.title)).toEqual(['Mimi : Vaccin Rage']);
    expect(at('2026-12-13')).toEqual([]);
    expect(at('2026-12-19')[0].body).toContain("aujourd'hui");
    expect(at('2026-12-26')[0].body).toContain('en retard de 7 jours');
  });

  it('le jour du rappel « revenus », une notification à l’heure du résumé du matin', async () => {
    const { setRule } = await import('../engine/share');
    const s = setRule(seedState(MON), { mode: 'revenus', reminder: { every: 1, kind: 'date', day: 7, nth: 1, weekday: 0, start: '2026-12' } });
    const prefs = { ...DEFAULT_PREFS, morning: false, fixed: false };
    const tags = (clock: string, day = MON) => notesFor(s, 'p1', prefs, day, clock, new Set()).map((n) => n.tag);
    expect(tags('08:35')).toEqual(['revenus']);
    expect(tags('08:00')).toEqual([]);
    expect(tags('08:35', '2026-12-08')).toEqual([]);
    expect(notesFor(setRule(s, { mode: 'egal' }), 'p1', prefs, MON, '08:35', new Set())).toEqual([]);
  });
  it('une tâche à la suite d’une autre sonne à son heure, une fois par déclenchement', () => {
    const base = seedState(MON);
    const first = base.tasks.find((t) => !t.time && t.cycle.kind === 'interval')!;
    const follow = { ...first, id: 'suite', name: 'Étendre le linge', time: null, after: null, covers: [], cycle: { kind: 'after' as const, task: first.id, delay: 90 }, assign: { kind: 'same' as const }, startOn: MON };
    const t = (h: number, m = 0) => new Date(2026, 11, 7, h, m).getTime();
    let s = checkTask({ ...base, tasks: [...base.tasks, follow] }, first.id, ['p2'], MON, t(14));
    const prefs = { ...DEFAULT_PREFS, morning: false };
    const notes = (who: 'p1' | 'p2', clock: string, sent: string[] = []) => notesFor(s, who, prefs, MON, clock, new Set(sent));
    expect(notes('p2', '15:20')).toEqual([]);
    expect(notes('p2', '15:30')).toEqual([{ tag: 'suite:suite:15:30', title: 'Étendre le linge · 15h30', body: `C'est le moment : 1 h 30 après « ${first.name} ».` }]);
    expect(notes('p1', '15:30')).toEqual([]);
    expect(notes('p2', '15:35', ['suite:suite:15:30'])).toEqual([]);
    // Faite : plus de rappel ; une deuxième machine : un nouveau rappel
    s = checkTask(s, 'suite', ['p2'], MON, t(15, 40));
    expect(notes('p2', '15:45')).toEqual([]);
    s = checkTask(s, first.id, ['p2'], MON, t(16));
    expect(notes('p2', '17:30', ['suite:suite:15:30']).map((n) => n.tag)).toEqual(['suite:suite:17:30']);
  });
});

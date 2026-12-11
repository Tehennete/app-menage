import { describe, expect, it } from 'vitest';
import { addOneOffDone, checkTask, seedState } from './actions';
import { addDays } from './dates';
import { durationLabel, lateTasks, pointsSeries, timeByRoom, topTasks, totals } from './statistics';
import type { AppState } from './types';

const START = '2026-11-02'; // un lundi

/** Six semaines de ménage : la vaisselle tous les jours, la litière souvent en retard. */
function history(): AppState {
  let s: AppState = { ...seedState(START), createdOn: START };
  let at = 1;
  for (let i = 0; i < 42; i++) {
    const d = addDays(START, i);
    s = checkTask(s, 't-vaisselle', [i % 2 ? 'p1' : 'p2'], d, at++);
    if (i % 5 === 0) s = checkTask(s, 't-litiere', ['p2'], d, at++);
  }
  s = checkTask(s, 't-aspirateur', ['p1', 'p2'], '2026-12-08', at++);
  s = addOneOffDone(s, { name: 'Grosse cuisine', minutes: 90, hardness: 3, roomId: null }, ['p1'], '2026-12-09', at++);
  s = { ...s, log: [...s.log, { id: 'imp', taskId: 't-aspirateur', name: 'Aspirateur', roomId: null, date: '2026-10-01', at: 0, by: [], points: 0, minutes: null, oneOff: false, coveredBy: null, imported: true }] };
  return s;
}

describe('statistiques', () => {
  const s = history();
  const today = '2026-12-13';

  it('points par semaine et par personne, avec ce qui était prévu', () => {
    const weeks = pointsSeries(s, today, 'week', 8);
    expect(weeks).toHaveLength(8);
    expect(weeks[7].from).toBe('2026-12-07');
    expect(weeks[0].done).toEqual({ p1: 0, p2: 0 }); // avant le début
    expect(weeks[0].planned).toEqual({ p1: 0, p2: 0 });
    expect(weeks[2].done.p1).toBeGreaterThan(0);
    expect(weeks[2].planned.p1).toBeGreaterThan(0);
    const months = pointsSeries(s, today, 'month', 3);
    expect(months.map((m) => m.from)).toEqual(['2026-10-01', '2026-11-01', '2026-12-01']);
    expect(months[2].to).toBe('2026-12-31');
  });

  it('temps et totaux, sans compter les dates importées', () => {
    const t = totals(s, '2026-11-01', today);
    expect(t.tasks).toBe(42 + 9 + 1 + 1);
    const rooms = timeByRoom(s, '2026-11-01', today);
    expect(rooms[0].name).toBe('Cuisine');
    expect(rooms.some((r) => r.roomId === null)).toBe(true); // la grosse cuisine, ponctuelle et sans pièce
    expect(durationLabel(45)).toBe('45 min');
    expect(durationLabel(200)).toBe('3 h 20');
    expect(durationLabel(120)).toBe('2 h');
  });

  it('repère les tâches faites en retard et les plus faites', () => {
    const late = lateTasks(s, '2026-11-01', today);
    expect(late.map((l) => l.task.id)).toEqual(['t-litiere']); // tous les 2 jours, faite tous les 5
    expect(late[0].avgLate).toBe(3);
    const top = topTasks(s, '2026-11-01', today, 3);
    expect(top[0]).toEqual({ name: 'Vaisselle', count: 42, mostBy: null }); // à égalité
    expect(top[1]).toMatchObject({ name: 'Litière des chats', count: 9, mostBy: 'p2' });
  });
});

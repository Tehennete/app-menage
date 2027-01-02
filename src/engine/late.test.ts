import { describe, expect, it } from 'vitest';
import type { AppState, Task } from './types';
import { addAbsence, checkTask, emptyState, removeEntry, skipTask, updateTask } from './actions';
import { HOUSEHOLD, careOf, dayPlan, dayScores, gauge, isGrace, rememberDay, roomsState, taskWeight } from './engine';
import { answerPace, freshPlan, isEssential, lateList, paceIdea, startFresh } from './late';
import { totals, topTasks } from './statistics';
import { addDays } from './dates';

const MON = '2026-12-07';
const D = (n: number) => addDays(MON, n);
const task = (name: string, every: number, over: Partial<Task> = {}): Task => ({
  id: name, name, roomId: 'r', group: '', minutes: 10, hardness: 3, cycle: { kind: 'interval', every }, time: null,
  assign: { kind: 'auto' }, covers: [], measures: [], startOn: MON, updatedAt: 0, ...over,
});
const make = (tasks: Task[]): AppState => ({
  ...emptyState(MON, [{ id: 'p1', name: 'Hugo' }, { id: 'p2', name: 'Jennifer' }]), rooms: [{ id: 'r', name: 'Cuisine' }], tasks,
  rules: { maxPerDay: null, spread: false },
});
const done = (s: AppState, id: string, n: number, by = 'p1') => checkTask(s, id, [by], D(n), Date.parse(D(n) + 'T10:00:00'));
const row = (s: AppState, n: number, id: string) => dayPlan(s, D(n)).rows.find((r) => r.task.id === id);

describe('un retard à l’échelle du rythme', () => {
  it('un petit retard ne presse pas pour une tâche rare, il compte vite pour une tâche fréquente', () => {
    const g = (every: number, late: number) => isGrace({ kind: 'interval', every }, late);
    expect([g(1, 1), g(3, 1), g(7, 1), g(7, 2), g(14, 3), g(14, 4), g(30, 7), g(30, 8), g(30, 0)]).toEqual([false, false, true, false, true, false, true, false, false]);
  });
  it('les plus pressées d’abord : la litière à un jour passe avant les vitres à cinq', () => {
    const s = make([task('Vitres', 30), task('Litière', 3, { startOn: D(4) })]);
    expect(dayPlan(s, D(5)).rows.map((r) => [r.task.id, r.late])).toEqual([['Litière', 1], ['Vitres', 5]]);
  });
});

describe('pas besoin cette fois', () => {
  it('elle sort du jour et de l’objectif, sans points ni personne, et repart pour un tour', () => {
    const s0 = make([task('Vitres', 14), task('Évier', 1)]);
    const goal = (s: AppState) => Object.values(dayScores(s, dayPlan(s, D(5)), D(5))).reduce((a, x) => a + x.goal, 0);
    const others = (s: AppState) => dayPlan(s, D(5)).rows.filter((r) => r.task.id !== 'Vitres').map((r) => r.assigned);
    const s = skipTask(s0, 'Vitres', [], D(5), 1);
    expect(row(s, 5, 'Vitres')).toBeUndefined();
    expect(dayPlan(s, D(5)).passed.map((e) => e.taskId)).toEqual(['Vitres']);
    expect(dayPlan(s, D(5)).extras).toEqual([]);
    expect(goal(s)).toBe(goal(s0) - taskWeight(s0.tasks[0]));
    expect(others(s)).toEqual(others(s0));
    expect(row(s, 18, 'Vitres')).toBeUndefined();
    expect(row(s, 19, 'Vitres')).toMatchObject({ late: 0 });
    expect(totals(s, MON, D(30))).toEqual({ tasks: 0, minutes: 0, points: 0 });
    expect(topTasks(s, MON, D(30))).toEqual([]);
    // Annulée, elle revient avec son retard
    expect(row(removeEntry(s, s.log[0].id), 5, 'Vitres')).toMatchObject({ late: 5 });
  });
  it('ne déclenche pas la suite, et l’alternance reprend après la vraie dernière fois', () => {
    let s = make([task('Machine', 3), { ...task('Étendre', 1), cycle: { kind: 'after', task: 'Machine', delay: 60 } }, task('Tour', 3, { assign: { kind: 'alternate' } })]);
    s = skipTask(done(s, 'Tour', 0, 'p1'), 'Machine', [], D(0), 1);
    expect(row(s, 0, 'Étendre')).toBeUndefined();
    expect(row(s, 1, 'Étendre')).toBeUndefined();
    s = skipTask(s, 'Tour', [], D(3), 2);
    expect(row(s, 6, 'Tour')!.assigned).toBe('p2');
  });
  it('avec celles qu’elle remplaçait ; et la cocher quand même efface le « pas besoin »', () => {
    let s = make([task('Aspirateur', 14), task('Balai', 7)]);
    const also = dayPlan(s, MON).skipped.map((x) => x.task.id);
    expect(also).toEqual(['Balai']);
    s = skipTask(s, 'Aspirateur', also, MON, 1);
    expect(row(s, 1, 'Balai')).toBeUndefined();
    expect(dayPlan(s, MON).passed).toHaveLength(1);
    s = done(s, 'Aspirateur', 0);
    expect(s.log.some((e) => e.skip)).toBe(false);
    expect(s.log.map((e) => e.taskId).sort()).toEqual(['Aspirateur', 'Balai']);
  });
  it('les soins d’un animal ne la montrent pas comme faite', () => {
    const s = skipTask(make([task('Brosser', 3, { animals: ['mimi'] })]), 'Brosser', [], MON, 1);
    expect(careOf(s, 'mimi', MON)[0]).toMatchObject({ last: null, due: D(3) });
  });
});

describe('repartir à neuf', () => {
  const many = () => make([
    task('Litière', 3), task('Vaisselle', 1), ...Array.from({ length: 8 }, (_, i) => task('Ménage ' + i, 7 + i * 3, { minutes: 20 })),
  ]);
  it('la liste : le vrai retard, et l’essentiel gardé d’office', () => {
    const s = many();
    const late = lateList(s, dayPlan(s, D(8)), D(8));
    expect(late).toHaveLength(10);
    expect(late.filter((x) => isEssential(x.task)).map((x) => x.task.id).sort()).toEqual(['Litière', 'Vaisselle']);
    // Un petit retard ne compte pas
    expect(lateList(s, dayPlan(s, D(1)), D(1)).map((x) => x.task.id).sort()).toEqual(['Litière', 'Vaisselle']);
  });
  it('le reste n’est plus en retard, réparti sur plusieurs jours, et reste aux mêmes personnes', () => {
    let s = rememberDay(many(), D(8));
    const before = Object.fromEntries(dayPlan(s, D(8)).rows.map((r) => [r.task.id, r.assigned]));
    const ids = s.tasks.filter((t) => t.id.startsWith('Ménage')).map((t) => t.id);
    const plan = freshPlan(s, ids, D(8));
    expect(new Set(plan.values()).size).toBeGreaterThan(2);
    for (const id of ids) {
      const t = s.tasks.find((x) => x.id === id)!;
      const limit = Math.ceil((t.cycle as { every: number }).every / 2);
      expect(plan.get(id)! > D(8) && plan.get(id)! <= D(8 + limit)).toBe(true);
    }
    s = startFresh(s, ids, D(8), 1);
    expect(dayPlan(s, D(8)).rows.map((r) => r.task.id).sort()).toEqual(['Litière', 'Vaisselle']);
    expect(lateList(s, dayPlan(s, D(8)), D(8))).toHaveLength(2);
    for (const id of ids) {
      const r = dayPlan(s, plan.get(id)!).rows.find((x) => x.task.id === id)!;
      expect([r.late, r.assigned]).toEqual([0, before[id]]);
    }
    // Les jours passés, eux, ne changent pas
    expect(row(s, 7, 'Ménage 0')).toMatchObject({ late: 7 });
  });
  it('faite plus tôt, elle reprend son rythme normal ; l’appartement le montre aussi', () => {
    let s = startFresh(many(), ['Ménage 0'], D(8), 1);
    expect(roomsState(s, D(8)).rooms[0].tasks.find((g) => g.task.id === 'Ménage 0')!.level).toBe('ok');
    s = done(s, 'Ménage 0', 8);
    expect(gauge(s.tasks.find((t) => t.id === 'Ménage 0')!, D(8), D(8), s)!.due).toBe(D(15));
  });
  it('aucun jour pendant des vacances', () => {
    const s = addAbsence(many(), HOUSEHOLD, D(9), D(11));
    for (const d of freshPlan(s, ['Ménage 0', 'Ménage 1', 'Ménage 5'], D(8)).values()) expect(d >= D(12)).toBe(true);
  });
});

describe('un rythme plus juste', () => {
  const at = (every: number, days: number[], over: Partial<Task> = {}) => days.reduce((s, n) => done(s, 'T', n), make([task('T', every, over)]));
  it('faite bien moins ou bien plus souvent que prévu : le rythme réel', () => {
    expect(paceIdea(at(14, [0, 30, 61, 90]), D(95))).toMatchObject({ every: 30 });
    expect(paceIdea(at(14, [0, 7, 14, 20]), D(21))).toMatchObject({ every: 7 });
  });
  it('rien si c’est à peu près ça, trop tôt pour le dire, ou déjà demandé', () => {
    expect(paceIdea(at(14, [0, 15, 32, 47]), D(50))).toBeNull();
    expect(paceIdea(at(14, [0, 30, 61]), D(65))).toBeNull();
    expect(paceIdea(at(1, [0, 3, 6, 9]), D(9))).toBeNull();
    const s = at(14, [0, 30, 61, 90]);
    expect(paceIdea(answerPace(s, 'T', null, D(95), 1), D(96))).toBeNull();
    expect(paceIdea(answerPace(s, 'T', null, D(95), 1), D(160))).not.toBeNull();
    const yes = answerPace(s, 'T', 30, D(95), 1);
    expect(yes.tasks[0].cycle).toEqual({ kind: 'interval', every: 30 });
    // Un rythme qu'on vient de choisir soi-même n'est pas remis en question
    const t = s.tasks[0];
    const mine = updateTask(s, 'T', { ...t, cycle: { kind: 'interval', every: 10 } }, Date.parse(D(95) + 'T10:00:00'));
    expect(paceIdea(mine, D(96))).toBeNull();
  });
  it('les vacances ne rallongent pas le rythme', () => {
    const s = addAbsence(at(7, [0, 7, 14, 42]), HOUSEHOLD, D(15), D(35));
    expect(paceIdea(s, D(43))).toBeNull();
  });
});

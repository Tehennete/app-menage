import { describe, expect, it } from 'vitest';
import type { AppState, Task } from '../engine/types';
import { indexLog, roomsState } from '../engine/engine';
import { emptyState } from '../engine/actions';
import { sectionsOf, whoLabel, type TaskSort } from './AllTasks';

const DAY = '2026-12-07';
const task = (id: string, over: Partial<Task>): Task => ({
  id, name: id, roomId: 'r1', group: '', minutes: 10, hardness: 3, cycle: { kind: 'interval', every: 7 }, time: null,
  assign: { kind: 'auto' }, covers: [], measures: [], startOn: DAY, updatedAt: 0, ...over,
});
const state: AppState = {
  ...emptyState(DAY, [{ id: 'p1', name: 'Hugo' }, { id: 'p2', name: 'Jennifer' }]),
  rooms: [{ id: 'r1', name: 'Salon' }, { id: 'r2', name: 'Cuisine' }],
  groups: ['Sols'],
  tasks: [
    task('balai', { group: 'Sols', assign: { kind: 'alternate' } }),
    task('four', { roomId: 'r2', assign: { kind: 'fixed', person: 'p2' }, startOn: '2027-01-10' }),
    task('vaisselle', { roomId: 'r2', assign: { kind: 'fixed', person: 'p1' } }),
    task('tout', { roomId: null, group: 'Sols' }),
    task('plantes', { cycle: { kind: 'ondemand' } }),
    task('perdue', { roomId: 'supprimee' }),
  ],
};
const see = (sort: TaskSort, s = state) => {
  const rs = roomsState(s, DAY, indexLog(s.log));
  return sectionsOf(s, [...rs.rooms, rs.global], sort).map((x) => [x.title, x.items.map((i) => i.task.id)]);
};

describe('toutes les tâches', () => {
  it('par pièce, dans l’ordre des pièces ; les plus pressées d’abord', () => {
    expect(see('piece')).toEqual([['Salon', ['balai', 'plantes']], ['Cuisine', ['vaisselle', 'four']], ["Tout l'appartement", ['perdue', 'tout']]]);
  });
  it('par groupe, sans groupe à la fin', () => {
    const r = see('groupe');
    expect(r.map((x) => x[0])).toEqual(['Sols', 'Sans groupe']);
    expect(r[0][1]).toEqual(['balai', 'tout']);
  });
  it('par personne : auto, alternance, puis chacun', () => {
    expect(see('qui').map((x) => x[0])).toEqual(['Auto', 'Alternance', 'Hugo', 'Jennifer']);
  });
  it('aucune tâche perdue ni doublée, quel que soit le classement', () => {
    for (const k of ['piece', 'groupe', 'qui'] as TaskSort[]) expect(see(k).flatMap((x) => x[1] as string[]).sort()).toEqual(state.tasks.map((t) => t.id).sort());
  });
  it('à trois : « Chacun son tour »', () => {
    const three = emptyState(DAY, [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }]);
    expect(whoLabel(three, { kind: 'alternate' })).toBe('Chacun son tour');
  });
});

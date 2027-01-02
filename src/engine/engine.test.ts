import { fromEntities, toEntities } from '../sync/entities';
import { describe, expect, it } from 'vitest';
import type { AppState, Assign, Cycle, Task } from './types';
import { addDays, diffDays, monday, weekday } from './dates';
import { type PlanRow, afterOf, ageLabel, careLevel, careOf, chainDue, chainOrder, cycleLabel, dayScores, cycleShort, dayPlan, delayText, followsTask, gauge, indexLog, isPaused, lastEntry, leaders, medals, monthsLabel, needsAllBefore, nextDue, roomsState, HOUSEHOLD, awayUntil, catchUp, homeAway, coversOf, priorityRoomOf, stats, taskCycleShort, taskNames, typicalWeekNeed, weekNeed, weight, addableTasks, taskWeight, rememberDay, dueWith } from './engine';
import { addAbsence, endHolidays, addGroup, addOneOffDone, addPerson, allGroups, answerSwap, takeTask, pullTask, unpullTask, checkTask, setEntryMinutes, deleteGroup, deleteTask, emptyState, proposeSwap, mergeImport, addAnimal, linkAnimal, removeAnimal, removeEntry, removePerson, renameGroup, seedState, setCap, setMaxPerDay, setPriorityRoom, deleteRoom, setPerson, setupState, toggleThanks } from './actions';

const MON = '2026-12-07'; // un lundi
const THU = '2026-12-10';

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  name: id,
  roomId: 'r1',
  group: '',
  minutes: 10,
  hardness: 3,
  cycle: { kind: 'interval', every: 7 } as Cycle,
  time: null,
  assign: { kind: 'auto' } as Assign,
  covers: [],
  measures: [],
  startOn: MON,
  updatedAt: 0,
  ...over,
});

const stateWith = (tasks: Task[], today = MON): AppState => ({ ...emptyState(today, [{ id: 'p1', name: 'Hugo' }, { id: 'p2', name: 'Jennifer' }]), rooms: [{ id: 'r1', name: 'Chambre' }], tasks });

describe('dates', () => {
  it('connaît les jours de la semaine', () => {
    expect(weekday(MON)).toBe(0);
    expect(weekday(THU)).toBe(3);
    expect(monday('2026-12-13')).toBe(MON);
    expect(diffDays(THU, MON)).toBe(3);
  });
});

describe('poids', () => {
  it('applique la formule validée', () => {
    expect(weight(5, 2)).toBe(5); // sortir la poubelle
    expect(weight(30, 5)).toBe(47); // salle de bain
    expect(weight(60, 3)).toBe(61); // aspirateur complet
    expect(weight(3, 1)).toBe(3);
  });
  it('douze tâches de 5 minutes pèsent un peu plus qu\'une heure', () => {
    expect(12 * weight(5, 3)).toBe(72);
    expect(weight(60, 3)).toBe(61);
  });
});

describe('cycles', () => {
  it('intervalle : repart de la dernière fois', () => {
    const t = task('a');
    expect(nextDue(t, null)).toBe(MON);
    expect(nextDue(t, THU)).toBe('2026-12-17');
  });
  it('jours fixes : prochain jour prévu après la dernière fois', () => {
    const t = task('a', { cycle: { kind: 'weekdays', days: [0, 3] } });
    expect(nextDue(t, null)).toBe(MON);
    expect(nextDue(t, MON)).toBe(THU);
    expect(nextDue(t, THU)).toBe('2026-12-14');
  });
  it('ponctuelle : une seule fois', () => {
    const t = task('a', { cycle: { kind: 'once', date: THU } });
    expect(nextDue(t, null)).toBe(THU);
    expect(nextDue(t, THU)).toBeNull();
  });
  it('jauge : pleine après coup, à moitié le jour prévu, vide après un cycle de retard', () => {
    const t = task('a');
    expect(gauge(t, MON, MON)!.pct).toBe(100);
    expect(gauge(t, MON, '2026-12-14')!.pct).toBe(50);
    expect(gauge(t, MON, '2026-12-14')!.level).toBe('todo');
    expect(gauge(t, MON, '2026-12-13')!.level).toBe('ok'); // la veille : pas encore à faire
    expect(gauge(t, MON, '2026-12-16')!.level).toBe('todo'); // deux jours de retard
    expect(gauge(t, MON, '2026-12-18')!.level).toBe('urgent'); // quatre jours de retard, la moitié du cycle
    expect(gauge(t, MON, '2026-12-18')!.pct).toBe(25);
    expect(gauge(t, MON, '2026-12-28')!.pct).toBe(0);
  });
});

describe('plan du jour', () => {
  it('la tâche globale fait sauter la spécifique le même jour seulement', () => {
    const spec = task('spec', { cycle: { kind: 'interval', every: 3 } });
    const glob = task('glob', { roomId: null, covers: ['spec'], startOn: THU });
    const s = stateWith([spec, glob]);
    const monPlan = dayPlan(s, MON);
    expect(monPlan.rows.map((r) => r.task.id)).toEqual(['spec']);
    expect(monPlan.skipped).toHaveLength(0);
    const thuPlan = dayPlan(s, THU);
    expect(thuPlan.rows.map((r) => r.task.id)).toEqual(['glob']);
    expect(thuPlan.skipped.map((x) => x.task.id)).toEqual(['spec']);
  });

  it('cocher la globale marque la spécifique comme faite, décocher annule les deux', () => {
    const spec = task('spec', { cycle: { kind: 'interval', every: 3 } });
    const glob = task('glob', { roomId: null, covers: ['spec'] });
    let s = stateWith([spec, glob]);
    s = checkTask(s, 'glob', ['p1'], MON, 1);
    expect(s.log).toHaveLength(2);
    expect(s.log.find((e) => e.taskId === 'spec')!.points).toBe(0);
    expect(dayPlan(s, THU).rows.map((r) => r.task.id)).toEqual(['spec']); // 3 jours plus tard
    const plan = dayPlan(s, MON);
    expect(plan.done.p1).toBe(weight(10, 3));
    s = removeEntry(s, s.log[0].id);
    expect(s.log).toHaveLength(0);
  });

  it('une tâche oubliée reste due et devient en retard', () => {
    const s = stateWith([task('a', { cycle: { kind: 'weekdays', days: [0] } })]);
    const plan = dayPlan(s, THU);
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0].late).toBe(3);
  });

  it('la répartition ne bouge pas quand on coche', () => {
    const tasks = ['a', 'b', 'c', 'd'].map((id, i) => task(id, { minutes: 10 + i * 5 }));
    let s: AppState = { ...stateWith(tasks), rules: { maxPerDay: null, spread: false } };
    const before = dayPlan(s, MON).rows.map((r) => [r.task.id, r.assigned]);
    s = checkTask(s, 'a', ['p2'], MON, 1);
    s = checkTask(s, 'd', ['p1'], MON, 2);
    const after = dayPlan(s, MON).rows.map((r) => [r.task.id, r.assigned]);
    expect(after).toEqual(before);
  });

  it('journée trop chargée : le ménage rare attend, le quotidien reste', () => {
    // 20 points par jour chacun ; une grosse liste en retard d'un coup
    const big = ['frigo', 'four', 'vitres', 'placard', 'murs', 'rideaux'].map((id) => task(id, { minutes: 40, hardness: 4, cycle: { kind: 'interval', every: 120 }, startOn: '2026-10-01' }));
    const daily = ['vaisselle', 'lit'].map((id) => task(id, { minutes: 10, cycle: { kind: 'interval', every: 1 } }));
    const weekly = task('aspi', { minutes: 20, cycle: { kind: 'interval', every: 7 } }); // prévue aujourd'hui, pas en retard
    const cats = task('chats', { minutes: 2, time: '19:00', cycle: { kind: 'interval', every: 1 } });
    let s = stateWith([...big, ...daily, weekly, cats]);
    const plan = dayPlan(s, MON);
    const kept = plan.rows.map((r) => r.task.id);
    expect(kept).toEqual(expect.arrayContaining(['vaisselle', 'lit', 'aspi', 'chats']));
    expect(plan.spread.length).toBeGreaterThanOrEqual(4);
    // Chacun a au plus une grosse tâche en retard de plus que sa journée
    for (const p of ['p1', 'p2']) expect(plan.rows.filter((r) => r.assigned === p && big.includes(r.task)).length).toBeLessThanOrEqual(1);
    expect(plan.spread.every((t) => big.includes(t))).toBe(true);
    // Ce qui a été fait reste à sa place quand on coche une tâche étalée
    const before = plan.rows.map((r) => [r.task.id, r.assigned]);
    s = checkTask(s, plan.spread[0].id, ['p1'], MON, 1);
    const after = dayPlan(s, MON);
    expect(after.rows.filter((r) => r.task.id !== plan.spread[0].id).map((r) => [r.task.id, r.assigned])).toEqual(before);
    expect(after.rows.some((r) => r.task.id === plan.spread[0].id && r.done)).toBe(true);
    // Le lendemain, une fois la journée faite, le ménage rare en attente reprend sa place
    for (const r of plan.rows) s = checkTask(s, r.task.id, [r.assigned], MON, 3);
    const tue = dayPlan(s, '2026-12-08');
    expect(tue.rows.some((r) => plan.spread.slice(1).some((t) => t.id === r.task.id))).toBe(true);
    // Sans la règle, tout tombe le même jour
    const all = dayPlan({ ...s, rules: { maxPerDay: null, spread: false } }, MON);
    expect(all.spread).toHaveLength(0);
    expect(all.rows).toHaveLength(10);
  });

  it('automatique : répartit selon ce que chacun prend', () => {
    const tasks = ['a', 'b', 'c', 'd'].map((id) => task(id));
    let s = stateWith(tasks);
    const plan = dayPlan(s, MON);
    expect(plan.planned.p1).toBe(plan.planned.p2);
    // Jennifer ne prend rien : tout va à Hugo
    for (let d = 0; d < 7; d++) s = setCap(s, 'p2', d, 0, MON);
    expect(dayPlan(s, MON).planned.p2).toBe(0);
  });

  it('alternance : passe à l\'autre personne', () => {
    let s = stateWith([task('a', { assign: { kind: 'alternate' }, cycle: { kind: 'interval', every: 1 } })]);
    s = checkTask(s, 'a', ['p1'], MON, 1);
    expect(dayPlan(s, addDays(MON, 1)).rows[0].assigned).toBe('p2');
  });

  it('un gros imprévu allège les tâches automatiques des jours suivants', () => {
    const tasks = ['a', 'b', 'c', 'd'].map((id) => task(id, { startOn: addDays(MON, 1) }));
    let s = stateWith(tasks);
    for (let d = 0; d < 7; d++) {
      s = setCap(s, 'p1', d, 60, MON);
      s = setCap(s, 'p2', d, 60, MON);
    }
    s = addOneOffDone(s, { name: 'Grosse cuisine', minutes: 45, hardness: 3, roomId: null }, ['p1'], MON, 1);
    const plan = dayPlan(s, addDays(MON, 1));
    expect(plan.planned.p1).toBeLessThan(plan.planned.p2);
  });

  it('les heures fixes passent en premier', () => {
    const s = stateWith([task('lourd', { minutes: 60 }), task('chats', { time: '08:00', minutes: 3 })]);
    expect(dayPlan(s, MON).rows[0].task.id).toBe('chats');
  });
});

describe('semaine et bilan', () => {
  it('calcule le besoin de la semaine sans compter deux fois global et spécifique', () => {
    const spec = task('spec', { cycle: { kind: 'weekdays', days: [0, 3] }, minutes: 9 }); // 10 pts, lundi et jeudi
    const glob = task('glob', { roomId: null, covers: ['spec'], cycle: { kind: 'weekdays', days: [3] }, minutes: 19 }); // 20 pts, jeudi
    const need = weekNeed(stateWith([spec, glob]), MON);
    expect(need.perDay[0]).toBe(10);
    expect(need.perDay[3]).toBe(20);
    expect(need.total).toBe(30);
  });

  it('estime le besoin d\'une semaine type', () => {
    const daily = task('daily', { cycle: { kind: 'weekdays', days: [0, 1, 2, 3, 4, 5, 6] }, minutes: 9 }); // 10 pts × 7
    const weekly = task('weekly', { roomId: null, covers: ['daily'], minutes: 19 }); // 20 pts × 1, fait sauter daily une fois
    expect(typicalWeekNeed(stateWith([daily, weekly]))).toBe(80);
  });

  it('médaille : celui qui a tenu la plus grande part de ce qu\'il avait prévu', () => {
    let s = stateWith([task('a', { minutes: 19 }), task('b', { minutes: 9 })]); // 20 pts et 10 pts
    for (let d = 0; d < 7; d++) {
      s = setCap(s, 'p1', d, d === 0 ? 40 : 0, MON); // Hugo prévoit 40
      s = setCap(s, 'p2', d, d === 0 ? 10 : 0, MON); // Jennifer prévoit 10
    }
    s = checkTask(s, 'a', ['p1'], MON, 1); // Hugo fait 20 sur 40 : 50 %
    s = checkTask(s, 'b', ['p2'], MON, 2); // Jennifer fait 10 sur 10 : 100 %
    const st = stats(s, MON, addDays(MON, 6), addDays(MON, 6));
    expect(st.p1.done).toBe(20);
    expect(Math.round(st.p1.kept! * 100)).toBe(50);
    expect(leaders(st)).toEqual(['p2']);
    const m = medals(s, addDays(MON, 7));
    expect(m.tally).toEqual({ p1: 0, p2: 1 });
  });

  it('médailles récentes seulement : mêmes résultats sur la fenêtre, sans tout recalculer', () => {
    let s = stateWith([task('a', { minutes: 19 })]);
    s = { ...s, createdOn: addDays(MON, -400) };
    for (let w = 0; w < 50; w++) s = checkTask(s, 'a', [w % 3 ? 'p1' : 'p2'], addDays(MON, -7 * w), w + 1);
    const today = addDays(MON, 7);
    const all = medals(s, today).past.filter((r) => r.to >= addDays(today, -60));
    const recent = medals(s, today, 60).past.filter((r) => r.to >= addDays(today, -60));
    expect(recent.map((r) => r.kind + r.to + r.leaders.join())).toEqual(all.map((r) => r.kind + r.to + r.leaders.join()));
    expect(medals(s, today, 60).past.length).toBeLessThan(medals(s, today).past.length);
  });

  it('égalité : une médaille chacun, rien de fait : aucune', () => {
    let s = stateWith([task('a'), task('b')]);
    expect(leaders(stats(s, MON, MON, MON))).toEqual([]);
    s = checkTask(s, 'a', ['p1', 'p2'], MON, 1);
    expect(leaders(stats(s, MON, MON, MON))).toEqual(['p1', 'p2']);
  });

  it('fait à deux : points partagés', () => {
    let s = stateWith([task('a', { minutes: 19 })]);
    s = checkTask(s, 'a', ['p1', 'p2'], MON, 1);
    const plan = dayPlan(s, MON);
    expect(plan.done).toEqual({ p1: 10, p2: 10 });
  });

  it('le chrono affine la durée estimée', () => {
    let s = stateWith([task('a', { minutes: 30, cycle: { kind: 'interval', every: 1 } })]);
    s = checkTask(s, 'a', ['p1'], MON, 1, 20);
    expect(s.tasks[0].minutes).toBe(25); // moyenne entre l'estimation (30) et la mesure (20)
    s = checkTask(s, 'a', ['p1'], addDays(MON, 1), 2, 30);
    expect(s.tasks[0].minutes).toBe(25); // moyenne des mesures 20 et 30
    s = checkTask(s, 'a', ['p1'], addDays(MON, 2), 3, 40);
    expect(s.tasks[0].minutes).toBe(30); // moyenne des trois dernières : 20, 30, 40
  });
});

describe('état des pièces', () => {
  it('une pièce est propre tant que rien n\'y est dû, urgente dès qu\'une tâche l\'est', () => {
    let s = stateWith([task('a'), task('b', { minutes: 60 })]);
    s = checkTask(s, 'a', ['p1'], MON, 1);
    s = checkTask(s, 'b', ['p1'], MON, 2);
    expect(roomsState(s, addDays(MON, 5)).rooms[0].level).toBe('ok');
    expect(roomsState(s, addDays(MON, 7)).rooms[0].level).toBe('todo');
    expect(roomsState(s, addDays(MON, 11)).rooms[0].level).toBe('urgent');
  });
});

describe('exemple de départ', () => {
  it('donne un plan et des jauges cohérents', () => {
    const s = seedState(MON);
    const plan = dayPlan(s, MON);
    expect(plan.rows.length).toBeGreaterThan(3);
    expect(plan.rows[0].task.time).toBe('08:00');
    const rooms = roomsState(s, MON);
    expect(rooms.overall).not.toBeNull();
    expect(weekNeed(s, MON).total).toBeGreaterThan(100);
    // le jour du balai global, celui de la chambre saute
    const day = [0, 1, 2, 3, 4, 5, 6].map((i) => dayPlan(s, addDays(MON, i))).find((p) => p.skipped.length > 0);
    expect(day).toBeTruthy();
  });
});

describe('absences, échanges et merci', () => {
  it('pendant une absence, toutes les tâches passent à l\'autre', () => {
    const tasks = [
      task('fixe', { assign: { kind: 'fixed', person: 'p1' } }),
      task('auto1'),
      task('auto2', { minutes: 20 }),
    ];
    let s = stateWith(tasks);
    s = addAbsence(s, 'p1', MON, addDays(MON, 2));
    const plan = dayPlan(s, MON);
    expect(plan.rows.every((r) => r.assigned === 'p2')).toBe(true);
    expect(plan.planned.p1).toBe(0);
    // Après le retour, Hugo reprend sa tâche fixe
    expect(dayPlan(s, addDays(MON, 3)).rows.find((r) => r.task.id === 'fixe')?.assigned).toBe('p1');
  });

  it('un jour d\'absence ne compte pas dans ce qui était prévu pour les médailles', () => {
    let s = stateWith([task('a')]);
    for (let d = 0; d < 7; d++) s = setCap(s, 'p1', d, 10, MON);
    const before = stats(s, MON, addDays(MON, 6), addDays(MON, 6)).p1.planned;
    s = addAbsence(s, 'p1', MON, addDays(MON, 1));
    expect(stats(s, MON, addDays(MON, 6), addDays(MON, 6)).p1.planned).toBe(before - 20);
  });

  it('un échange accepté change la personne, pas un échange en attente ou refusé', () => {
    let s = stateWith([task('a', { assign: { kind: 'fixed', person: 'p1' } })]);
    s = proposeSwap(s, 'a', MON, 'p1', 'p2', 1);
    expect(dayPlan(s, MON).rows[0].assigned).toBe('p1');
    s = answerSwap(s, s.swaps[0].id, false, 2);
    expect(dayPlan(s, MON).rows[0].assigned).toBe('p1');
    s = proposeSwap(s, 'a', MON, 'p1', 'p2', 3);
    expect(s.swaps).toHaveLength(1);
    s = answerSwap(s, s.swaps[0].id, true, 4);
    expect(dayPlan(s, MON).rows[0].assigned).toBe('p2');
    expect(dayPlan(s, addDays(MON, 7)).rows[0].assigned).toBe('p1'); // seulement ce jour-là
  });

  it('merci se donne et se retire', () => {
    let s = stateWith([task('a')]);
    s = checkTask(s, 'a', ['p1'], MON, 1);
    s = toggleThanks(s, s.log[0].id, 'p2', 5);
    expect(s.log[0].thankedAt).toBe(5);
    expect(s.log[0].thanks).toEqual(['p2']);
    s = toggleThanks(s, s.log[0].id, 'p2', 6);
    expect(s.log[0].thankedAt).toBeNull();
  });

  it('renommer un groupe le change sur toutes ses tâches', () => {
    let s = stateWith([task('a', { group: 'Sols' }), task('b', { group: 'Sols' }), task('c', { group: 'Linge' })]);
    s = renameGroup(s, 'Sols', 'Sol', 1);
    expect(s.tasks.map((t) => t.group)).toEqual(['Sol', 'Sol', 'Linge']);
  });
});

describe('conditions avancées', () => {
  it('jamais pour une personne : la tâche va toujours à l\'autre', () => {
    const s = stateWith([task('a', { never: 'p1', assign: { kind: 'alternate' } }), task('b', { never: 'p1' }), task('c', { never: 'p2', assign: { kind: 'fixed', person: 'p2' } })]);
    const plan = dayPlan(s, MON);
    expect(plan.rows.find((r) => r.task.id === 'a')?.assigned).toBe('p2');
    expect(plan.rows.find((r) => r.task.id === 'b')?.assigned).toBe('p2');
    expect(plan.rows.find((r) => r.task.id === 'c')?.assigned).toBe('p1');
  });

  it('une tâche qui attend une autre n\'apparaît qu\'une fois celle-ci faite', () => {
    const asp = task('aspi', { cycle: { kind: 'interval', every: 7 } });
    const sol = task('sol', { cycle: { kind: 'interval', every: 7 }, after: 'aspi' });
    let s = stateWith([asp, sol]);
    let plan = dayPlan(s, MON);
    expect(plan.rows.map((r) => r.task.id)).toEqual(['aspi']);
    expect(plan.waiting.map((w) => [w.task.id, w.after.map((t) => t.id), w.all])).toEqual([['sol', ['aspi'], false]]);
    s = checkTask(s, 'aspi', ['p1'], MON, 1);
    plan = dayPlan(s, MON);
    expect(plan.rows.map((r) => r.task.id).sort()).toEqual(['aspi', 'sol']);
    s = checkTask(s, 'sol', ['p2'], MON, 2);
    // La semaine suivante, le sol attend de nouveau l'aspirateur
    expect(dayPlan(s, addDays(MON, 7)).waiting.map((w) => w.task.id)).toEqual(['sol']);
    // Supprimer l'aspirateur libère le sol
    expect(deleteTask(s, 'aspi').tasks[0].after).toBeNull();
  });

  it('plusieurs conditions : l’une suffit (le sol après le balai OU l’aspirateur), ou il les faut toutes', () => {
    const week = { kind: 'interval', every: 7 } as Cycle;
    const s = stateWith([task('balai', { name: 'Balai', cycle: week }), task('aspi', { uncovers: ['balai'], name: 'Aspirateur', cycle: week }), task('sol', { name: 'Serpillière', cycle: week, after: ['balai', 'aspi'] })]);
    const rowsOf = (st: AppState, day = MON) => dayPlan(st, day).rows.map((r) => r.task.id).sort();
    const waits = (st: AppState, day = MON) => dayPlan(st, day).waiting.map((w) => [w.task.id, w.after.map((t) => t.id), w.all]);
    // Rien de fait : la serpillière attend le balai ou l'aspirateur
    expect(rowsOf(s)).toEqual(['aspi', 'balai']);
    expect(waits(s)).toEqual([['sol', ['balai', 'aspi'], false]]);
    expect(taskNames(dayPlan(s, MON).waiting[0].after, false)).toBe('« Balai » ou « Aspirateur »');
    // L'aspirateur seul suffit ; le balai seul aussi
    const viaAspi = checkTask(s, 'aspi', ['p1'], MON, 1);
    expect(rowsOf(viaAspi)).toEqual(['aspi', 'balai', 'sol']);
    expect(waits(viaAspi)).toEqual([]);
    expect(rowsOf(checkTask(s, 'balai', ['p2'], MON, 1))).toContain('sol');
    // Faite : la semaine suivante elle attend de nouveau l'un des deux, puis revient dès que l'un est passé
    const done = checkTask(viaAspi, 'sol', ['p1'], MON, 2);
    const nextWeek = addDays(MON, 7);
    expect(waits(done, nextWeek)).toEqual([['sol', ['balai', 'aspi'], false]]);
    expect(rowsOf(checkTask(done, 'balai', ['p2'], nextWeek, 3), nextWeek)).toContain('sol');

    // « Toutes » : il faut le balai ET l'aspirateur ; ce qui manque encore est dit
    const both = { ...s, tasks: s.tasks.map((t) => (t.id === 'sol' ? { ...t, afterAll: true } : t)) };
    expect(waits(both)).toEqual([['sol', ['balai', 'aspi'], true]]);
    const half = checkTask(both, 'aspi', ['p1'], MON, 1);
    expect(waits(half)).toEqual([['sol', ['balai'], true]]);
    expect(taskNames(dayPlan(both, MON).waiting[0].after, true)).toBe('« Balai » et « Aspirateur »');
    expect(rowsOf(checkTask(half, 'balai', ['p2'], MON, 2))).toContain('sol');

    // Un aspirateur de pièce fait avec la tâche globale compte aussi
    const withGlobal = { ...s, tasks: [...s.tasks, task('partout', { name: 'Aspirateur partout', roomId: null, cycle: week, covers: ['aspi'] })] };
    expect(rowsOf(checkTask(withGlobal, 'partout', ['p1'], MON, 1))).toContain('sol');

    // Supprimer le balai : il reste l'aspirateur ; supprimer les deux : plus de condition
    const noBroom = deleteTask(s, 'balai');
    expect(noBroom.tasks.find((t) => t.id === 'sol')!.after).toEqual(['aspi']);
    expect(waits(noBroom)).toEqual([['sol', ['aspi'], false]]);
    expect(deleteTask(noBroom, 'aspi').tasks.find((t) => t.id === 'sol')!.after).toBeNull();

    // La liste des tâches d'avant : ancienne donnée, doublons, soi-même, tâche disparue
    expect(afterOf(task('x', { after: 'a' }))).toEqual(['a']);
    expect(afterOf(task('x', { after: ['a', 'a', 'x', 'b'] }))).toEqual(['a', 'b']);
    expect(afterOf(task('x', { after: ['a', 'zz'] }), [task('a')])).toEqual(['a']);
    expect(afterOf(task('x'))).toEqual([]);
    // « Toutes » n'a de sens qu'à partir de deux tâches
    expect(needsAllBefore(task('x', { after: ['a'], afterAll: true }))).toBe(false);
    expect(needsAllBefore(task('x', { after: ['a', 'b'], afterAll: true }))).toBe(true);
    expect(taskNames([task('a'), task('b'), task('c')], false)).toBe('« a », « b » ou « c »');
  });

  it('maximum de tâches par jour : on passe à l\'autre, puis on reporte', () => {
    const tasks = ['a', 'b', 'c', 'd', 'e'].map((id, i) => task(id, { minutes: 10 + i }));
    tasks.push(task('chats', { time: '08:00' }));
    let s = setMaxPerDay(stateWith(tasks), 2);
    for (let d = 0; d < 7; d++) {
      s = setCap(s, 'p1', d, 200, MON);
      s = setCap(s, 'p2', d, 200, MON);
    }
    const plan = dayPlan(s, MON);
    const count = (p: string) => plan.rows.filter((r) => r.assigned === p && !r.task.time).length;
    expect(count('p1')).toBe(2);
    expect(count('p2')).toBe(2);
    expect(plan.postponed).toHaveLength(1);
    expect(plan.rows.some((r) => r.task.id === 'chats')).toBe(true); // les heures fixes ne comptent pas
    // Le lendemain, une fois les autres faites, la tâche reportée revient
    for (const r of plan.rows) s = checkTask(s, r.task.id, [r.assigned], MON, 3);
    expect(dayPlan(s, addDays(MON, 1)).rows.map((r) => r.task.id)).toContain(plan.postponed[0].id);
  });

  it('groupes : créer, renommer, supprimer', () => {
    let s = stateWith([task('a', { group: 'Sols' })]);
    s = addGroup(s, 'Linge');
    s = addGroup(s, 'Sols');
    expect(allGroups(s)).toEqual(['Linge', 'Sols']);
    s = renameGroup(s, 'Linge', 'Lessive', 1);
    expect(allGroups(s)).toEqual(['Lessive', 'Sols']);
    s = deleteGroup(s, 'Sols', 2);
    expect(allGroups(s)).toEqual(['Lessive']);
    expect(s.tasks[0].group).toBe('');
  });
});

describe('animaux', () => {
  it('un animal ajouté se relie tout seul aux tâches qui parlent de lui', () => {
    let s = seedState(MON);
    s = addAnimal(s, { name: 'Mimi', species: 'chat' }, 1, 'mimi');
    s = addAnimal(s, { name: 'Pixel', species: 'chat', fur: 'noir' }, 2, 'pixel');
    const linked = s.tasks.filter((t) => t.animals?.length).map((t) => t.id).sort();
    expect(linked).toEqual(['t-chats-matin', 't-chats-soir', 't-litiere']);
    expect(s.tasks.find((t) => t.id === 't-litiere')?.animals).toEqual(['mimi', 'pixel']);
    expect(s.animals.map((a) => a.fur)).toEqual(['gris', 'noir']); // le 2e garde le pelage choisi
    s = checkTask(s, 't-chats-matin', ['p2'], MON, 5);
    const care = careOf(s, 'mimi', MON);
    expect(care[0].task.id).toBe('t-chats-matin'); // par heure
    expect(care[0].last?.by).toEqual(['p2']);
    expect(careLevel(care)).toBe('todo'); // le repas du soir et la litière restent à faire
    s = linkAnimal(s, 't-litiere', 'mimi', false, 6);
    s = removeAnimal(s, 'pixel', 7);
    expect(s.tasks.find((t) => t.id === 't-litiere')?.animals).toBeNull();
    expect(s.tasks.find((t) => t.id === 't-chats-soir')?.animals).toEqual(['mimi']);
  });

  it("l'écran d'accueil peut créer les animaux, et l'âge se lit simplement", () => {
    const s = setupState(MON, { kind: 'couple', name: 'X', people: ['A', 'B'], pets: ['chat', 'chien'], animals: [{ name: 'Mimi', species: 'chat' }, { name: 'Rex', species: 'chien' }], examples: true });
    expect(s.animals.map((a) => a.name)).toEqual(['Mimi', 'Rex']);
    expect(s.tasks.find((t) => t.id === 't-chien-matin')?.animals).toEqual(['a2']);
    expect(s.tasks.find((t) => t.id === 't-litiere')?.animals).toEqual(['a1']);
    expect(ageLabel('2026-09-01', MON)).toBe('3 mois');
    expect(ageLabel('2023-05-20', MON)).toBe('3 ans et demi');
    expect(ageLabel('2015-01-01', MON)).toBe('11 ans');
  });
});

describe('saisons et import', () => {
  it('hors saison, une tâche est en pause et reprend au début de sa saison', () => {
    // Arrosage d'hiver, tous les 3 jours de novembre à mars ; on est un lundi de décembre
    const hiver = task('hiver', { cycle: { kind: 'interval', every: 3 }, months: [10, 11, 0, 1, 2] });
    const ete = task('ete', { cycle: { kind: 'interval', every: 1 }, months: [3, 4, 5, 6, 7, 8, 9] });
    const s = stateWith([hiver, ete]);
    expect(dayPlan(s, MON).rows.map((r) => r.task.id)).toEqual(['hiver']);
    expect(nextDue(ete, MON)).toBe('2027-04-01');
    expect(isPaused(ete, MON)).toBe(true);
    expect(monthsLabel([10, 11, 0, 1, 2])).toBe('nov. à mars');
    expect(monthsLabel([10, 3])).toBe('avr., nov.');
    expect(taskCycleShort(ete)).toBe('chaque jour (avr. à oct.)');
    // En retard depuis l'été dernier : hors saison, elle attend avril sans être urgente
    const oreillers = task('oreillers', { cycle: { kind: 'interval', every: 182 }, months: [3, 4, 5, 6, 7] });
    const s2 = { ...stateWith([oreillers]), log: [{ id: 'x', taskId: 'oreillers', name: 'o', roomId: null, date: '2025-09-28', at: 1, by: [], points: 0, minutes: null, oneOff: false, coveredBy: null, imported: true }] };
    expect(dayPlan(s2, MON).rows).toHaveLength(0);
    expect(gauge(oreillers, '2025-09-28', MON)).toMatchObject({ level: 'ok', due: '2027-04-01' });
  });

  it('les longs intervalles se disent en mois', () => {
    expect(cycleShort({ kind: 'interval', every: 30 })).toBe('chaque mois');
    expect(cycleShort({ kind: 'interval', every: 182 })).toBe('tous les 6 mois');
    expect(cycleShort({ kind: 'interval', every: 365 })).toBe('chaque année');
    expect(cycleShort({ kind: 'interval', every: 14 })).toBe('toutes les 2 semaines');
    expect(cycleShort({ kind: 'interval', every: 4 })).toBe('tous les 4 j');
  });

  it("l'import remplace pièces et tâches, garde les personnes et ajoute les dates", () => {
    let s = stateWith([task('vieille')]);
    s = setPerson(s, 'p1', { fur: 'noir', acc: 'couronne' });
    s = checkTask(s, 'vieille', ['p1'], MON, 1);
    const file = {
      kind: 'menage-import' as const,
      version: 1 as const,
      home: { name: 'Chat-Haut' },
      rooms: [{ id: 'cuisine', name: 'Cuisine' }],
      groups: ['Animaux'],
      tasks: [
        task('frigo', { roomId: 'cuisine', cycle: { kind: 'interval', every: 122 } }),
        task('autre', { roomId: 'cuisine', assign: { kind: 'fixed', person: 'p9' }, never: ['p2', 'p9'] }),
      ],
      history: [{ taskId: 'frigo', date: '2026-09-01' }, { taskId: 'inconnue', date: '2026-09-01' }],
    };
    const out = mergeImport(s, file, 10);
    expect(out.home.name).toBe('Chat-Haut');
    expect(out.tasks.map((t) => t.id)).toEqual(['frigo', 'autre']);
    expect(out.tasks[1].assign).toEqual({ kind: 'auto' });
    expect(out.tasks[1].never).toEqual(['p2']);
    expect(out.people[0].acc).toBe('couronne');
    expect(out.log).toHaveLength(2); // la coche d'avant, plus la date importée
    expect(gauge(out.tasks[0], lastEntry(indexLog(out.log), 'frigo', MON)?.date ?? null, MON)?.due).toBe('2027-01-01');
    expect(stats(out, MON, MON, MON).p1.done).toBe(weight(10, 3)); // l'import ne donne pas de points
  });
});

describe('foyers de toutes tailles', () => {
  it('colocation à trois : chacun son tour, et la charge se répartit', () => {
    const base = setupState(MON, { kind: 'coloc', name: 'Coloc', people: ['A', 'B', 'C'], pets: [], examples: false });
    let s = { ...base, rooms: [{ id: 'r1', name: 'Cuisine' }], tasks: [task('tour', { assign: { kind: 'alternate' }, cycle: { kind: 'interval', every: 1 } }), ...['x', 'y', 'z'].map((id) => task(id))] };
    const plan = dayPlan(s, MON);
    expect(new Set(plan.rows.map((r) => r.assigned)).size).toBe(3);
    const who: string[] = [];
    for (let i = 0; i < 4; i++) {
      const d = addDays(MON, i);
      const r = dayPlan(s, d).rows.find((x) => x.task.id === 'tour')!;
      who.push(r.assigned);
      s = checkTask(s, 'tour', [r.assigned], d, i + 1);
    }
    expect(new Set(who.slice(0, 3)).size).toBe(3); // les trois y passent avant que ça recommence
    expect(who[3]).toBe(who[0]);
  });

  it('jamais pour plusieurs personnes', () => {
    const base = setupState(MON, { kind: 'famille', name: 'Famille', people: ['Papa', 'Maman', 'Léo'], pets: [], examples: false });
    const s = { ...base, rooms: [{ id: 'r1', name: 'Cuisine' }], tasks: [task('four', { never: ['p3', 'p2'] })] };
    expect(dayPlan(s, MON).rows[0].assigned).toBe('p1');
  });

  it('seul : la médaille se gagne en tenant 80 % de ce qui était prévu', () => {
    let s = setupState(MON, { kind: 'seul', name: 'Chez moi', people: ['Moi'], pets: [], examples: false });
    s = { ...s, rooms: [{ id: 'r1', name: 'Cuisine' }], tasks: [task('a', { minutes: 15 })] }; // 16 pts
    for (let d = 0; d < 7; d++) s = setCap(s, 'p1', d, d === 0 ? 20 : 0, MON);
    s = checkTask(s, 'a', ['p1'], MON, 1);
    expect(leaders(stats(s, MON, MON, MON))).toEqual(['p1']); // 16 sur 20 : 80 %
    s = setCap(s, 'p1', 0, 30, MON);
    expect(leaders(stats(s, MON, MON, MON))).toEqual([]); // 16 sur 30
  });

  it('une personne qui part garde son historique mais sort de la répartition', () => {
    let s = setupState(MON, { kind: 'coloc', name: 'Coloc', people: ['A', 'B', 'C'], pets: [], examples: false });
    s = { ...s, rooms: [{ id: 'r1', name: 'Cuisine' }], tasks: [task('a', { assign: { kind: 'fixed', person: 'p3' } }), task('b'), task('c')] };
    s = checkTask(s, 'a', ['p3'], MON, 1);
    s = removePerson(s, 'p3', 2);
    expect(s.people.find((p) => p.id === 'p3')?.left).toBe(true);
    expect(s.log).toHaveLength(1);
    expect(dayPlan(s, addDays(MON, 7)).rows.every((r) => r.assigned !== 'p3')).toBe(true);
    s = addPerson(s, 'D', 'pd', MON);
    expect(s.caps.pd).toHaveLength(7);
    expect(dayPlan(s, addDays(MON, 7)).rows.some((r) => r.assigned === 'pd')).toBe(true);
  });

  it('chaque type de foyer a un contenu de départ cohérent', () => {
    for (const kind of ['seul', 'couple', 'coloc', 'famille'] as const) {
      const s = setupState(MON, { kind, name: 'X', people: kind === 'seul' ? ['A'] : ['A', 'B', 'C'].slice(0, kind === 'couple' ? 2 : 3), pets: ['chat', 'chien'], examples: true });
      expect(s.home.kind).toBe(kind);
      expect(s.rooms.length).toBeGreaterThan(4);
      expect(s.tasks.every((t) => t.roomId === null || s.rooms.some((r) => r.id === t.roomId))).toBe(true);
      expect(s.tasks.some((t) => t.id === 't-chien-matin')).toBe(true);
      expect(dayPlan(s, MON).rows.length).toBeGreaterThan(3);
    }
  });
});

describe('chrono : les points suivent le temps réel', () => {
  const fixed = (p: string): Assign => ({ kind: 'fixed', person: p });
  const late = { cycle: { kind: 'interval', every: 120 } as Cycle, startOn: '2026-10-01' };

  it('après coup, sans chrono : on dit le temps réellement passé, et les points suivent', () => {
    // Cochée sans chrono : elle vaut son estimation (30 min)
    let s = checkTask(stateWith([task('a', { minutes: 30 }), task('b', { minutes: 15 })]), 'a', ['p1'], MON, 1);
    expect(s.log[0]).toMatchObject({ points: weight(30, 3), minutes: null });
    expect(s.log[0].est).toBeUndefined();
    const who = dayPlan(s, MON).rows.map((r) => [r.task.id, r.assigned]);
    // Elle a pris une heure en réalité : les points montent, l'estimation d'origine reste notée
    s = setEntryMinutes(s, s.log[0].id, 60, 2);
    expect(s.log[0]).toMatchObject({ points: weight(60, 3), est: weight(30, 3), minutes: 60, typed: true });
    // La prochaine estimation en tient compte : la moyenne entre 30 et 60, comme une première mesure au chrono
    expect(s.tasks[0]).toMatchObject({ minutes: 45, measures: [60], updatedAt: 2 });
    const plan = dayPlan(s, MON);
    expect(plan.done.p1).toBe(weight(60, 3));
    expect(plan.rows.find((r) => r.task.id === 'a')!.points).toBe(weight(60, 3));
    // La répartition du jour ne bouge pas
    expect(plan.rows.map((r) => [r.task.id, r.assigned])).toEqual(who);
    // On se ravise : 50 minutes. La mesure remplace l'autre au lieu de s'ajouter, à partir de l'estimation de départ
    s = setEntryMinutes(s, s.log[0].id, 50, 3);
    expect(s.log[0]).toMatchObject({ points: weight(50, 3), est: weight(30, 3), minutes: 50 });
    expect(s.tasks[0]).toMatchObject({ minutes: 40, measures: [50] });
    // Cochée d'emblée avec un temps saisi : pareil qu'un chrono, mais on sait que c'est une saisie
    const typed = checkTask(stateWith([task('a', { minutes: 30 })]), 'a', ['p1'], MON, 1, 55, true);
    expect(typed.log[0]).toMatchObject({ points: weight(55, 3), est: weight(30, 3), minutes: 55, typed: true });
    expect(checkTask(stateWith([task('a', { minutes: 30 })]), 'a', ['p1'], MON, 1, 55).log[0].typed).toBeUndefined();
    // Une moyenne arrondie (14 et 25 font 20) ne fait pas perdre l'estimation de départ quand on se ravise
    let odd = checkTask(stateWith([task('a', { minutes: 14 })]), 'a', ['p1'], MON, 1);
    odd = setEntryMinutes(odd, odd.log[0].id, 25, 2);
    expect(odd.tasks[0].minutes).toBe(20);
    odd = setEntryMinutes(odd, odd.log[0].id, 18, 3);
    expect(odd.tasks[0]).toMatchObject({ minutes: 16, measures: [18] });
    expect(odd.log[0]).toMatchObject({ points: weight(18, 3), est: weight(14, 3) });
    // Même durée, durée nulle, entrée inconnue : rien ne change
    expect(setEntryMinutes(s, s.log[0].id, 50, 4)).toBe(s);
    expect(setEntryMinutes(s, s.log[0].id, 0, 4)).toBe(s);
    expect(setEntryMinutes(s, 'inconnue', 20, 4)).toBe(s);
  });

  it('corriger un temps mesuré au chrono : la mesure est remplacée parmi les autres', () => {
    let s = stateWith([task('a', { minutes: 30, cycle: { kind: 'interval', every: 1 } })]);
    s = checkTask(s, 'a', ['p1'], MON, 1, 20);
    s = checkTask(s, 'a', ['p1'], addDays(MON, 1), 2, 30);
    expect(s.tasks[0]).toMatchObject({ minutes: 25, measures: [20, 30] });
    // Le chrono du deuxième jour a tourné trop longtemps : c'était 24 minutes, pas 30
    s = setEntryMinutes(s, s.log[1].id, 24, 3);
    expect(s.log[1]).toMatchObject({ minutes: 24, points: weight(24, 3), est: weight(25, 3) });
    expect(s.tasks[0]).toMatchObject({ minutes: 22, measures: [20, 24] });
    // Une tâche faite « avec la globale » n'a pas de temps à elle
    const g = stateWith([task('g', { roomId: null, covers: ['c'] }), task('c')]);
    const done = checkTask(g, 'g', ['p1'], MON, 1);
    const covered = done.log.find((e) => e.coveredBy)!;
    expect(setEntryMinutes(done, covered.id, 40, 2)).toBe(done);
  });

  it('une tâche chronométrée compte pour le temps passé, pas pour son estimation', () => {
    let s = stateWith([task('a', { minutes: 15 }), task('b', { minutes: 15 })]);
    const who = dayPlan(s, MON).rows.map((r) => [r.task.id, r.assigned]);
    s = checkTask(s, 'a', ['p1'], MON, 1, 5);
    expect(s.log[0]).toMatchObject({ points: weight(5, 3), est: weight(15, 3), minutes: 5 });
    const plan = dayPlan(s, MON);
    const row = plan.rows.find((r) => r.task.id === 'a')!;
    expect(row.points).toBe(6);
    expect(plan.done.p1).toBe(6);
    // Le total prévu suit : tout cocher fait 100 %
    expect(plan.planned[row.assigned]).toBe(plan.rows.filter((r) => r.assigned === row.assigned).reduce((a, r) => a + r.points, 0));
    // La répartition ne bouge pas, même si l'estimation de la tâche a changé
    expect(plan.rows.map((r) => [r.task.id, r.assigned])).toEqual(who);
    // Sans chrono : les points de l'estimation, comme avant
    s = checkTask(s, 'b', ['p2'], MON, 2);
    expect(s.log[1].points).toBe(weight(15, 3));
    expect(s.log[1].est).toBeUndefined();
    // Moins vite que prévu : plus de points
    const slow = checkTask(stateWith([task('a', { minutes: 15 })]), 'a', ['p1'], MON, 1, 30);
    expect(slow.log[0]).toMatchObject({ points: weight(30, 3), est: 16 });
  });

  it('plus vite que prévu : une tâche qui attendait un jour moins chargé rejoint la journée', () => {
    // Hugo a 20 points par jour : sa cuisine du jour les prend tous, deux tâches en retard attendent
    const tasks = [
      task('cuisine', { minutes: 19, cycle: { kind: 'interval', every: 1 }, assign: fixed('p1') }),
      task('four', { minutes: 9, ...late, assign: fixed('p1') }),
      task('frigo', { minutes: 9, ...late, assign: fixed('p1') }),
    ];
    let s = stateWith(tasks);
    const before = dayPlan(s, MON);
    expect(before.rows.map((r) => r.task.id)).toEqual(['cuisine']);
    expect(before.spread.map((t) => t.id)).toEqual(['four', 'frigo']);
    expect(before.gained.p1).toBe(0);
    // La cuisine en 9 minutes au lieu de 19 : 10 points gagnés, le four revient (et lui seul)
    s = checkTask(s, 'cuisine', ['p1'], MON, 1, 9);
    let plan = dayPlan(s, MON);
    expect(plan.gained.p1).toBe(10);
    expect(plan.rows.map((r) => [r.task.id, r.points, r.planned, !!r.bonus, r.assigned])).toEqual([['four', 10, 10, true, 'p1'], ['cuisine', 10, 20, false, 'p1']]);
    expect(plan.spread.map((t) => t.id)).toEqual(['frigo']);
    expect(plan.planned.p1).toBe(20);
    expect(plan.done.p1).toBe(10);
    // Cocher la tâche ajoutée n'en fait pas venir une autre : la place gagnée est prise
    s = checkTask(s, 'four', ['p1'], MON, 2);
    plan = dayPlan(s, MON);
    expect(plan.rows.map((r) => [r.task.id, !!r.done, !!r.bonus]).sort()).toEqual([['cuisine', true, false], ['four', true, true]]);
    expect(plan.spread.map((t) => t.id)).toEqual(['frigo']);
    // Elle fait partie de la journée : tout est fait, 20 points sur 20
    expect([plan.done.p1, plan.planned.p1]).toEqual([20, 20]);
    // Faite au chrono elle aussi, encore plus vite : le temps gagné s'ajoute, le frigo peut venir
    const fast = dayPlan(checkTask(removeEntry(s, s.log[1].id), 'four', ['p1'], MON, 2, 2), MON);
    expect(fast.gained.p1).toBe(17);
    expect(fast.rows.filter((r) => r.bonus).map((r) => [r.task.id, !!r.done])).toEqual([['four', true], ['frigo', false]]);
    // Décocher la tâche rapide : plus de temps gagné, donc plus de tâche « ajoutée »
    const undone = removeEntry(removeEntry(s, s.log[1].id), s.log[0].id);
    const back = dayPlan(undone, MON);
    expect(back.gained.p1).toBe(0);
    expect(back.rows.some((r) => r.bonus)).toBe(false);
  });

  it('pas de tâche ajoutée sans vrai gain', () => {
    const tasks = [
      task('cuisine', { minutes: 19, cycle: { kind: 'interval', every: 1 }, assign: fixed('p1') }),
      task('four', { minutes: 39, ...late, assign: fixed('p1') }),
    ];
    const base = stateWith(tasks);
    // Moins vite que prévu, ou sans chrono : rien ne bouge
    expect(dayPlan(checkTask(base, 'cuisine', ['p1'], MON, 1, 30), MON).rows.map((r) => r.task.id)).toEqual(['cuisine']);
    expect(dayPlan(checkTask(base, 'cuisine', ['p1'], MON, 1), MON).rows.map((r) => r.task.id)).toEqual(['cuisine']);
    // Un petit gain (2 points) ne fait pas venir une tâche de 40 points
    expect(dayPlan(checkTask(base, 'cuisine', ['p1'], MON, 1, 17), MON).rows.map((r) => r.task.id)).toEqual(['cuisine']);
    // C'est Jennifer qui a fait la tâche d'Hugo : pas de place gagnée pour Hugo
    expect(dayPlan(checkTask(base, 'cuisine', ['p2'], MON, 1, 5), MON).rows.map((r) => r.task.id)).toEqual(['cuisine']);
    // La règle d'étalement coupée : tout est déjà là, rien à ajouter
    const all = dayPlan(checkTask({ ...base, rules: { maxPerDay: null, spread: false } }, 'cuisine', ['p1'], MON, 1, 5), MON);
    expect(all.rows.some((r) => r.bonus)).toBe(false);
  });

  it('plus rien en attente : une prochaine tâche est avancée (sauf heure fixe, jours fixes ou condition)', () => {
    const tasks = [
      task('cuisine', { minutes: 19, cycle: { kind: 'interval', every: 1 }, assign: fixed('p1') }),
      task('aspi', { minutes: 9, cycle: { kind: 'interval', every: 7 }, assign: fixed('p1') }), // faite il y a 5 jours : prévue mercredi
      task('vitres', { minutes: 9, cycle: { kind: 'interval', every: 60 }, assign: fixed('p1') }), // faite il y a 5 jours : bien trop tôt
      task('poubelle', { minutes: 4, cycle: { kind: 'weekdays', days: [2] }, assign: fixed('p1') }), // le mercredi, pas avant
      task('plantes', { minutes: 4, cycle: { kind: 'interval', every: 4 }, time: '18:00', assign: fixed('p1'), startOn: '2026-12-08' }), // heure fixe
      task('lessive', { minutes: 4, cycle: { kind: 'interval', every: 4 }, after: 'cuisine', assign: fixed('p1'), startOn: '2026-12-08' }), // condition
    ];
    let s = stateWith(tasks);
    s = checkTask(checkTask(s, 'aspi', ['p1'], '2026-12-02', 1), 'vitres', ['p1'], '2026-12-02', 1);
    expect(dayPlan(s, MON).rows.map((r) => r.task.id)).toEqual(['cuisine']);
    // La cuisine en 9 minutes : 10 points gagnés, l'aspirateur de mercredi est avancé
    s = checkTask(s, 'cuisine', ['p1'], MON, 5, 9);
    let plan = dayPlan(s, MON);
    expect(plan.rows.map((r) => [r.task.id, !!r.bonus, !!r.early, r.due, r.late])).toEqual([['cuisine', false, false, MON, 0], ['aspi', true, true, '2026-12-09', -2]]);
    expect([plan.done.p1, plan.planned.p1]).toEqual([10, 20]);
    // Faite : elle reste dans la journée, et rien d'autre ne vient
    s = checkTask(s, 'aspi', ['p1'], MON, 6);
    plan = dayPlan(s, MON);
    expect(plan.rows.map((r) => [r.task.id, !!r.done, !!r.early])).toEqual([['cuisine', true, false], ['aspi', true, true]]);
    expect(plan.extras).toEqual([]);
    expect([plan.done.p1, plan.planned.p1]).toEqual([20, 20]);
    // Et mercredi, elle n'est plus à faire
    expect(dayPlan(s, '2026-12-09').rows.some((r) => r.task.id === 'aspi')).toBe(false);
  });

  it('une tâche en retard qui attend passe avant une tâche à avancer', () => {
    const tasks = [
      task('cuisine', { minutes: 19, cycle: { kind: 'interval', every: 1 }, assign: fixed('p1') }),
      task('aspi', { minutes: 9, cycle: { kind: 'interval', every: 7 }, assign: fixed('p1') }),
      task('four', { minutes: 9, ...late, assign: fixed('p1') }),
    ];
    let s = checkTask(stateWith(tasks), 'aspi', ['p1'], '2026-12-02', 1);
    s = checkTask(s, 'cuisine', ['p1'], MON, 5, 9);
    expect(dayPlan(s, MON).rows.filter((r) => r.bonus).map((r) => [r.task.id, !!r.early])).toEqual([['four', false]]);
    // Sans temps gagné, une tâche faite en avance reste « en plus », comme avant
    const plain = checkTask(checkTask(stateWith(tasks), 'aspi', ['p1'], '2026-12-02', 1), 'aspi', ['p1'], MON, 7);
    const plan = dayPlan(plain, MON);
    expect(plan.rows.some((r) => r.task.id === 'aspi')).toBe(false);
    expect(plan.extras.map((e) => e.taskId)).toEqual(['aspi']);
  });
});

describe('tâches à la suite d’une autre', () => {
  const TUE = '2026-12-08';
  const WED = '2026-12-09';
  const at = (day: string, h: number, m = 0) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), h, m).getTime();
  const laundry = () => [
    task('lancer', { name: 'Lancer la machine', cycle: { kind: 'interval', every: 3 } }),
    task('etendre', { name: 'Étendre le linge', cycle: { kind: 'after', task: 'lancer', delay: 90 }, assign: { kind: 'same' } }),
    task('ranger', { name: 'Ranger le linge', cycle: { kind: 'after', task: 'etendre', delay: 1440 } }),
    task('lit', { cycle: { kind: 'interval', every: 1 } }),
  ];
  const ids = (s: AppState, day: string) => dayPlan(s, day).rows.map((r) => r.task.id);

  it('dit les délais simplement', () => {
    expect([0, 30, 60, 90, 150, 1440, 2880].map(delayText)).toEqual(['0 min', '30 min', '1 h', '1 h 30', '2 h 30', '1 jour', '2 jours']);
    const t = laundry();
    expect(taskCycleShort(t[1], t)).toBe('1 h 30 après « Lancer la machine »');
    expect(taskCycleShort(t[2], t)).toBe('le lendemain de « Étendre le linge »');
    expect(cycleShort({ kind: 'after', task: 'x', delay: 0 }, t)).toBe('juste après une autre tâche');
    expect(cycleLabel(t[1].cycle, t)).toBe('1 h 30 après « Lancer la machine », à chaque fois');
    expect(followsTask(t, t[2], 'lancer')).toBe(true);
    expect(followsTask(t, t[0], 'ranger')).toBe(false);
  });

  it('la machine lancée, étendre arrive 1 h 30 après, puis ranger le lendemain', () => {
    let s = stateWith(laundry());
    expect(ids(s, MON).sort()).toEqual(['lancer', 'lit']);
    const who = dayPlan(s, MON).rows.map((r) => [r.task.id, r.assigned]);
    // Jennifer lance la machine à 14 h : étendre apparaît pour elle, à 15 h 30
    s = checkTask(s, 'lancer', ['p2'], MON, at(MON, 14));
    expect(s.log[0].clock).toBe('14:00');
    let plan = dayPlan(s, MON);
    expect(plan.rows.find((r) => r.task.id === 'etendre')).toMatchObject({ at: '15:30', assigned: 'p2', done: null, late: 0 });
    expect(plan.rows.some((r) => r.task.id === 'ranger')).toBe(false);
    // Les autres tâches n'ont pas changé de mains
    expect(plan.rows.filter((r) => r.task.id !== 'etendre').map((r) => [r.task.id, r.assigned])).toEqual(who);
    const plannedBefore = { ...plan.planned };
    // Étendu à 15 h 40 : c'est coché, et ranger est pour demain (sans heure)
    s = checkTask(s, 'etendre', ['p2'], MON, at(MON, 15, 40));
    plan = dayPlan(s, MON);
    expect(plan.rows.find((r) => r.task.id === 'etendre')!.done).not.toBeNull();
    // Une fois cochée, la suite reste dans la journée de qui avait lancé la machine : rien ne passe chez l'autre
    expect(plan.rows.find((r) => r.task.id === 'etendre')!.assigned).toBe('p2');
    expect(plan.planned).toEqual(plannedBefore);
    expect(plan.rows.some((r) => r.task.id === 'ranger')).toBe(false);
    expect(dayPlan(s, TUE).rows.find((r) => r.task.id === 'ranger')).toMatchObject({ at: null, late: 0, due: TUE });
    expect(ids(s, TUE)).not.toContain('etendre');
    // La semaine compte le rangement de demain
    expect(weekNeed(s, MON).perDay[1]).toBeGreaterThanOrEqual(weight(10, 3));
    expect(weekNeed(stateWith(laundry()), MON).perDay[1]).toBeLessThan(weekNeed(s, MON).perDay[1]);
    // Pas rangé mardi : en retard mercredi ; rangé : la suite est finie jusqu'à la prochaine machine
    expect(dayPlan(s, WED).rows.find((r) => r.task.id === 'ranger')).toMatchObject({ late: 1 });
    s = checkTask(s, 'ranger', ['p1'], WED, at(WED, 9));
    expect(ids(s, '2026-12-10')).not.toContain('ranger');
    expect(chainDue(s.tasks[2], indexLog(s.log), '2026-12-12')).toBeNull();
  });

  it('la liste du jour montre toute la chaîne : ce que la machine va déclencher, jusqu’au bout', () => {
    const steps = (s: AppState, day: string) => dayPlan(s, day).next.map((n) => [n.task.id, n.after.id, n.depth, n.due]);
    let s = stateWith(laundry());
    // Avant de lancer : étendre puis ranger sont annoncés sous la machine, sans avoir de ligne ni compter dans la journée
    expect(steps(s, MON)).toEqual([['etendre', 'lancer', 1, null], ['ranger', 'etendre', 2, null]]);
    expect(ids(s, MON).sort()).toEqual(['lancer', 'lit']);
    const before = dayPlan(s, MON).planned;
    expect(before.p1 + before.p2).toBe(2 * weight(10, 3));
    // Machine lancée : étendre a sa ligne, juste sous la machine ; ranger reste annoncé, à la suite d'étendre
    s = checkTask(s, 'lancer', ['p2'], MON, at(MON, 14));
    let plan = dayPlan(s, MON);
    const order = plan.rows.map((r) => r.task.id);
    expect(order.indexOf('etendre')).toBe(order.indexOf('lancer') + 1);
    expect(plan.rows.find((r) => r.task.id === 'etendre')!.chainBy).toEqual(['p2']);
    expect(plan.rows.find((r) => r.task.id === 'lit')!.chainBy).toBeUndefined();
    expect(steps(s, MON)).toEqual([['ranger', 'etendre', 1, null]]);
    // Étendu : ranger est déclenché pour demain, il reste annoncé aujourd'hui avec son jour
    s = checkTask(s, 'etendre', ['p2'], MON, at(MON, 15, 40));
    expect(steps(s, MON)).toEqual([['ranger', 'etendre', 1, TUE]]);
    // Le lendemain, ranger a sa ligne : plus rien à annoncer
    plan = dayPlan(s, TUE);
    expect(plan.rows.map((r) => r.task.id)).toContain('ranger');
    expect(plan.next).toEqual([]);
  });

  it('une machine lancée hors planning annonce aussi sa suite ; une suite hors saison ne s’annonce pas', () => {
    const steps = (s: AppState, day: string) => dayPlan(s, day).next.map((n) => [n.task.id, n.after.id, n.depth, n.due]);
    const tasks = laundry();
    tasks[0] = { ...tasks[0], cycle: { kind: 'ondemand' } };
    tasks[1] = { ...tasks[1], cycle: { kind: 'after', task: 'lancer', delay: 1440 } };
    let s = stateWith(tasks);
    // La machine n'est pas dans la liste : rien à annoncer
    expect(steps(s, MON)).toEqual([]);
    s = checkTask(s, 'lancer', ['p1'], MON, at(MON, 9));
    expect(dayPlan(s, MON).extras.map((e) => e.taskId)).toEqual(['lancer']);
    expect(steps(s, MON)).toEqual([['etendre', 'lancer', 1, TUE], ['ranger', 'etendre', 2, null]]);
    // Étendre seulement l'été : en décembre, ni elle ni la suite qui en dépend ne s'annoncent
    const summer = { ...s, tasks: s.tasks.map((t) => (t.id === 'etendre' ? { ...t, months: [6, 7, 8] } : t)) };
    expect(steps(summer, MON)).toEqual([]);
  });

  it('chaque suite se range sous la tâche qui la déclenche, le reste garde son ordre', () => {
    const row = (id: string, after?: string) => ({ task: task(id, after ? { cycle: { kind: 'after', task: after, delay: 0 } } : {}) }) as PlanRow;
    const order = (rows: PlanRow[]) => chainOrder(rows).map((r) => r.task.id);
    expect(order([row('c', 'b'), row('x'), row('a'), row('b', 'a'), row('y'), row('z', 'absente')])).toEqual(['x', 'a', 'b', 'c', 'y', 'z']);
    expect(order([row('b2', 'a'), row('a'), row('b1', 'a')])).toEqual(['a', 'b2', 'b1']);
    // Une boucle ne fait disparaître personne
    expect(order([row('a', 'b'), row('b', 'a')])).toEqual(['a', 'b']);
    expect(order([])).toEqual([]);
  });

  it('une machine tard le soir : étendre passe au lendemain ; deux machines dans la journée : deux fois', () => {
    let s = checkTask(stateWith(laundry()), 'lancer', ['p1'], MON, at(MON, 23, 30));
    expect(ids(s, MON)).not.toContain('etendre');
    expect(dayPlan(s, TUE).rows.find((r) => r.task.id === 'etendre')).toMatchObject({ at: '01:00', assigned: 'p1', due: TUE });
    // Deux machines le même jour
    s = checkTask(stateWith(laundry()), 'lancer', ['p1'], MON, at(MON, 9));
    s = checkTask(s, 'etendre', ['p1'], MON, at(MON, 10, 45));
    expect(dayPlan(s, MON).rows.find((r) => r.task.id === 'etendre')!.done).not.toBeNull();
    s = checkTask(s, 'lancer', ['p1'], MON, at(MON, 14));
    expect(dayPlan(s, MON).rows.find((r) => r.task.id === 'etendre')).toMatchObject({ at: '15:30', done: null });
    // Décocher la machine : plus rien à étendre
    const undone = removeEntry(s, s.log[2].id);
    expect(dayPlan(undone, MON).rows.find((r) => r.task.id === 'etendre')!.done).not.toBeNull();
  });

  it('juste après, pièces, besoin de la semaine, suppression', () => {
    const tasks = laundry();
    tasks[1] = { ...tasks[1], cycle: { kind: 'after', task: 'lancer', delay: 0 }, assign: { kind: 'auto' } };
    let s = stateWith(tasks);
    // Dans les pièces : en attente (sans jauge) tant que la machine n'est pas lancée, « à faire » ensuite
    let rooms = roomsState(s, MON);
    expect(rooms.rooms[0].onDemand.map((t) => t.id)).toEqual(['etendre', 'ranger']);
    s = checkTask(s, 'lancer', ['p1'], MON, at(MON, 14));
    expect(dayPlan(s, MON).rows.find((r) => r.task.id === 'etendre')).toMatchObject({ at: '14:00' });
    rooms = roomsState(s, MON);
    expect(rooms.rooms[0].tasks.find((g) => g.task.id === 'etendre')).toMatchObject({ level: 'todo', due: MON });
    // Une semaine type compte la suite aussi souvent que la machine
    const w = weight(10, 3);
    expect(typicalWeekNeed(s)).toBe(Math.round(w * 7 + 3 * w * (7 / 3)));
    // Une tâche créée après coup ne réclame pas les machines d'avant
    const later = { ...s, tasks: s.tasks.map((t) => (t.id === 'etendre' ? { ...t, startOn: TUE } : t)) };
    expect(ids(later, TUE)).not.toContain('etendre');
    // Cochée après coup pour la veille : pas d'heure connue, la suite est due ce jour-là
    const back = checkTask(stateWith(laundry()), 'lancer', ['p1'], MON, at(TUE, 10));
    expect(back.log[0].clock).toBeUndefined();
    expect(dayPlan(back, TUE).rows.find((r) => r.task.id === 'etendre')).toMatchObject({ at: null, late: 1, due: MON });
    // Supprimer la machine : la suite passe « à la demande »
    const gone = deleteTask(s, 'lancer');
    expect(gone.tasks.find((t) => t.id === 'etendre')!.cycle).toEqual({ kind: 'ondemand' });
  });
});

describe('prendre pour aujourd’hui une tâche qui attend', () => {
  const full = () =>
    stateWith([
      task('cuisine', { minutes: 19, cycle: { kind: 'interval', every: 1 }, assign: { kind: 'fixed', person: 'p1' } }),
      task('four', { minutes: 9, cycle: { kind: 'interval', every: 120 }, startOn: '2026-10-01', assign: { kind: 'fixed', person: 'p1' } }),
      task('frigo', { minutes: 9, cycle: { kind: 'interval', every: 120 }, startOn: '2026-10-01', assign: { kind: 'fixed', person: 'p1' } }),
    ]);

  it('elle rejoint la journée sans déplacer les autres, et se remet à plus tard', () => {
    let s = full();
    const before = dayPlan(s, MON);
    expect(before.rows.map((r) => r.task.id)).toEqual(['cuisine']);
    expect(before.spread.map((t) => t.id).sort()).toEqual(['four', 'frigo']);
    s = pullTask(s, 'four', MON, 'p1', 1);
    let plan = dayPlan(s, MON);
    expect(plan.rows.map((r) => [r.task.id, !!r.pulled]).sort()).toEqual([['cuisine', false], ['four', true]]);
    expect(plan.spread.map((t) => t.id)).toEqual(['frigo']);
    // La journée grandit d'autant : 20 + 10 points
    expect(plan.planned.p1).toBe(before.planned.p1 + weight(9, 3));
    // Mais pas l'objectif affiché : c'est un bonus à faire, qui comptera « en plus » une fois fait
    expect(dayScores(s, plan, MON).p1.goal).toBe(before.planned.p1);
    expect(dayScores(s, plan, MON).p1.bonus).toBe(weight(9, 3));
    // Le lendemain, la marque ne vaut plus : elle attend de nouveau
    expect(dayPlan(s, addDays(MON, 1)).rows.some((r) => r.task.id === 'four' && r.pulled)).toBe(false);
    // Remise à plus tard
    expect(dayPlan(unpullTask(s, 'four', 2), MON).spread.map((t) => t.id).sort()).toEqual(['four', 'frigo']);
    // Cochée : comptée dans la journée ; la marque reste ce jour-là, pour la retrouver si on décoche
    s = checkTask(s, 'four', ['p1'], MON, 3);
    plan = dayPlan(s, MON);
    expect(plan.rows.find((r) => r.task.id === 'four')!.done).not.toBeNull();
    expect(plan.done.p1).toBe(weight(9, 3));
    expect(s.tasks.find((t) => t.id === 'four')!.pulled?.date).toBe(MON);
    // Faite : toujours en plus, l'objectif n'a pas bougé
    expect(dayScores(s, plan, MON).p1).toEqual({ done: 0, goal: before.planned.p1, extra: weight(9, 3), bonus: 0 });
  });

  it('prise par quelqu’un d’autre que la personne prévue, et au-delà du maximum par jour', () => {
    let s = stateWith([
      task('a', { cycle: { kind: 'interval', every: 1 } }),
      task('b', { cycle: { kind: 'interval', every: 1 } }),
      task('c', { cycle: { kind: 'interval', every: 7 }, assign: { kind: 'fixed', person: 'p1' } }),
    ]);
    s = setMaxPerDay(s, 1);
    const plan = dayPlan(s, MON);
    expect(plan.postponed.map((t) => t.id)).toEqual(['c']);
    const pulled = dayPlan(pullTask(s, 'c', MON, 'p2', 1), MON);
    expect(pulled.postponed).toEqual([]);
    expect(pulled.rows.find((r) => r.task.id === 'c')).toMatchObject({ assigned: 'p2', pulled: true });
    // Sans compte sur l'appareil : elle va à la personne prévue
    expect(dayPlan(pullTask(s, 'c', MON, null, 1), MON).rows.find((r) => r.task.id === 'c')).toMatchObject({ assigned: 'p1', pulled: true });
  });
});

describe('une tâche pas faite reste à la même personne (réglage)', () => {
  const TUE = addDays(MON, 1);
  // Lundi, l'aspirateur revient à quelqu'un ; ce jour-là, cette personne fait aussi un gros imprévu,
  // si bien que mardi, à la charge, l'aspirateur passerait à l'autre
  const setup = (keepLate: boolean) => {
    let s = stateWith([task('aspi', { minutes: 30 })]);
    s = { ...s, rules: { ...s.rules, keepLate } };
    const monday = dayPlan(s, MON).rows.find((r) => r.task.id === 'aspi')!.assigned;
    const other = monday === 'p1' ? 'p2' : 'p1';
    s = addOneOffDone(s, { name: 'Grand rangement', minutes: 90, hardness: 3, roomId: null }, [monday], MON, 1);
    return { s, monday, other };
  };

  it('sans le réglage, le retard est redistribué selon la charge', () => {
    const { s, other } = setup(false);
    const row = dayPlan(s, TUE).rows.find((r) => r.task.id === 'aspi')!;
    expect(row.late).toBe(1);
    expect(row.assigned).toBe(other);
  });

  it('avec le réglage, elle reste à qui l\'avait le jour prévu, les jours suivants aussi', () => {
    const { s, monday } = setup(true);
    expect(dayPlan(s, TUE).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(monday);
    expect(dayPlan(s, addDays(MON, 3)).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(monday);
    // Le jour prévu lui-même ne change pas
    expect(dayPlan(s, MON).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(monday);
  });

  it('absente le lendemain : la tâche passe à l\'autre ce jour-là, puis lui revient', () => {
    const { s, monday, other } = setup(true);
    const away = addAbsence(s, monday, TUE, TUE);
    expect(dayPlan(away, TUE).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(other);
    expect(dayPlan(away, addDays(MON, 2)).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(monday);
  });

  it('journée pleine : elle attend un autre jour au lieu de passer à l\'autre', () => {
    const { s, monday } = setup(true);
    // Celle qui avait la tâche n'a presque plus de points, et sa journée est déjà prise par une tâche quotidienne
    // (son lundi est assez large pour que l'aspirateur lui revienne ce jour-là)
    const caps = { ...s.caps, [monday]: [60, 5, 20, 20, 20, 20, 20] };
    const daily = task('lit', { cycle: { kind: 'interval', every: 1 }, assign: { kind: 'fixed', person: monday }, startOn: TUE });
    const full = { ...s, caps, weekCaps: { [MON]: caps }, tasks: [...s.tasks, daily] };
    expect(dayPlan(full, MON).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(monday);
    const plan = dayPlan(full, TUE);
    // Elle n'est pas passée à l'autre : elle attend un jour où il y a de la place
    expect(plan.rows.find((r) => r.task.id === 'aspi')).toBeUndefined();
    expect(plan.spread.map((t) => t.id)).toContain('aspi');
    // Sans le réglage, elle serait allée à l'autre
    const free = dayPlan({ ...full, rules: { ...full.rules, keepLate: false } }, TUE).rows.find((r) => r.task.id === 'aspi');
    expect(free?.assigned).not.toBe(monday);
  });

  it('une tâche attribuée à quelqu\'un en particulier ne change pas, et un échange accepté passe avant', () => {
    let s = stateWith([task('fixe', { assign: { kind: 'fixed', person: 'p2' } })]);
    s = { ...s, rules: { ...s.rules, keepLate: true } };
    expect(dayPlan(s, TUE).rows.find((r) => r.task.id === 'fixe')!.assigned).toBe('p2');
    const { s: base, monday, other } = setup(true);
    let sw = proposeSwap(base, 'aspi', TUE, monday, other, 1);
    sw = answerSwap(sw, sw.swaps[sw.swaps.length - 1].id, true, 2);
    expect(dayPlan(sw, TUE).rows.find((r) => r.task.id === 'aspi')!.assigned).toBe(other);
  });
});

describe('score du jour affiché', () => {
  const fixed = (p: string): Assign => ({ kind: 'fixed', person: p });
  const base = () => stateWith([task('a', { assign: fixed('p1') }), task('b', { assign: fixed('p1') }), task('c', { assign: fixed('p2') })]);
  const w = () => dayPlan(base(), MON).rows[0].points;

  it('l\'objectif, ce sont ses tâches prévues ; tout coché fait 100 %', () => {
    let s = base();
    expect(dayScores(s, dayPlan(s, MON), MON)).toEqual({ p1: { done: 0, goal: 2 * w(), extra: 0, bonus: 0 }, p2: { done: 0, goal: w(), extra: 0, bonus: 0 } });
    s = checkTask(checkTask(s, 'a', ['p1'], MON, 1), 'b', ['p1'], MON, 2);
    expect(dayScores(s, dayPlan(s, MON), MON).p1).toEqual({ done: 2 * w(), goal: 2 * w(), extra: 0, bonus: 0 });
  });

  it('une tâche prévue pour l\'un, cochée par l\'autre : elle sort de l\'objectif du premier, et compte en plus pour l\'autre', () => {
    const s = checkTask(base(), 'a', ['p2'], MON, 1);
    const sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p1).toEqual({ done: 0, goal: w(), extra: 0, bonus: 0 });
    expect(sc.p2).toEqual({ done: 0, goal: w(), extra: w(), bonus: 0 });
  });

  it('une tâche ponctuelle, ou récupérée d\'un autre, n\'agrandit pas l\'objectif : elle compte en plus', () => {
    let s = addOneOffDone(base(), { name: 'Grand rangement', minutes: 30, hardness: 3, roomId: null }, ['p1'], MON, 1);
    let sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p1.goal).toBe(2 * w());
    expect(sc.p1.extra).toBe(dayPlan(s, MON).done.p1);
    // Hugo récupère la tâche de Jennifer : pas dans son objectif, ni dans celui de Jennifer
    s = takeTask(base(), 'c', MON, 'p2', 'p1', 2);
    sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p1.goal).toBe(2 * w());
    // Elle sort de ce que Jennifer a à faire, et devient un bonus à faire pour Hugo
    expect(sc.p2.goal).toBe(0);
    expect(sc.p1.bonus).toBe(w());
    s = checkTask(s, 'c', ['p1'], MON, 3);
    sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p1).toEqual({ done: 0, goal: 2 * w(), extra: w(), bonus: 0 });
  });

  it('un échange accepté : moins à faire pour qui la proposait, un bonus pour qui l\'accepte', () => {
    let s = proposeSwap(base(), 'a', MON, 'p1', 'p2', 1);
    // En attente : rien ne bouge
    expect(dayScores(s, dayPlan(s, MON), MON).p1.goal).toBe(2 * w());
    s = answerSwap(s, s.swaps[0].id, true, 2);
    let sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p1).toEqual({ done: 0, goal: w(), extra: 0, bonus: 0 });
    expect(sc.p2).toEqual({ done: 0, goal: w(), extra: 0, bonus: w() });
    s = checkTask(s, 'a', ['p2'], MON, 3);
    sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p2).toEqual({ done: 0, goal: w(), extra: w(), bonus: 0 });
  });

  it('faite à deux : chacun sa part dans son objectif', () => {
    const s = checkTask(base(), 'a', ['p1', 'p2'], MON, 1);
    const sc = dayScores(s, dayPlan(s, MON), MON);
    expect(sc.p1.done).toBe(w() / 2);
    expect(sc.p1.goal).toBe(w() / 2 + w());
    expect(sc.p2.extra).toBe(w() / 2);
  });
});

describe('pièce prioritaire', () => {
  const two = (tasks: Task[]): AppState => ({ ...stateWith(tasks), rooms: [{ id: 'r1', name: 'Chambre' }, { id: 'r2', name: 'Salon' }] });
  const base = () => two([
    task('poussiere', { name: 'Poussière', group: 'P' }),
    task('salon', { name: 'poussiere (grande)', group: 'P', roomId: 'r2' }),
    task('autre', { name: 'Lustre', group: 'P', roomId: 'r2' }),
    task('tout', { name: 'Poussière', group: 'P', roomId: null, covers: ['autre'] }),
  ]);
  const skipped = (s: AppState) => dayPlan(s, MON).skipped.map((x) => `${x.by.id}>${x.task.id}`).sort();

  it('par défaut tout l’appartement, comme avant, sans rien ajouter', () => {
    expect(priorityRoomOf(base())).toBeNull();
    expect(skipped(base())).toEqual(['tout>autre']);
  });
  it('une pièce choisie : ses tâches remplacent les mêmes ailleurs (groupe et nom), pas tout le groupe', () => {
    const s = setPriorityRoom(base(), 'r2', 1);
    expect(s.tasks.find((t) => t.id === 'salon')!.covers).toEqual(['poussiere', 'tout']);
    expect(coversOf(s, s.tasks.find((t) => t.id === 'autre')!)).toEqual([]);
    expect(skipped(s)).toEqual(['salon>poussiere', 'salon>tout']);
    // Cocher la prioritaire marque les autres faites
    expect(checkTask(s, 'salon', ['p1'], MON, 1).log.map((e) => e.taskId).sort()).toEqual(['poussiere', 'salon', 'tout']);
  });
  it('l’ancienne pièce garde ses choix, sans effet, et les retrouve', () => {
    let s = setPriorityRoom(base(), 'r2', 1);
    expect(coversOf(s, s.tasks.find((t) => t.id === 'tout')!)).toEqual([]);
    s = setPriorityRoom(s, null, 2);
    expect(coversOf(s, s.tasks.find((t) => t.id === 'tout')!)).toContain('autre');
  });
  it('décochée : aucune, rien ne saute ; pièce supprimée : retour à tout l’appartement', () => {
    expect(skipped(setPriorityRoom(base(), undefined, 1))).toEqual([]);
    const s = setPriorityRoom({ ...base(), rooms: [...base().rooms, { id: 'r3', name: 'Cave' }] }, 'r3', 1);
    expect(priorityRoomOf(deleteRoom(s, 'r3'))).toBeNull();
  });
});

describe('vacances de tout le foyer', () => {
  const daily = task('chaque', { cycle: { kind: 'interval', every: 1 } });
  const done = (s: AppState, id: string, d: string) => checkTask(s, id, ['p1'], d, Date.parse(d + 'T10:00:00'));
  const base = () => done(stateWith([daily, task('hebdo')]), 'chaque', MON);
  const D = (n: number) => addDays(MON, n);

  it('les deux absents ou « tout le foyer » : le ménage est en pause', () => {
    const both = addAbsence(addAbsence(base(), 'p1', D(1), D(5)), 'p2', D(2), D(4));
    expect(homeAway(both, D(1))).toBe(false);
    expect(dayPlan(both, D(1)).rows.length).toBeGreaterThan(0);
    expect(dayPlan(both, D(3)).rows).toEqual([]);
    expect(awayUntil(both, D(2))).toBe(D(4));
    const all = addAbsence(base(), HOUSEHOLD, D(1), D(5));
    expect(dayPlan(all, D(1)).rows).toEqual([]);
    expect(dayPlan(all, D(1)).spread).toEqual([]);
    expect(awayUntil(all, MON)).toBeNull();
  });
  it('au retour : à faire, mais pas en retard ; le retard d’avant le départ reste', () => {
    const s = addAbsence(base(), HOUSEHOLD, D(1), D(5));
    const plan = dayPlan(s, D(6));
    const row = plan.rows.find((r) => r.task.id === 'chaque')!;
    expect([row.late, row.urgent]).toEqual([0, false]);
    // « hebdo » était prévue le lundi, pas faite : un jour de retard, pas six
    expect(catchUp(s, MON, D(6))).toBe(D(5));
    const room = roomsState(s, D(6)).rooms[0].tasks.find((g) => g.task.id === 'chaque')!;
    expect(room.level).toBe('todo');
  });
  it('au retour, ce qui s’est accumulé s’étale au lieu de tomber le même jour', () => {
    const many = Array.from({ length: 12 }, (_, i) => task('g' + i, { away: 'grow', minutes: 40, startOn: D(2), cycle: { kind: 'interval', every: 30 } }));
    const s = addAbsence(stateWith(many), HOUSEHOLD, D(1), D(5));
    const plan = dayPlan(s, D(6));
    expect(plan.spread.length).toBeGreaterThan(0);
    expect(plan.rows.length + plan.spread.length).toBe(12);
  });
  it('une tâche faite pendant les vacances compte en plus', () => {
    const s = done(addAbsence(base(), HOUSEHOLD, D(1), D(5)), 'hebdo', D(3));
    const plan = dayPlan(s, D(3));
    expect(plan.extras.map((e) => e.taskId)).toEqual(['hebdo']);
    expect(dayScores(s, plan, D(3)).p1).toMatchObject({ goal: 0 });
  });
  it('rentrés plus tôt : les tâches reprennent le jour même', () => {
    let s = addAbsence(addAbsence(base(), HOUSEHOLD, D(1), D(5)), 'p1', D(3), D(9));
    s = endHolidays(s, D(3));
    expect(s.absences.map((a) => [a.from, a.to])).toEqual([[D(1), D(2)]]);
    expect(dayPlan(s, D(3)).rows.length).toBeGreaterThan(0);
  });
  it('le besoin de la semaine attend le retour, sans répéter les jours vides', () => {
    const s = addAbsence(base(), HOUSEHOLD, D(1), D(5));
    const n = weekNeed(s, D(1));
    expect(n.perDay.slice(1, 6)).toEqual([0, 0, 0, 0, 0]);
    expect(n.perDay[6]).toBe(22);
  });
});

describe('les sols : l’aspirateur passe avant le balai', () => {
  const rooms = [{ id: 'r1', name: 'Salon' }, { id: 'r2', name: 'Salle de bains' }, { id: 'r3', name: 'Terrasse' }];
  const floors = (over: Partial<Record<string, Partial<Task>>> = {}): AppState => ({
    ...stateWith([
      task('balai-salon', { name: 'Balais', group: 'Sols', ...over['balai-salon'] }),
      task('balai-sdb', { name: 'Passer le balais (salle de bain)', roomId: 'r2', group: 'Sols' }),
      task('balai-dehors', { name: 'Balais', roomId: 'r3', group: 'Sols' }),
      task('canape', { name: 'Nettoyer sous le canapé', group: 'Sols' }),
      task('grand', { name: 'Balais (grand)', roomId: null, group: 'Sols', ...over.grand }),
      task('serpi', { name: 'Serpillère', roomId: null, group: 'Sols' }),
      task('aspi', { name: 'Aspirateur', roomId: null, group: 'Sols', ...over.aspi }),
    ]),
    rooms,
  });
  const skipped = (s: AppState, d = MON) => dayPlan(s, d).skipped.map((x) => `${x.by.id}>${x.task.id}`).sort();

  it('l’aspirateur global remplace le balai global et ceux des pièces, sans réglage ; pas dehors, ni la serpillière', () => {
    expect(skipped(floors())).toEqual(['aspi>balai-salon', 'aspi>balai-sdb', 'aspi>grand']);
  });
  it('cocher l’aspirateur coche les balais, même en retard et même s’il n’était pas prévu', () => {
    const s = floors({ aspi: { startOn: addDays(MON, 20) } });
    const d = addDays(MON, 3);
    expect(skipped(s, d)).toEqual(['grand>balai-salon', 'grand>balai-sdb']);
    const after = checkTask(s, 'aspi', ['p1'], d, 1);
    expect(after.log.map((e) => e.taskId).sort()).toEqual(['aspi', 'balai-salon', 'balai-sdb', 'grand']);
    expect(after.log.filter((e) => e.coveredBy).every((e) => e.points === 0)).toBe(true);
    // Le grand balai ne coche pas l'aspirateur
    expect(checkTask(s, 'grand', ['p1'], d, 1).log.map((e) => e.taskId)).not.toContain('aspi');
  });
  it('faite, elle remet leur compteur à zéro ; réglage décoché, elles sautent seulement ce jour-là', () => {
    const next = (s: AppState, id: string) => {
      const t = s.tasks.find((x) => x.id === id)!;
      return dueWith(s, t, lastEntry(indexLog(s.log), id, addDays(MON, 3))?.date ?? null, addDays(MON, 3));
    };
    const d = addDays(MON, 3);
    const yes = checkTask(floors(), 'aspi', ['p1'], d, 1);
    expect([next(yes, 'grand'), next(yes, 'balai-salon')]).toEqual([addDays(d, 7), addDays(d, 7)]);
    const no = checkTask(floors({ aspi: { resetCovers: false } }), 'aspi', ['p1'], d, 1);
    expect(no.log).toHaveLength(1);
    expect(skipped(no, d)).toContain('aspi>grand');
    expect(next(no, 'grand')).toBe(MON);
    expect(dayPlan(no, addDays(d, 1)).rows.some((r) => r.task.id === 'grand')).toBe(true);
  });
  it('dans une même pièce aussi, sans qu’elle soit prioritaire', () => {
    const s = floors({ aspi: { roomId: 'r1' }, grand: { startOn: addDays(MON, 20) } });
    expect(skipped(s)).toEqual(['aspi>balai-salon']);
  });
  it('ce qu’on a décoché reste à faire', () => {
    expect(skipped(floors({ aspi: { uncovers: ['balai-salon', 'grand'] }, grand: { uncovers: ['balai-salon'] } }))).toEqual(['grand>balai-sdb']);
  });
  it('en retard un jour chargé, il ne s’efface pas alors que les balais sautent', () => {
    const s = floors({ aspi: { minutes: 90, hardness: 5 } });
    const plan = dayPlan(s, addDays(MON, 2));
    expect(plan.skipped.length).toBe(3);
    expect(plan.rows.some((r) => r.task.id === 'aspi')).toBe(true);
  });
});

describe('ajouter à la main une tâche à la journée', () => {
  const far = { startOn: addDays(MON, 20) };
  const base = () => stateWith([
    task('due', {}),
    task('loin', far),
    task('demande', { cycle: { kind: 'ondemand' } }),
    task('hiver', { months: [6] }),
    task('suite', { cycle: { kind: 'after', task: 'loin', delay: 60 } }),
    task('apres', { after: ['loin'] }),
    task('faite', { cycle: { kind: 'once', date: addDays(MON, -3) } }),
  ]);
  const add = (s: AppState, id: string, by: string | null = 'p1') => pullTask(s, id, MON, by, 1);
  const row = (s: AppState, id: string, d = MON) => dayPlan(s, d).rows.find((r) => r.task.id === id);

  it('n’importe laquelle : pas encore due, à la demande, hors saison, à la suite ou sous condition', () => {
    for (const id of ['loin', 'demande', 'hiver', 'suite', 'apres']) {
      expect(row(base(), id)).toBeUndefined();
      expect(row(add(base(), id, 'p2'), id)).toMatchObject({ assigned: 'p2', pulled: true, late: 0, done: null });
      // Seulement ce jour-là
      expect(row(add(base(), id), id, addDays(MON, 1))?.pulled).toBeUndefined();
    }
  });
  it('la liste proposée : ni celles du jour, ni une ponctuelle déjà faite ; les ajoutées y restent', () => {
    let s = checkTask(base(), 'faite', ['p1'], addDays(MON, -1), 1);
    const list = (st: AppState) => addableTasks(st, dayPlan(st, MON), MON).map((x) => [x.task.id, !!x.row]);
    expect(list(s).map((x) => x[0]).sort()).toEqual(['apres', 'demande', 'hiver', 'loin', 'suite']);
    s = add(s, 'loin');
    expect(list(s)).toContainEqual(['loin', true]);
    s = checkTask(s, 'loin', ['p1'], MON, 2);
    expect(list(s).map((x) => x[0])).not.toContain('loin');
  });
  it('elle compte en plus de l’objectif, avant comme après l’avoir cochée ; décochée, elle reste', () => {
    const two = stateWith([task('due', {}), task('loin', far)]);
    let s = add(two, 'loin');
    const w = taskWeight(s.tasks[1]);
    const goal = dayScores(two, dayPlan(two, MON), MON).p1.goal;
    expect(dayScores(s, dayPlan(s, MON), MON).p1).toMatchObject({ goal, bonus: w, extra: 0 });
    s = checkTask(s, 'loin', ['p1'], MON, 2);
    expect(row(s, 'loin')!.done).toBeTruthy();
    expect(dayScores(s, dayPlan(s, MON), MON).p1).toMatchObject({ goal, bonus: 0, extra: w });
    s = removeEntry(s, s.log[0].id);
    expect(row(s, 'loin')).toMatchObject({ pulled: true, done: null });
  });
  it('un balai ajouté exprès ne saute pas à cause de l’aspirateur', () => {
    const s = stateWith([task('balai', { name: 'Balai' }), task('aspi', { name: 'Aspirateur' })]);
    expect(row(s, 'balai')).toBeUndefined();
    expect(row(add(s, 'balai'), 'balai')).toMatchObject({ pulled: true });
  });
});

describe('qui avait quoi, noté chaque jour', () => {
  const TUE = addDays(MON, 1);
  const WED = addDays(MON, 2);
  const many = (): AppState => {
    const s = stateWith(Array.from({ length: 6 }, (_, i) => task('t' + i, { minutes: 5 + i })));
    return { ...s, rules: { ...s.rules, spread: false } };
  };
  const who = (s: AppState, d: string) => Object.fromEntries(dayPlan(s, d).rows.filter((r) => !r.done).map((r) => [r.task.id, r.assigned]));

  it('rien n’est coché : chacun garde les mêmes tâches, même si tout le reste change', () => {
    let s = rememberDay(many(), MON);
    const monday = who(s, MON);
    expect(Object.keys(monday)).toHaveLength(6);
    // Le lendemain : de nouvelles tâches, d'autres durées, d'autres capacités
    s = { ...s, tasks: [...s.tasks.map((t, i) => ({ ...t, minutes: 60 - i * 7 })), task('neuve', { minutes: 90, startOn: MON })], caps: { p1: [5, 5, 5, 5, 5, 5, 5], p2: [90, 90, 90, 90, 90, 90, 90] }, weekCaps: {}, rules: { ...s.rules, spread: false } };
    const tuesday = who(s, TUE);
    for (const id of Object.keys(monday)) expect(tuesday[id]).toBe(monday[id]);
    s = rememberDay(s, TUE);
    expect(who(s, WED).neuve).toBe(tuesday.neuve);
  });
  it('récupérée par l’autre et pas faite : elle reste à l’autre', () => {
    let s = rememberDay(many(), MON);
    const from = who(s, MON).t0;
    const to = from === 'p1' ? 'p2' : 'p1';
    s = rememberDay(takeTask(s, 't0', MON, from, to, 1), MON);
    expect(who(s, TUE).t0).toBe(to);
    expect(who({ ...s, owners: [] }, TUE).t0).toBe(to);
  });
  it('pendant une absence l’autre la prend, puis elle revient', () => {
    let s = rememberDay(many(), MON);
    const from = who(s, MON).t0;
    s = rememberDay(addAbsence(s, from, TUE, TUE), TUE);
    expect(who(s, TUE).t0).not.toBe(from);
    expect(who(s, WED).t0).toBe(from);
  });
  it('faite : la prochaine fois, elle est de nouveau répartie', () => {
    let s = rememberDay(stateWith([task('a', { cycle: { kind: 'interval', every: 2 }, assign: { kind: 'alternate' } })]), MON);
    const first = who(s, MON).a;
    s = checkTask(s, 'a', [first], MON, 1);
    expect(who(s, WED).a).not.toBe(first);
  });
  it('sans changement, le même état ; les vieux jours s’effacent', () => {
    const s = rememberDay(many(), MON);
    expect(rememberDay(s, MON)).toBe(s);
    expect(rememberDay(s, addDays(MON, 60)).owners!.map((o) => o.date)).toEqual([addDays(MON, 60)]);
    expect(fromEntities(toEntities(s), s).owners).toEqual(s.owners);
  });
});

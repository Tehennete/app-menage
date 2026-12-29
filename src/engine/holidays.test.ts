import { describe, expect, it } from 'vitest';
import type { AppState, Task } from './types';
import { addAbsence, checkTask, emptyState } from './actions';
import { HOUSEHOLD, dayPlan, gauge, holidaysOf } from './engine';
import { guessAway } from './awayMode';
import { beforeLeaving, holidayOn, setHoliday, setOnVisitList, visitTasks, visitText } from './holidays';
import { addDays } from './dates';

const MON = '2026-12-07';
const D = (n: number) => addDays(MON, n);
const task = (name: string, every: number, over: Partial<Task> = {}): Task => ({
  id: name, name, roomId: 'r', group: '', minutes: 5, hardness: 1, cycle: { kind: 'interval', every }, time: null,
  assign: { kind: 'auto' }, covers: [], measures: [], startOn: MON, updatedAt: 0, ...over,
});
const make = (tasks: Task[], done: Record<string, number>): AppState => {
  let s: AppState = {
    ...emptyState(MON, [{ id: 'p1', name: 'Hugo' }, { id: 'p2', name: 'Jennifer' }]),
    rooms: [{ id: 'r', name: 'Cuisine' }],
    animals: [{ id: 'mimi', name: 'Mimi' }, { id: 'pixel', name: 'Pixel' }] as AppState['animals'],
    tasks,
  };
  for (const [id, n] of Object.entries(done)) s = checkTask(s, id, ['p1'], D(n), Date.parse(D(n) + 'T10:00:00'));
  return s;
};
/** Partis du jour 3 au jour 9 compris. */
const away = (s: AppState, patch = {}) => setHoliday(addAbsence(s, HOUSEHOLD, D(3), D(9)), D(3), patch);
const row = (s: AppState, n: number, id: string) => dayPlan(s, D(n)).rows.find((r) => r.task.id === id);

describe('ce que devient une tâche quand on part', () => {
  it('deviné d’après le nom et le groupe', () => {
    const g = (n: string, every = 3, group = '') => guessAway(task(n, every, { group }));
    expect(['Laver la vaisselle', 'Faire le lit', 'Achats de Noël', 'Recyclage'].map((n) => g(n))).toEqual(['pause', 'pause', 'pause', 'pause']);
    expect([g('Nourrir les chats (matin)', 1), g('Litière intérieur')]).toEqual(['pets-do', 'pets-do']);
    expect(g("Nettoyer l'arbre à chat", 182)).toBe('pets-grow');
    expect([g('Balais (grand)', 7), g('Serpillère', 14), g('Aspirateur', 14)]).toEqual(['pets-grow', 'pets-grow', 'pets-grow']);
    expect(g('Enlever la poussière', 21)).toBe('grow');
    expect([g('Arroser les fleurs'), g('Laver le bac du lombricomposteur', 42, 'Plantes')]).toEqual(['do', 'grow']);
  });

  it('la vaisselle pas cochée avant le départ : aucun retard au retour', () => {
    const s = away(make([task('Vaisselle', 1)], { Vaisselle: 0 }));
    expect(row(s, 2, 'Vaisselle')!.late).toBe(1);
    expect([row(s, 10, 'Vaisselle')!.late, row(s, 10, 'Vaisselle')!.urgent]).toEqual([0, false]);
    expect(row(s, 11, 'Vaisselle')!.late).toBe(1);
  });

  it('pareil pour deux absences posées chacun de son côté', () => {
    let s = make([task('Vaisselle', 1)], { Vaisselle: 0 });
    s = addAbsence(addAbsence(s, 'p1', D(3), D(9)), 'p2', D(3), D(9));
    expect(row(s, 10, 'Vaisselle')!.late).toBe(0);
    s = setHoliday(s, D(4), { stay: ['mimi'] });
    expect(holidaysOf(s)).toMatchObject([{ from: D(3), to: D(9), stay: ['mimi'] }]);
  });

  it('une tâche longue en pause reprend son compteur ; son retard d’avant reste', () => {
    const s = away(make([task('Toilettes', 14), task('Four', 5)], { Toilettes: 0, Four: 2 }));
    expect(gauge(s.tasks[0], D(0), D(10), s)!.due).toBe(D(21));
    expect(gauge(s.tasks[1], D(2), D(10), s)!.due).toBe(D(14));
    const late = away(make([task('Toilettes', 14, { startOn: D(1) })], {}));
    expect(gauge(late.tasks[0], null, D(10), late)!.due).toBe(D(8));
  });

  it('la poussière et le balai : à faire au retour si des animaux restent, sinon le balai attend', () => {
    const base = make([task('Poussière', 5), task('Balai', 5)], { Poussière: 0, Balai: 0 });
    expect(row(away(base), 10, 'Poussière')!.late).toBe(0);
    expect(row(away(base), 10, 'Balai')).toBeUndefined();
    expect(row(away(base, { stay: ['mimi'] }), 10, 'Balai')!.late).toBe(0);
  });

  it('chats seuls : rien pendant, la litière au retour ; avec une visite, elle suit son rythme', () => {
    const base = make([task('Litière', 3)], { Litière: 2 });
    const alone = away(base, { stay: ['mimi'] });
    for (let n = 3; n <= 9; n++) expect(dayPlan(alone, D(n)).rows).toEqual([]);
    expect(row(alone, 10, 'Litière')!.late).toBe(0);
    // Faite les jours 5 et 8 par la personne qui passe : la prochaine est le jour 11
    const visited = away(base, { stay: ['mimi'], visit: 'passe' });
    expect(row(visited, 10, 'Litière')).toBeUndefined();
    expect(row(visited, 11, 'Litière')!.late).toBe(0);
  });

  it('une tâche liée à un seul animal ne suit que lui', () => {
    const s = make([task('Cachet de Mimi', 1, { animals: ['mimi'] })], { 'Cachet de Mimi': 2 });
    const names = (stay: string[]) => { const x = away(s, { stay, visit: 'passe' }); return visitTasks(x, holidayOn(x, D(3))!, D(0)).length; };
    expect([names(['pixel']), names(['mimi'])]).toEqual([0, 1]);
  });
});

describe('la liste pour qui passe', () => {
  const base = () => away(make([task('Vaisselle', 1), task('Nourrir les chats', 1, { time: '08:00' }), task('Litière', 3), task('Arroser les fleurs', 3), task('Arroser (été)', 1, { months: [5, 6, 7] })], { Litière: 2, 'Arroser les fleurs': 1 }), { stay: ['mimi', 'pixel'], visit: 'passe', note: 'Croquettes sous l’évier.' });

  it('les bonnes tâches, les bons jours, un message prêt à envoyer', () => {
    const s = base();
    const h = holidayOn(s, D(5))!;
    expect(visitTasks(s, h, D(2)).map((v) => [v.task.name, v.daily, v.dates.length])).toEqual([['Nourrir les chats', true, 7], ['Arroser les fleurs', false, 2], ['Litière', false, 2]]);
    const text = visitText(s, h, D(2));
    expect(text).toContain('du 10 décembre au 16 décembre');
    expect(text).toContain('Mimi et Pixel');
    expect(text).toContain('• Nourrir les chats (Cuisine) : chaque jour, vers 8h');
    expect(text).toContain('• Litière (Cuisine) : sam. 12 décembre, mar. 15 décembre');
    expect(text.endsWith('Croquettes sous l’évier.')).toBe(true);
    expect(text).not.toContain('Vaisselle');
  });

  it('en cours de route : seulement ce qui reste', () => {
    const s = base();
    expect(visitTasks(s, holidayOn(s, D(6))!, D(6)).map((v) => v.dates[0])).toEqual([D(6), D(7), D(8)]);
  });

  it('ajouter et retirer : retenu pour la prochaine fois', () => {
    let s = base();
    const h = holidayOn(s, D(3))!;
    s = setOnVisitList(setOnVisitList(s, h, 'Vaisselle', true, 1), h, 'Litière', false, 1);
    expect(s.tasks.find((t) => t.id === 'Vaisselle')!.away).toBe('do');
    expect(s.tasks.find((t) => t.id === 'Litière')!.away).toBe('pets-grow');
    const names = visitTasks(s, h, D(2)).map((v) => v.task.name);
    expect(names).toContain('Vaisselle');
    expect(names).not.toContain('Litière');
  });
});

describe('la veille du départ', () => {
  it('les poubelles et les plantes, qu’on peut prendre pour aujourd’hui', () => {
    let s = away(make([task('Vider la poubelle', 7), task('Arroser les fleurs', 3), task('Vaisselle', 1)], { 'Vider la poubelle': 1, 'Arroser les fleurs': 1, Vaisselle: 2 }));
    expect(beforeLeaving(s, D(2)).map((t) => t.id)).toEqual(['Vider la poubelle', 'Arroser les fleurs']);
    expect(beforeLeaving(s, D(1))).toEqual([]);
    expect(row(s, 2, 'Vider la poubelle')).toBeUndefined();
    s = { ...s, tasks: s.tasks.map((t) => (t.id === 'Vider la poubelle' ? { ...t, pulled: { date: D(2), by: 'p1' } } : t)) };
    expect(row(s, 2, 'Vider la poubelle')).toMatchObject({ pulled: true, late: 0 });
    // Quelqu'un passe : les plantes sont pour lui
    expect(beforeLeaving(setHoliday(s, D(3), { visit: 'passe' }), D(2)).map((t) => t.id)).toEqual(['Vider la poubelle']);
  });
});

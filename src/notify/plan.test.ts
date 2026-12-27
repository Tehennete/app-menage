import { describe, expect, it } from 'vitest';
import { answerSwap, cancelSwap, checkTask, proposeSwap, takeTask, seedState, setPushDevice, toggleThanks } from '../engine/actions';
import { dayPlan } from '../engine/engine';
import type { AppState } from '../engine/types';
import { addNote, markRead } from '../engine/together';
import { CHAIN_NUDGE, DEFAULT_PREFS, chainRecipients, eventNotes, fullPrefs, isEventTag, localNow, notesFor, pushPayload, worthAnnouncing } from './plan';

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

  it('tout le foyer en vacances : ni résumé, ni heure fixe ; la veille du retour, le soir annonce demain', () => {
    const s = { ...seedState(MON), absences: [{ id: 'v', person: 'foyer', from: MON, to: '2026-12-08' }] };
    const prefs = { ...DEFAULT_PREFS, evening: true };
    for (const c of ['08:35', '19:10', '21:00']) expect(notesFor(s, 'p1', prefs, MON, c, new Set())).toEqual([]);
    const evening = notesFor(s, 'p1', prefs, '2026-12-08', prefs.eveningAt, new Set());
    expect(evening.map((n) => n.tag)).toEqual(['soir']);
    expect(evening[0].body).toContain('Demain');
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
  it('une suite pas encore cochée est relancée une demi-heure après, une seule fois', () => {
    const base = seedState(MON);
    const first = base.tasks.find((t) => !t.time && t.cycle.kind === 'interval')!;
    const follow = { ...first, id: 'suite', name: 'Étendre le linge', time: null, after: null, covers: [], cycle: { kind: 'after' as const, task: first.id, delay: 90 }, assign: { kind: 'same' as const }, startOn: MON };
    const t = (h: number, m = 0) => new Date(2026, 11, 7, h, m).getTime();
    let s = checkTask({ ...base, tasks: [...base.tasks, follow] }, first.id, ['p2'], MON, t(14));
    const prefs = { ...DEFAULT_PREFS, morning: false };
    const notes = (clock: string, sent: string[] = [], p = prefs) => notesFor(s, 'p2', p, MON, clock, new Set(sent));
    const one = 'suite:suite:15:30';
    expect(CHAIN_NUDGE).toBe(30);
    // Le premier rappel est parti à 15 h 30 ; à 15 h 59 rien de plus, à 16 h la relance
    expect(notes('15:59', [one])).toEqual([]);
    expect(notes('16:00', [one])).toEqual([{ tag: 'relance:suite:15:30', title: 'Étendre le linge · toujours à faire', body: `Prévue à 15h30, 1 h 30 après « ${first.name} ».` }]);
    expect(notes('16:05', [one, 'relance:suite:15:30'])).toEqual([]);
    // Le serveur était en pause à 15 h 30 : à 16 h, c'est le premier rappel qui part, pas les deux d'un coup
    expect(notes('16:00').map((n) => n.tag)).toEqual([one]);
    // Cochée entre-temps : pas de relance. Rappels de la journée coupés : rien non plus
    expect(notes('16:00', [one], { ...prefs, fixed: false })).toEqual([]);
    s = checkTask(s, 'suite', ['p2'], MON, t(15, 50));
    expect(notes('16:00', [one])).toEqual([]);
    // Une suite de 23 h 50 n'est pas relancée après minuit
    s = checkTask({ ...base, tasks: [...base.tasks, { ...follow, cycle: { kind: 'after' as const, task: first.id, delay: 10 } }] }, first.id, ['p2'], MON, t(23, 40));
    expect(notes('23:50').map((n) => n.tag)).toEqual(['suite:suite:23:50']);
    expect(notes('23:59', ['suite:suite:23:50'])).toEqual([]);
  });
  it('si la personne à qui revient la suite n’a pas de rappels, celle qui a lancé la machine est prévenue', () => {
    const base = seedState(MON);
    const first = base.tasks.find((t) => !t.time && t.cycle.kind === 'interval')!;
    const follow = { ...first, id: 'suite', name: 'Étendre le linge', time: null, after: null, covers: [], cycle: { kind: 'after' as const, task: first.id, delay: 90 }, assign: { kind: 'fixed' as const, person: 'p1' }, startOn: MON };
    const t = (h: number, m = 0) => new Date(2026, 11, 7, h, m).getTime();
    const devices = (s: AppState, on: Record<string, string[]>) => ({ ...s, people: s.people.map((p) => ({ ...p, pushDevices: on[p.id] ?? [] })) });
    const done = checkTask({ ...base, tasks: [...base.tasks, follow] }, first.id, ['p2'], MON, t(14));
    const prefs = { ...DEFAULT_PREFS, morning: false };
    const tags = (s: AppState, who: string, clock = '15:30') => notesFor(s, who, prefs, MON, clock, new Set()).map((n) => n.tag);
    const p1 = done.people.find((p) => p.id === 'p1')!.name;
    // La suite revient à p1, qui a un appareil abonné : lui seul est prévenu
    let s = devices(done, { p1: ['a'], p2: ['b'] });
    const row = dayPlan(s, MON).rows.find((r) => r.task.id === 'suite')!;
    expect([row.assigned, row.chainBy]).toEqual(['p1', ['p2']]);
    expect(chainRecipients(s, row)).toEqual(['p1']);
    expect(tags(s, 'p1')).toEqual(['suite:suite:15:30']);
    expect(tags(s, 'p2')).toEqual([]);
    // p1 n'a aucun appareil abonné : p2, qui a lancé la machine, reçoit le rappel (et la relance) à sa place
    s = devices(done, { p2: ['b'] });
    expect(chainRecipients(s, dayPlan(s, MON).rows.find((r) => r.task.id === 'suite')!)).toEqual(['p1', 'p2']);
    expect(notesFor(s, 'p2', prefs, MON, '15:30', new Set())).toEqual([
      { tag: 'suite:suite:15:30', title: 'Étendre le linge · 15h30', body: `C'est le moment : 1 h 30 après « ${first.name} ». Pour ${p1}, qui n'a pas activé les notifications.` },
    ]);
    expect(notesFor(s, 'p2', prefs, MON, '16:00', new Set(['suite:suite:15:30'])).map((n) => n.tag)).toEqual(['relance:suite:15:30']);
    // p1 reste prévenu s'il a quand même un abonnement que l'app n'a pas encore noté
    expect(tags(s, 'p1')).toEqual(['suite:suite:15:30']);
    // Personne n'a d'appareil : seule la personne prévue est concernée
    expect(chainRecipients(done, dayPlan(done, MON).rows.find((r) => r.task.id === 'suite')!)).toEqual(['p1']);
  });
});

describe('notifications entre nous', () => {
  // Un lundi à 14 h, heure de Paris
  const NOW = new Date('2026-12-07T13:00:00Z').getTime();
  const QUIET = { ...DEFAULT_PREFS, morning: false, fixed: false };
  const at = (s: ReturnType<typeof seedState>, who: string, sent: string[] = [], now = NOW, prefs = QUIET) => notesFor(s, who, prefs, MON, '14:00', new Set(sent), now);

  it("un petit mot : la personne à qui il est destiné est prévenue une fois, tant qu'elle ne l'a pas lu", () => {
    let s = addNote(seedState(MON), 'p2', 'p1', 'Pense au pain\n  en rentrant !', NOW - 60_000);
    const id = s.notes[0].id;
    expect(at(s, 'p1')).toEqual([{ tag: 'mot:' + id, title: 'Jennifer vous a laissé un mot', body: 'Pense au pain en rentrant !' }]);
    // Pas pour celle qui l'a écrit, pas deux fois, pas si on a coupé ce type de notification
    expect(at(s, 'p2')).toEqual([]);
    expect(at(s, 'p1', ['mot:' + id])).toEqual([]);
    expect(at(s, 'p1', [], NOW, { ...QUIET, notes: false })).toEqual([]);
    // Lu dans l'app avant le passage du serveur : plus rien à annoncer
    expect(at(markRead(s, id, 'p1'), 'p1')).toEqual([]);
    // Resté sans annonce pendant une panne : encore annoncé quelques heures après, plus le lendemain
    expect(at(s, 'p1', [], NOW + 6 * 3_600_000).length).toBe(1);
    expect(at(s, 'p1', [], NOW + 13 * 3_600_000)).toEqual([]);
    // Un mot pour tout le monde prévient tous les autres ; un long mot est coupé proprement
    s = addNote(s, 'p1', null, 'mot '.repeat(80), NOW);
    const [long] = at(s, 'p2');
    expect(long.title).toBe('Hugo vous a laissé un mot');
    expect(long.body.length).toBeLessThanOrEqual(160);
    expect(long.body.endsWith('…')).toBe(true);
  });

  it("l'horloge en avance de l'appareil de l'autre n'empêche pas l'annonce", () => {
    const s = addNote(seedState(MON), 'p2', 'p1', 'Coucou', NOW + 5 * 60_000);
    expect(at(s, 'p1').length).toBe(1);
  });

  it('une tâche proposée prévient celui à qui on la propose, la réponse prévient celui qui a proposé', () => {
    const base = seedState(MON);
    const task = dayPlan(base, MON).rows.find((r) => r.assigned === 'p1')!.task;
    let s = proposeSwap(base, task.id, MON, 'p1', 'p2', NOW);
    const id = s.swaps[0].id;
    expect(at(s, 'p2')).toEqual([{ tag: 'echange:' + id, title: 'Hugo vous propose une tâche', body: `« ${task.name} », aujourd'hui. À accepter ou refuser dans l'app.` }]);
    expect(at(s, 'p1')).toEqual([]);
    expect(at(s, 'p2', [], NOW, { ...QUIET, swaps: false })).toEqual([]);
    s = answerSwap(s, id, true, NOW + 120_000);
    expect(at(s, 'p2', ['echange:' + id], NOW + 130_000)).toEqual([]);
    expect(at(s, 'p1', [], NOW + 130_000)).toEqual([{ tag: 'reponse:' + id, title: `Jennifer prend « ${task.name} »`, body: "C'est noté pour aujourd'hui." }]);
    const no = answerSwap(proposeSwap(base, task.id, MON, 'p1', 'p2', NOW), s.swaps[0].id, false, NOW);
    expect(at({ ...no, swaps: no.swaps.map((x) => ({ ...x, status: 'declined' as const })) }, 'p1')[0].title).toBe(`Jennifer ne prend pas « ${task.name} »`);
    // Une proposition pour un jour passé ne s'annonce plus
    expect(notesFor(s, 'p1', QUIET, '2026-12-08', '09:00', new Set(), NOW + 130_000)).toEqual([]);
  });

  it("une tâche récupérée passe chez celui qui la prend, et prévient celui qui l'avait, sans rien lui demander", () => {
    const base = seedState(MON);
    const task = dayPlan(base, MON).rows.find((r) => r.assigned === 'p2')!.task;
    const s = takeTask(base, task.id, MON, 'p2', 'p1', NOW);
    expect(s.swaps).toHaveLength(1);
    expect(s.swaps[0]).toMatchObject({ from: 'p2', to: 'p1', status: 'accepted' });
    expect(dayPlan(s, MON).rows.find((r) => r.task.id === task.id)!.assigned).toBe('p1');
    expect(at(s, 'p2')).toEqual([{ tag: 'reponse:' + s.swaps[0].id, title: `Hugo prend « ${task.name} »`, body: "C'est noté pour aujourd'hui." }]);
    expect(at(s, 'p1')).toEqual([]);
    // Récupérer sa propre tâche ne fait rien ; la rendre (annuler) la remet à l'autre
    expect(takeTask(base, task.id, MON, 'p1', 'p1', NOW)).toBe(base);
    expect(dayPlan(cancelSwap(s, s.swaps[0].id), MON).rows.find((r) => r.task.id === task.id)!.assigned).toBe('p2');
  });

  it('les mercis du moment sont annoncés ensemble, et jamais deux fois', () => {
    let s = seedState(MON);
    // Hugo fait deux tâches du jour (peu importe à qui elles revenaient), Jennifer le remercie pour les deux
    for (const r of dayPlan(s, MON).rows.slice(0, 2)) s = checkTask(s, r.task.id, ['p1'], MON, NOW - 3_600_000);
    const [a, b] = s.log.filter((e) => e.by.includes('p1') && e.date === MON);
    s = toggleThanks(s, a.id, 'p2', NOW - 120_000);
    s = toggleThanks(s, b.id, 'p2', NOW - 60_000);
    const [n] = at(s, 'p1');
    expect(n).toEqual({ tag: 'merci:' + b.id, title: 'Jennifer vous dit merci', body: `Pour « ${b.name} » et « ${a.name} ».`, covers: ['merci:' + a.id] });
    // Le serveur retient les deux : au passage suivant, rien ; un nouveau merci n'annonce que lui
    expect(at(s, 'p1', ['merci:' + b.id, 'merci:' + a.id])).toEqual([]);
    expect(at(s, 'p2')).toEqual([]);
    expect(at(s, 'p1', [], NOW, { ...QUIET, thanks: false })).toEqual([]);
    // Un merci repris n'est plus annoncé, un vieux merci non plus
    expect(at(toggleThanks(toggleThanks(s, a.id, 'p2', NOW), b.id, 'p2', NOW), 'p1')).toEqual([]);
    expect(at(s, 'p1', [], NOW + 45 * 60_000)).toEqual([]);
  });

  it('seul ce qui vient d’arriver entre nous garde son identifiant d’un jour à l’autre', () => {
    expect(['mot:a', 'echange:b', 'reponse:c', 'merci:d'].every(isEventTag)).toBe(true);
    expect(['matin', 'soir', 'heure:t1', 'suite:t:15:30', 'sante:x:j0', 'revenus', 'essai'].some(isEventTag)).toBe(false);
    // Tout ce que eventNotes produit est reconnu comme tel
    const s = addNote(seedState(MON), 'p2', 'p1', 'Coucou', NOW);
    expect(eventNotes(s, 'p1', DEFAULT_PREFS, MON, NOW, new Set()).every((n) => isEventTag(n.tag))).toBe(true);
  });

  it("l'app demande une annonce immédiate pour un mot ou une proposition, pas pour le reste", () => {
    const base = seedState(MON);
    const task = dayPlan(base, MON).rows[0].task;
    const noted = addNote(base, 'p1', 'p2', 'Coucou', NOW);
    expect(worthAnnouncing(base, noted)).toBe(true);
    expect(worthAnnouncing(noted, markRead(noted, noted.notes[0].id, 'p2'))).toBe(false);
    const proposed = proposeSwap(base, task.id, MON, 'p1', 'p2', NOW);
    expect(worthAnnouncing(base, proposed)).toBe(true);
    expect(worthAnnouncing(proposed, answerSwap(proposed, proposed.swaps[0].id, true, NOW))).toBe(true);
    const checked = checkTask(base, task.id, ['p1'], MON, NOW);
    expect(worthAnnouncing(base, checked)).toBe(false);
    expect(worthAnnouncing(checked, toggleThanks(checked, checked.log[checked.log.length - 1].id, 'p2', NOW))).toBe(false);
    expect(worthAnnouncing(base, setPushDevice(base, 'p1', 'tel', true))).toBe(false);
  });
});

describe('réglages des notifications', () => {
  it('un appareil réglé avec une ancienne version garde ses choix ; ce qui est nouveau est allumé', () => {
    expect(fullPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(fullPrefs({ morningAt: '07:45' }).morningAt).toBe('07:45');
    // Les soins des animaux suivaient le résumé du matin : qui l'avait coupé ne les reçoit pas d'un coup
    const old = fullPrefs({ morning: false, morningAt: '08:30', fixed: true, evening: false, eveningAt: '20:30' });
    expect([old.care, old.income, old.notes, old.swaps, old.thanks]).toEqual([false, true, true, true, true]);
    expect(fullPrefs({ morning: false, care: true }).care).toBe(true);
    expect(fullPrefs('nimporte' as never)).toEqual(DEFAULT_PREFS);
  });

  it('les soins des animaux et le rappel des revenus se coupent chacun de leur côté', async () => {
    const { saveHealth } = await import('../engine/health');
    const { setRule } = await import('../engine/share');
    let s = seedState(MON);
    s = { ...s, health: [], animals: [{ id: 'm', name: 'Mimi', species: 'chat', fur: 'roux' }] };
    s = saveHealth(s, { animal: 'm', kind: 'vaccin', date: '2025-12-07', name: 'Rage', next: MON }, null, 1);
    s = setRule(s, { mode: 'revenus', reminder: { every: 1, kind: 'date', day: 7, nth: 1, weekday: 0, start: '2026-12' } });
    const tags = (prefs: Partial<typeof DEFAULT_PREFS>) => notesFor(s, 'p1', { ...DEFAULT_PREFS, morning: false, fixed: false, ...prefs }, MON, '08:35', new Set(), 0).map((n) => n.tag.split(':')[0]).sort();
    expect(tags({})).toEqual(['revenus', 'sante']);
    expect(tags({ care: false })).toEqual(['revenus']);
    expect(tags({ income: false })).toEqual(['sante']);
    expect(tags({ care: false, income: false })).toEqual([]);
  });

  it("le foyer sait sur quels appareils chacun a activé les notifications", () => {
    let s = setPushDevice(seedState(MON), 'p1', 'tel-hugo', true);
    expect(s.people.find((p) => p.id === 'p1')!.pushDevices).toEqual(['tel-hugo']);
    expect(setPushDevice(s, 'p1', 'tel-hugo', true)).toBe(s);
    s = setPushDevice(s, 'p1', 'tablette', true);
    s = setPushDevice(s, 'p1', 'tel-hugo', false);
    expect(s.people.find((p) => p.id === 'p1')!.pushDevices).toEqual(['tablette']);
    expect(s.people.find((p) => p.id === 'p2')!.pushDevices).toBeUndefined();
    expect(setPushDevice(s, 'inconnu', 'x', true)).toBe(s);
  });

  it('un appareil de plusieurs foyers : le nom du foyer devant le titre, des étiquettes séparées, et le foyer à ouvrir', () => {
    const n = { tag: 'matin', title: 'Vos tâches du jour', body: 'Vaisselle, linge' };
    const id = '0f1e2d3c-1111-2222-3333-444455556666';
    expect(pushPayload(n, { id, name: 'Chez papa', shared: false })).toEqual({ title: 'Vos tâches du jour', body: 'Vaisselle, linge', tag: 'matin', foyer: id });
    expect(pushPayload(n, { id, name: 'Chez papa', shared: true })).toEqual({ title: 'Chez papa : Vos tâches du jour', body: 'Vaisselle, linge', tag: '0f1e2d3c:matin', foyer: id });
  });
});

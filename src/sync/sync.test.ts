import { describe, expect, it } from 'vitest';
import type { AppState } from '../engine/types';
import { addNote, addShopItems, addWish } from '../engine/together';
import { addTyped } from '../engine/catalog';
import { ensureTags, saveExpense } from '../engine/finance';
import { addAbsence, addAnimal, addOneOffDone, addRoom, answerSwap, checkTask, deleteTask, proposeSwap, seedState, setPerson, toggleThanks, updateTask } from '../engine/actions';
import type { Row, SyncMeta } from './core';
import { toEntities } from './entities';
import { type RemoteRow, SyncSession, type Transport } from './session';

const DAY = '2026-12-10';
let clock = 1000;
const tick = () => ++clock;

/** Faux serveur : mêmes règles que la table Supabase (la modification la plus récente l'emporte). */
class FakeServer {
  rows = new Map<string, RemoteRow>();
  private seq = 0;
  private listeners = new Set<(row: RemoteRow) => void>();

  transport(link: { online: boolean }): Transport {
    return {
      pull: async (cursor) => {
        if (!link.online) throw new Error('hors ligne');
        return [...this.rows.values()].filter((r) => cursor === null || r.serverAt >= cursor).map((r) => ({ ...r }));
      },
      push: async (rows: Row[]) => {
        if (!link.online) throw new Error('hors ligne');
        for (const r of rows) {
          const old = this.rows.get(r.key);
          if (old && r.updatedAt < old.updatedAt) continue;
          const row: RemoteRow = { ...r, serverAt: new Date(1_800_000_000_000 + ++this.seq * 10_000).toISOString() };
          this.rows.set(r.key, row);
          for (const l of [...this.listeners]) l({ ...row });
        }
      },
      subscribe: (onRow) => {
        const l = (row: RemoteRow) => {
          if (link.online) onRow(row);
        };
        this.listeners.add(l);
        return () => this.listeners.delete(l);
      },
    };
  }
}

function device(server: FakeServer, initial: AppState, uid = 'compte') {
  let state = initial;
  let meta: SyncMeta | null = null;
  const link = { online: true };
  const deps = {
    getState: () => state,
    setState: (s: AppState) => { state = s; },
    loadMeta: () => meta,
    saveMeta: (m: SyncMeta) => { meta = m; },
    now: tick,
    onChange: () => {},
  };
  let session = new SyncSession(deps, server.transport(link), uid);
  return {
    link,
    get state() { return state; },
    get session() { return session; },
    edit(fn: (s: AppState) => AppState) {
      const prev = state;
      state = fn(state);
      session.localChange(prev, state);
    },
    /** Simule la fermeture puis la réouverture de l'app. */
    restart() {
      session.stop();
      session = new SyncSession(deps, server.transport(link), uid);
      return session.start();
    },
  };
}

const snapshot = (s: AppState) => JSON.stringify([...toEntities(s)].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const firstTask = (s: AppState) => s.tasks.find((t) => t.id === 't-vaisselle')!;

async function pair() {
  const server = new FakeServer();
  const a = device(server, seedState(DAY));
  a.edit((s) => checkTask(s, 't-vaisselle', ['p1'], DAY, tick()));
  await a.session.start();
  const b = device(server, seedState(DAY));
  await b.session.start();
  return { server, a, b };
}

describe('synchronisation', () => {
  it('le premier appareil envoie ses données, le second les récupère', async () => {
    const { server, a, b } = await pair();
    expect(server.rows.size).toBeGreaterThan(20);
    expect(a.session.pending).toBe(0);
    expect(b.state.log).toHaveLength(1);
    expect(snapshot(b.state)).toBe(snapshot(a.state));
  });

  it('une coche arrive en direct sur l\'autre appareil', async () => {
    const { a, b } = await pair();
    b.edit((s) => checkTask(s, 't-litiere', ['p2'], DAY, tick()));
    await b.session.syncNow();
    expect(a.state.log.map((e) => e.taskId).sort()).toEqual(['t-litiere', 't-vaisselle']);
    expect(snapshot(a.state)).toBe(snapshot(b.state));
  });

  it('des modifications hors ligne des deux côtés finissent par se rejoindre', async () => {
    const { a, b } = await pair();
    a.link.online = false;
    b.link.online = false;
    a.edit((s) => addOneOffDone(s, { name: 'Grosse cuisine', minutes: 45, hardness: 3, roomId: null }, ['p1'], DAY, tick()));
    a.edit((s) => addRoom(s, 'Balcon'));
    b.edit((s) => setPerson(s, 'p2', { fur: 'bleu' }));
    b.edit((s) => checkTask(s, 't-litiere', ['p2'], DAY, tick()));
    b.edit((s) => addAnimal(s, { name: 'Mimi', species: 'chat' }, tick(), 'mimi'));
    b.edit((s) => addNote(addWish(addShopItems(s, 'lait, pain', 'p2', tick()), 'Expo', 'p2', tick()), 'p2', 'p1', 'Coucou', tick()));
    b.edit((s) => saveExpense(ensureTags(addTyped(s, 'bananes', 'p2', tick())), { kind: 'depense', name: 'Resto', date: DAY, amount: 3000, currency: 'EUR', rate: 1, paidBy: 'p2', tag: 'tag-resto', split: { mode: 'egal', people: ['p1', 'p2'] } }, 'p2', tick()));
    await a.session.syncNow();
    expect(a.session.phase).toBe('error');
    expect(a.session.pending).toBeGreaterThan(0);
    a.link.online = true;
    b.link.online = true;
    await a.session.syncNow();
    await b.session.syncNow();
    await a.session.syncNow();
    expect(a.session.pending).toBe(0);
    expect(snapshot(a.state)).toBe(snapshot(b.state));
    expect(a.state.rooms.some((r) => r.name === 'Balcon')).toBe(true);
    expect(a.state.people[1].fur).toBe('bleu');
    expect(a.state.log).toHaveLength(3);
    expect(a.state.animals.map((x) => x.name)).toEqual(['Mimi']);
    expect(a.state.shop.map((x) => x.name)).toEqual(['Lait', 'Pain', 'Bananes']);
    expect(a.state.wishes.map((x) => x.text)).toEqual(['Expo']);
    expect(a.state.notes.map((x) => x.text)).toEqual(['Coucou']);
    expect(a.state.shop.map((x) => x.name)).toContain('Bananes');
    expect(a.state.catItems.length).toBeGreaterThan(100);
    expect(a.state.expenses.map((x) => x.name)).toEqual(['Resto']);
    expect(a.state.tags.length).toBe(13);
    expect(a.state.tasks.find((t) => t.id === 't-litiere')?.animals).toEqual(['mimi']);
  });

  it('même tâche modifiée des deux côtés : la plus récente l\'emporte partout', async () => {
    const { a, b } = await pair();
    a.link.online = false;
    b.link.online = false;
    const edit = (minutes: number) => (s: AppState) => {
      const t = firstTask(s);
      return updateTask(s, t.id, { ...t, minutes, never: null }, tick());
    };
    a.edit(edit(20));
    b.edit(edit(40)); // modification la plus récente
    a.link.online = true;
    b.link.online = true;
    await b.session.syncNow();
    await a.session.syncNow();
    await b.session.syncNow();
    expect(firstTask(a.state).minutes).toBe(40);
    expect(firstTask(b.state).minutes).toBe(40);
  });

  it('une suppression se propage', async () => {
    const { a, b } = await pair();
    a.edit((s) => deleteTask(s, 't-draps'));
    await a.session.syncNow();
    expect(b.state.tasks.some((t) => t.id === 't-draps')).toBe(false);
    await b.restart();
    expect(b.state.tasks.some((t) => t.id === 't-draps')).toBe(false);
  });

  it('même tâche cochée sur les deux appareils hors ligne : une seule coche est gardée', async () => {
    const { a, b } = await pair();
    a.link.online = false;
    b.link.online = false;
    a.edit((s) => checkTask(s, 't-litiere', ['p1'], DAY, tick()));
    b.edit((s) => checkTask(s, 't-litiere', ['p2'], DAY, tick()));
    a.link.online = true;
    b.link.online = true;
    await a.session.syncNow();
    await b.session.syncNow();
    await a.session.syncNow();
    await b.session.syncNow();
    const checks = (s: AppState) => s.log.filter((e) => e.taskId === 't-litiere');
    expect(checks(a.state)).toHaveLength(1);
    expect(checks(b.state)).toHaveLength(1);
    expect(checks(a.state)[0].by).toEqual(['p1']); // la première des deux
    expect(snapshot(a.state)).toBe(snapshot(b.state));
  });

  it('les modifications en attente survivent à la fermeture de l\'app', async () => {
    const { a, b } = await pair();
    a.link.online = false;
    a.edit((s) => checkTask(s, 't-litiere', ['p1'], DAY, tick()));
    a.link.online = true;
    await a.restart();
    expect(a.session.pending).toBe(0);
    expect(b.state.log).toHaveLength(2);
  });

  it('absences, échanges, merci et photo passent d\'un appareil à l\'autre', async () => {
    const { a, b } = await pair();
    a.edit((s) => addAbsence(s, 'p1', DAY, DAY));
    a.edit((s) => proposeSwap(s, 't-litiere', DAY, 'p1', 'p2', tick()));
    a.edit((s) => setPerson(s, 'p1', { photo: 'data:image/jpeg;base64,AAAA', sound: 'grelot' }));
    await a.session.syncNow();
    expect(b.state.absences).toHaveLength(1);
    expect(b.state.swaps[0].status).toBe('pending');
    expect(b.state.people[0].photo).toBe('data:image/jpeg;base64,AAAA');
    b.edit((s) => answerSwap(s, s.swaps[0].id, true, tick()));
    b.edit((s) => toggleThanks(s, s.log[0].id, 'p2', tick()));
    await b.session.syncNow();
    expect(a.state.swaps[0].status).toBe('accepted');
    expect(a.state.log[0].thankedAt).toBeTruthy();
    expect(snapshot(a.state)).toBe(snapshot(b.state));
  });

  it('appareil déjà utilisé et compte déjà rempli : on demande lequel garder', async () => {
    const { server, a } = await pair();
    const c = device(server, seedState(DAY));
    c.edit((s) => checkTask(s, 't-poubelle', ['p2'], DAY, tick()));
    await c.session.start();
    expect(c.session.phase).toBe('choose');
    await c.session.choose('local');
    expect(c.session.phase).toBe('ok');
    expect(a.state.log.map((e) => e.taskId)).toEqual(['t-poubelle']);
    expect(snapshot(a.state)).toBe(snapshot(c.state));
  });

  it('garder les données du compte remplace celles de l\'appareil', async () => {
    const { server, a } = await pair();
    const c = device(server, seedState(DAY));
    c.edit((s) => checkTask(s, 't-poubelle', ['p2'], DAY, tick()));
    await c.session.start();
    await c.session.choose('remote');
    expect(snapshot(c.state)).toBe(snapshot(a.state));
  });
});

describe('chronos synchronisés', () => {
  it('reprend l\'ancien chrono unique et garde plusieurs chronos', async () => {
    const { toEntities, fromEntities } = await import('./entities');
    const { seedState, startChrono, startOneOffChrono } = await import('../engine/actions');
    let s = seedState('2026-12-13');
    s = startOneOffChrono(startChrono(s, s.tasks[0].id, 1000, 'a'), { name: 'Cave', roomId: null, hardness: 3 }, 2000, 'b');
    const m = toEntities(s);
    expect([...m.keys()].filter((k) => k.startsWith('chrono'))).toEqual(['chrono:a', 'chrono:b']);
    const back = fromEntities(m, s);
    expect(back.chronos.map((c) => c.id)).toEqual(['a', 'b']);
    const legacy = new Map(m);
    legacy.delete('chrono:a'); legacy.delete('chrono:b');
    legacy.set('chrono', { taskId: s.tasks[0].id, startedAt: 500 });
    expect(fromEntities(legacy, s).chronos).toEqual([{ id: 'ancien', taskId: s.tasks[0].id, startedAt: 500 }]);
  });
});

import type { DayOwners, Absence, Animal, HealthEntry, Income, TaxYear, RecurringExpense, CatItem, Photo, CatSection, Expense, FinanceSettings, Tag, Note, ShopItem, ShopPrefs, Wish, AppState, Caps, Chrono, Home, LogEntry, Person, Room, Rules, Swap, Task } from '../engine/types';

/**
 * Pour la synchronisation, l'état de l'app est découpé en petites entités indépendantes
 * (une tâche, une pièce, une ligne d'historique...), chacune identifiée par une clé.
 * Deux appareils qui modifient des entités différentes ne se marchent jamais dessus.
 */
export type EntityMap = Map<string, unknown>;

interface Meta {
  createdOn: string;
  roomOrder: string[];
  personOrder?: string[];
}

export function toEntities(s: AppState): EntityMap {
  const m: EntityMap = new Map();
  const meta: Meta = { createdOn: s.createdOn, roomOrder: s.rooms.map((r) => r.id), personOrder: s.people.map((p) => p.id) };
  m.set('meta', meta);
  m.set('home', s.home);
  for (const p of s.people) m.set('person:' + p.id, p);
  for (const r of s.rooms) m.set('room:' + r.id, r);
  for (const t of s.tasks) m.set('task:' + t.id, t);
  for (const e of s.log) m.set('log:' + e.id, e);
  m.set('caps', s.caps);
  for (const k in s.weekCaps) m.set('week:' + k, s.weekCaps[k]);
  for (const c of s.chronos ?? []) m.set('chrono:' + c.id, c);
  for (const a of s.absences ?? []) m.set('absence:' + a.id, a);
  for (const w of s.swaps ?? []) m.set('swap:' + w.id, w);
  for (const o of s.owners ?? []) m.set('owners:' + o.date, o);
  m.set('groups', s.groups ?? []);
  m.set('rules', s.rules ?? { maxPerDay: null });
  for (const a of s.animals ?? []) m.set('animal:' + a.id, a);
  for (const x of s.shop ?? []) m.set('shop:' + x.id, x);
  for (const x of s.catSections ?? []) m.set('catsec:' + x.id, x);
  for (const x of s.catItems ?? []) m.set('catitem:' + x.id, x);
  m.set('shopprefs', s.shopPrefs ?? { favCount: 10 });
  for (const x of s.expenses ?? []) m.set('expense:' + x.id, x);
  for (const x of s.tags ?? []) m.set('tag:' + x.id, x);
  m.set('finance', s.finance ?? { currency: 'EUR' });
  for (const x of s.wishes ?? []) m.set('wish:' + x.id, x);
  for (const x of s.notes ?? []) m.set('note:' + x.id, x);
  for (const x of s.health ?? []) m.set('health:' + x.id, x);
  for (const x of s.incomes ?? []) m.set('income:' + x.id, x);
  for (const x of s.taxes ?? []) m.set('tax:' + x.id, x);
  for (const x of s.recurring ?? []) m.set('recur:' + x.id, x);
  for (const x of s.photos ?? []) m.set('photo:' + x.id, x);
  return m;
}

/** Reconstruit l'état à partir des entités. `base` fournit ce qui manquerait (prénoms, capacités). */
export function fromEntities(m: EntityMap, base: AppState): AppState {
  const meta = (m.get('meta') as Meta | undefined) ?? { createdOn: base.createdOn, roomOrder: [] };
  const rooms: Room[] = [];
  const people: Person[] = [];
  const tasks: Task[] = [];
  const log: LogEntry[] = [];
  const weekCaps: Record<string, Caps> = {};
  const absences: Absence[] = [];
  const swaps: Swap[] = [];
  const owners: DayOwners[] = [];
  const animals: Animal[] = [];
  const shop: ShopItem[] = [];
  const catSections: CatSection[] = [];
  const catItems: CatItem[] = [];
  const expenses: Expense[] = [];
  const tags: Tag[] = [];
  const wishes: Wish[] = [];
  const notes: Note[] = [];
  const health: HealthEntry[] = [];
  const incomes: Income[] = [];
  const taxes: TaxYear[] = [];
  const recurring: RecurringExpense[] = [];
  const photos: Photo[] = [];
  for (const [key, data] of m) {
    if (key.startsWith('absence:')) absences.push(data as Absence);
    else if (key.startsWith('swap:')) swaps.push(data as Swap);
    else if (key.startsWith('owners:')) owners.push(data as DayOwners);
    else if (key.startsWith('animal:')) animals.push(data as Animal);
    else if (key.startsWith('shop:')) shop.push(data as ShopItem);
    else if (key.startsWith('catsec:')) catSections.push(data as CatSection);
    else if (key.startsWith('catitem:')) catItems.push(data as CatItem);
    else if (key.startsWith('expense:')) expenses.push(data as Expense);
    else if (key.startsWith('tag:')) tags.push(data as Tag);
    else if (key.startsWith('wish:')) wishes.push(data as Wish);
    else if (key.startsWith('note:')) notes.push(data as Note);
    else if (key.startsWith('health:')) health.push(data as HealthEntry);
    else if (key.startsWith('income:')) incomes.push(data as Income);
    else if (key.startsWith('tax:')) taxes.push(data as TaxYear);
    else if (key.startsWith('recur:')) recurring.push(data as RecurringExpense);
    else if (key.startsWith('photo:')) photos.push(data as Photo);
    else if (key.startsWith('person:')) people.push(data as Person);
    else if (key.startsWith('room:')) rooms.push(data as Room);
    else if (key.startsWith('task:')) tasks.push(data as Task);
    else if (key.startsWith('log:')) log.push(data as LogEntry);
    else if (key.startsWith('week:')) weekCaps[key.slice(5)] = data as Caps;
  }
  const order = new Map(meta.roomOrder.map((id, i) => [id, i]));
  rooms.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999) || a.name.localeCompare(b.name));
  tasks.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1));
  log.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  const porder = new Map((meta.personOrder ?? []).map((id, i) => [id, i]));
  people.sort((a, b) => (porder.get(a.id) ?? 999) - (porder.get(b.id) ?? 999) || (a.id < b.id ? -1 : 1));
  return {
    version: 1,
    createdOn: meta.createdOn,
    home: (m.get('home') as Home | undefined) ?? base.home,
    people: people.length ? people : base.people,
    rooms,
    tasks,
    log,
    caps: (m.get('caps') as Caps | undefined) ?? base.caps,
    weekCaps,
    chronos: chronosOf(m),
    absences: absences.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.id < b.id ? -1 : 1)),
    swaps: swaps.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
    owners: owners.sort((a, b) => (a.date < b.date ? -1 : 1)),
    groups: (m.get('groups') as string[] | undefined) ?? base.groups ?? [],
    rules: (m.get('rules') as Rules | undefined) ?? base.rules ?? { maxPerDay: null },
    animals: animals.sort((a, b) => a.name.localeCompare(b.name) || (a.id < b.id ? -1 : 1)),
    shop: shop.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
    catSections: catSections.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name)),
    catItems: catItems.sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    shopPrefs: (m.get('shopprefs') as ShopPrefs | undefined) ?? base.shopPrefs ?? { favCount: 10 },
    expenses: expenses.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at)),
    tags: tags.sort((a, b) => a.name.localeCompare(b.name, 'fr')),
    finance: (m.get('finance') as FinanceSettings | undefined) ?? base.finance ?? { currency: 'EUR' },
    wishes: wishes.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
    notes: notes.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
    incomes: incomes.sort((a, b) => (a.month < b.month ? -1 : a.month > b.month ? 1 : 0)),
    taxes,
    recurring: recurring.sort((a, b) => a.at - b.at),
    photos: photos.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1)),
    health: health.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at)),
  };
}

/** Clés dont le contenu diffère entre deux états (créées, modifiées ou supprimées). */
export function changedKeys(prev: EntityMap, next: EntityMap): string[] {
  const out: string[] = [];
  for (const [key, data] of next) {
    const before = prev.get(key);
    if (before === data) continue;
    if (before === undefined || JSON.stringify(before) !== JSON.stringify(data)) out.push(key);
  }
  for (const key of prev.keys()) if (!next.has(key)) out.push(key);
  return out;
}

/** Les chronos en cours ; l'ancien chrono unique (clé « chrono ») est repris. */
function chronosOf(m: Map<string, unknown>): Chrono[] {
  const out: Chrono[] = [];
  for (const [k, v] of m) if (k.startsWith('chrono:')) out.push(v as Chrono);
  const old = m.get('chrono') as Omit<Chrono, 'id'> | undefined;
  if (old && !out.some((c) => c.startedAt === old.startedAt)) out.push({ id: 'ancien', ...old });
  return out.sort((a, b) => a.startedAt - b.startedAt);
}

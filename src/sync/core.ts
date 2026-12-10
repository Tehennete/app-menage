import { type EntityMap, changedKeys } from './entities';

/**
 * Cœur de la synchronisation, sans réseau : il décide quoi envoyer et comment
 * intégrer ce qui arrive. Règle de base : pour une même entité, la modification
 * la plus récente l'emporte.
 */

/** Une entité telle qu'elle circule entre l'appareil et le serveur. */
export interface Row {
  key: string;
  /** Contenu de l'entité, ou null si elle a été supprimée. */
  data: unknown | null;
  /** Date de la modification, en millisecondes, donnée par l'appareil qui l'a faite. */
  updatedAt: number;
  deleted: boolean;
}

export interface SyncMeta {
  /** Compte auquel cet appareil est rattaché. */
  uid: string | null;
  /** Modifications locales pas encore envoyées : clé → date de la modification. */
  dirty: Record<string, number>;
  /** Dernière version connue de chaque entité : clé → date de modification. */
  known: Record<string, number>;
  /** Repère de lecture côté serveur : on ne redemande que ce qui est plus récent. */
  cursor: string | null;
}

export const emptyMeta = (uid: string | null = null): SyncMeta => ({ uid, dirty: {}, known: {}, cursor: null });

/** Note les entités modifiées sur l'appareil entre deux états. */
export function markChanges(meta: SyncMeta, prev: EntityMap, next: EntityMap, now: number): SyncMeta {
  const keys = changedKeys(prev, next);
  if (keys.length === 0) return meta;
  const dirty = { ...meta.dirty };
  for (const key of keys) dirty[key] = Math.max(now, (meta.known[key] ?? 0) + 1);
  return { ...meta, dirty };
}

/** Ce qu'il reste à envoyer au serveur. */
export function pendingRows(meta: SyncMeta, entities: EntityMap): Row[] {
  return Object.keys(meta.dirty).map((key) => {
    const has = entities.has(key);
    return { key, data: has ? entities.get(key) : null, updatedAt: meta.dirty[key], deleted: !has };
  });
}

/** Après un envoi réussi : ces versions sont maintenant connues du serveur. */
export function ackPushed(meta: SyncMeta, rows: Row[]): SyncMeta {
  const dirty = { ...meta.dirty };
  const known = { ...meta.known };
  for (const r of rows) {
    known[r.key] = Math.max(known[r.key] ?? 0, r.updatedAt);
    if (dirty[r.key] === r.updatedAt) delete dirty[r.key]; // sinon, modifiée de nouveau entre-temps
  }
  return { ...meta, dirty, known };
}

/** Intègre des entités venues du serveur. Une modification locale plus récente est conservée. */
export function applyRemote(entities: EntityMap, meta: SyncMeta, rows: Row[]): { entities: EntityMap; meta: SyncMeta; changed: boolean } {
  let out = entities;
  let changed = false;
  const dirty = { ...meta.dirty };
  const known = { ...meta.known };
  for (const r of rows) {
    const local = dirty[r.key];
    if (local !== undefined && local > r.updatedAt) continue; // la version locale est plus récente
    if ((known[r.key] ?? -1) >= r.updatedAt && local === undefined) continue; // déjà intégrée
    if (!changed) {
      out = new Map(entities);
      changed = true;
    }
    if (r.deleted) out.delete(r.key);
    else out.set(r.key, r.data);
    known[r.key] = r.updatedAt;
    delete dirty[r.key];
  }
  return { entities: out, meta: { ...meta, dirty, known }, changed };
}

/** Premier rattachement, le compte est vide : tout ce que contient l'appareil part vers le serveur. */
export function adoptLocal(uid: string, entities: EntityMap, remote: Row[], now: number): SyncMeta {
  const meta = emptyMeta(uid);
  for (const key of entities.keys()) meta.dirty[key] = now;
  // Ce qui n'existe que sur le serveur est supprimé au profit de l'appareil
  for (const r of remote) if (!entities.has(r.key) && !r.deleted) meta.dirty[r.key] = Math.max(now, r.updatedAt + 1);
  for (const r of remote) meta.known[r.key] = r.updatedAt;
  return meta;
}

/** Premier rattachement, le compte a déjà des données : elles remplacent celles de l'appareil. */
export function adoptRemote(uid: string, remote: Row[]): { entities: EntityMap; meta: SyncMeta } {
  const meta = emptyMeta(uid);
  const entities: EntityMap = new Map();
  for (const r of remote) {
    meta.known[r.key] = r.updatedAt;
    if (!r.deleted) entities.set(r.key, r.data);
  }
  return { entities, meta };
}

/**
 * Si une même tâche a été cochée sur deux appareils le même jour, on ne garde que
 * la première coche. Renvoie les clés des entrées en double à supprimer.
 */
export function duplicateChecks(entities: EntityMap): string[] {
  const first = new Map<string, { key: string; at: number }>();
  const drop: string[] = [];
  for (const [key, data] of entities) {
    if (!key.startsWith('log:')) continue;
    const e = data as { taskId: string | null; date: string; at: number; oneOff: boolean; coveredBy: string | null };
    if (!e.taskId || e.oneOff || e.coveredBy) continue;
    const slot = e.taskId + '|' + e.date;
    const seen = first.get(slot);
    if (!seen) {
      first.set(slot, { key, at: e.at });
    } else if (e.at < seen.at || (e.at === seen.at && key < seen.key)) {
      drop.push(seen.key);
      first.set(slot, { key, at: e.at });
    } else {
      drop.push(key);
    }
  }
  return drop;
}

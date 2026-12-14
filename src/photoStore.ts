/*
 * Les photos des articles sont rangées à part, dans IndexedDB : la mémoire habituelle du navigateur
 * (localStorage) est limitée à environ 5 Mo par site, IndexedDB accepte des centaines de Mo.
 * Au démarrage, toutes les photos sont lues une fois (quelques millisecondes) ; ensuite le reste de l'app
 * les trouve en mémoire, comme avant. Sans IndexedDB (navigation privée ancienne…), elles restent
 * avec les autres données.
 */
import type { Photo } from './engine/types';

const DB = 'menage-photos';
const STORE = 'photos';

interface Rec extends Photo {
  /** Le foyer (espace de l'appareil) auquel la photo appartient. */
  scope: string;
}

const keyOf = (scope: string, id: string) => scope + '\u0000' + id;

let db: IDBDatabase | null = null;
let onFail: (() => void) | null = null;

/** Si IndexedDB refuse une écriture (plein…), on repasse à l'ancien rangement et on réécrit tout de suite. */
export function onPhotoStoreFail(fn: () => void) {
  onFail = fn;
}
/** Photos connues, par foyer : id → photo. */
const cache = new Map<string, Map<string, Photo>>();

/** Les photos sont-elles rangées dans IndexedDB ? */
export const photoDbReady = (): boolean => !!db;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('bloqué'));
  });
}

/** Lit toutes les photos de l'appareil. À attendre avant de charger les données de l'app. */
export async function preloadPhotos(timeout = 3000): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const base = await Promise.race([open(), new Promise<never>((_, no) => setTimeout(() => no(new Error('trop long')), timeout))]);
    const all = await new Promise<Rec[]>((resolve, reject) => {
      const req = base.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      req.onsuccess = () => resolve(req.result as Rec[]);
      req.onerror = () => reject(req.error);
    });
    for (const r of all) {
      if (!cache.has(r.scope)) cache.set(r.scope, new Map());
      cache.get(r.scope)!.set(r.id, { id: r.id, data: r.data, at: r.at });
    }
    db = base;
  } catch {
    db = null;
  }
}

/** Les photos d'un foyer rangées sur l'appareil. */
export const photosIn = (scope: string): Photo[] => [...(cache.get(scope)?.values() ?? [])].sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));

/**
 * Range les photos d'un foyer : ajoute les nouvelles, enlève celles qui ne servent plus.
 * Faux si IndexedDB n'est pas disponible (les photos restent alors avec les autres données).
 */
export function storePhotos(scope: string, photos: Photo[]): boolean {
  if (!db) return false;
  const known = cache.get(scope) ?? new Map<string, Photo>();
  const next = new Map(photos.map((p) => [p.id, p]));
  const put = photos.filter((p) => known.get(p.id)?.data !== p.data);
  const drop = [...known.keys()].filter((id) => !next.has(id));
  cache.set(scope, next);
  if (!put.length && !drop.length) return true;
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const os = tx.objectStore(STORE);
    for (const p of put) os.put({ scope, id: p.id, data: p.data, at: p.at } satisfies Rec, keyOf(scope, p.id));
    for (const id of drop) os.delete(keyOf(scope, id));
    const fail = () => {
      db = null;
      onFail?.();
    };
    tx.onerror = fail;
    tx.onabort = fail;
  } catch {
    db = null;
    return false;
  }
  return true;
}

/** Copie les photos d'un foyer vers un autre espace (rattachement d'un foyer local à un compte). */
export function copyPhotos(from: string, to: string) {
  storePhotos(to, photosIn(from));
}

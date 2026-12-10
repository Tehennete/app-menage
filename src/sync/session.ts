import type { AppState } from '../engine/types';
import { removeEntry } from '../engine/actions';
import { type Row, type SyncMeta, ackPushed, adoptLocal, adoptRemote, applyRemote, duplicateChecks, emptyMeta, markChanges, pendingRows } from './core';
import { fromEntities, toEntities } from './entities';

/** Une entité reçue du serveur, avec l'instant où il l'a enregistrée. */
export interface RemoteRow extends Row {
  serverAt: string;
}

/** Le canal vers le serveur. Supabase en production, un faux serveur dans les tests. */
export interface Transport {
  /** Tout ce qui a été enregistré depuis `cursor` (tout, si null). */
  pull(cursor: string | null): Promise<RemoteRow[]>;
  push(rows: Row[]): Promise<void>;
  /** Écoute les changements en direct. Renvoie de quoi arrêter l'écoute. */
  subscribe(onRow: (row: RemoteRow) => void): () => void;
}

export interface SessionDeps {
  getState(): AppState;
  /** Remplace l'état de l'app sans que ce soit compté comme une modification locale. */
  setState(next: AppState): void;
  loadMeta(): SyncMeta | null;
  saveMeta(meta: SyncMeta): void;
  now(): number;
  /** Appelé à chaque changement de situation (en attente, synchronisé, erreur...). */
  onChange(): void;
}

export type SessionPhase = 'starting' | 'choose' | 'syncing' | 'ok' | 'error';

const maxServerAt = (rows: RemoteRow[], start: string | null): string | null =>
  rows.reduce<string | null>((max, r) => (max === null || r.serverAt > max ? r.serverAt : max), start);

/** On relit toujours quelques secondes en arrière : une écriture simultanée ne peut pas passer entre les mailles. */
const overlap = (cursor: string | null): string | null => {
  if (!cursor) return null;
  const t = Date.parse(cursor);
  return Number.isNaN(t) ? cursor : new Date(t - 5000).toISOString();
};

/** La synchronisation d'un appareil avec un compte. */
export class SyncSession {
  phase: SessionPhase = 'starting';
  error = '';
  lastSync: number | null = null;
  private meta: SyncMeta;
  private busy = false;
  private again = false;
  private stopListening: (() => void) | null = null;
  private waiting: RemoteRow[] | null = null;

  constructor(private deps: SessionDeps, private transport: Transport, private uid: string) {
    const saved = deps.loadMeta();
    this.meta = saved && saved.uid === uid ? saved : emptyMeta(null);
  }

  get pending(): number {
    return Object.keys(this.meta.dirty).length;
  }

  /** L'appareil est-il déjà rattaché à ce compte ? */
  get linked(): boolean {
    return this.meta.uid === this.uid;
  }

  private set(phase: SessionPhase, error = '') {
    this.phase = phase;
    this.error = error;
    this.deps.onChange();
  }

  private save() {
    this.deps.saveMeta(this.meta);
  }

  /** Démarre la session. Au premier rattachement, décide qui du compte ou de l'appareil fournit les données. */
  async start(): Promise<void> {
    if (this.linked) {
      this.listen();
      await this.syncNow();
      return;
    }
    this.set('syncing');
    let remote: RemoteRow[];
    try {
      remote = await this.transport.pull(null);
    } catch (e) {
      this.set('error', String((e as Error)?.message ?? e));
      return;
    }
    const live = remote.filter((r) => !r.deleted);
    if (live.length === 0) {
      await this.choose('local', remote);
    } else if (this.deps.getState().log.length === 0) {
      await this.choose('remote', remote); // l'appareil n'a encore servi à rien : on prend le compte
    } else {
      this.waiting = remote;
      this.set('choose');
    }
  }

  /** Premier rattachement : garder les données du compte, ou celles de l'appareil. */
  async choose(which: 'remote' | 'local', remote: RemoteRow[] | null = this.waiting): Promise<void> {
    if (!remote) return;
    this.waiting = null;
    if (which === 'remote') {
      const adopted = adoptRemote(this.uid, remote);
      this.meta = adopted.meta;
      this.deps.setState(fromEntities(adopted.entities, this.deps.getState()));
    } else {
      this.meta = adoptLocal(this.uid, toEntities(this.deps.getState()), remote, this.deps.now());
    }
    this.meta.cursor = maxServerAt(remote, null);
    this.save();
    this.listen();
    await this.syncNow();
  }

  private listen() {
    if (this.stopListening) return;
    this.stopListening = this.transport.subscribe((row) => this.receive([row]));
  }

  stop() {
    this.stopListening?.();
    this.stopListening = null;
  }

  /** À appeler après chaque modification faite sur l'appareil. */
  localChange(prev: AppState, next: AppState) {
    if (!this.linked) return;
    const before = this.meta;
    this.meta = markChanges(this.meta, toEntities(prev), toEntities(next), this.deps.now());
    if (this.meta !== before) {
      this.save();
      this.deps.onChange();
    }
  }

  /** Envoie ce qui est en attente, puis récupère ce qui a changé ailleurs. */
  async syncNow(): Promise<void> {
    if (!this.linked) return;
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    this.set('syncing');
    let ok = false;
    try {
      const rows = pendingRows(this.meta, toEntities(this.deps.getState()));
      if (rows.length) {
        await this.transport.push(rows);
        this.meta = ackPushed(this.meta, rows);
        this.save();
      }
      this.receive(await this.transport.pull(overlap(this.meta.cursor)));
      this.lastSync = this.deps.now();
      ok = true;
      this.set('ok');
    } catch (e) {
      this.set('error', String((e as Error)?.message ?? e));
    } finally {
      this.busy = false;
    }
    // Des modifications sont arrivées pendant l'échange : on repart pour un tour
    if (ok && (this.again || this.pending > 0)) {
      this.again = false;
      await this.syncNow();
    }
    this.again = false;
  }

  /** Intègre des entités venues du serveur (lecture ou direct). */
  receive(rows: RemoteRow[]) {
    if (!this.linked || rows.length === 0) return;
    const res = applyRemote(toEntities(this.deps.getState()), this.meta, rows);
    this.meta = { ...res.meta, cursor: maxServerAt(rows, this.meta.cursor) };
    if (res.changed) this.deps.setState(fromEntities(res.entities, this.deps.getState()));
    this.save();
    if (res.changed) this.dropDuplicates();
    this.deps.onChange();
  }

  /** Une tâche cochée sur les deux appareils le même jour : on ne garde que la première coche. */
  private dropDuplicates() {
    const prev = this.deps.getState();
    const dups = duplicateChecks(toEntities(prev));
    if (dups.length === 0) return;
    const next = dups.reduce((s, key) => removeEntry(s, key.slice('log:'.length)), prev);
    this.deps.setState(next);
    this.localChange(prev, next);
  }
}

import { type SupabaseClient, createClient } from '@supabase/supabase-js';
import type { PersonId } from '../engine/types';
import type { Row } from './core';
import type { RemoteRow, Transport } from './session';

/**
 * Connexion à Supabase. L'adresse du projet et sa clé publique ("publishable key")
 * sont lues dans les variables VITE_SUPABASE_URL et VITE_SUPABASE_PUBLISHABLE_KEY
 * (fichier .env). Sans elles, l'app fonctionne normalement, sur un seul appareil.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

/* ---------- Foyer ---------- */

export interface Membership {
  householdId: string;
  /** Qui est le compte connecté dans l'app. */
  person: PersonId;
  inviteCode: string;
  /** Les deux comptes sont-ils dans le foyer ? */
  complete: boolean;
}

/** Foyer du compte connecté, ou null s'il n'en a pas encore. */
export async function fetchMembership(client: SupabaseClient, uid: string): Promise<Membership | null> {
  const mine = await client.from('members').select('household_id,person').eq('user_id', uid).maybeSingle();
  if (mine.error) throw new Error(mine.error.message);
  if (!mine.data) return null;
  const hid = mine.data.household_id as string;
  const [home, all] = await Promise.all([
    client.from('households').select('invite_code').eq('id', hid).single(),
    client.from('members').select('user_id').eq('household_id', hid),
  ]);
  if (home.error) throw new Error(home.error.message);
  if (all.error) throw new Error(all.error.message);
  return { householdId: hid, person: mine.data.person as PersonId, inviteCode: home.data.invite_code as string, complete: (all.data ?? []).length >= 2 };
}

export async function createHousehold(client: SupabaseClient, person: PersonId): Promise<void> {
  const { error } = await client.rpc('create_household', { p_person: person });
  if (error) throw new Error(error.message);
}

export async function joinHousehold(client: SupabaseClient, code: string): Promise<void> {
  const { error } = await client.rpc('join_household', { p_code: code });
  if (error) throw new Error(error.message);
}

/* ---------- Données ---------- */

interface DbRow {
  id: string;
  data: unknown;
  updated_at: number;
  deleted: boolean;
  server_at: string;
}

const fromDb = (r: DbRow): RemoteRow => ({ key: r.id, data: r.data, updatedAt: Number(r.updated_at), deleted: r.deleted, serverAt: r.server_at });

const PAGE = 1000;
const CHUNK = 500;

/** Lecture, écriture et écoute de la table `items` pour un foyer. */
export function supabaseTransport(client: SupabaseClient, householdId: string): Transport {
  return {
    async pull(cursor) {
      const out: RemoteRow[] = [];
      for (let from = 0; ; from += PAGE) {
        let q = client.from('items').select('id,data,updated_at,deleted,server_at').eq('household_id', householdId);
        if (cursor) q = q.gte('server_at', cursor);
        const { data, error } = await q.order('server_at', { ascending: true }).order('id', { ascending: true }).range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        const rows = (data ?? []) as DbRow[];
        out.push(...rows.map(fromDb));
        if (rows.length < PAGE) break;
      }
      return out;
    },

    async push(rows: Row[]) {
      for (let i = 0; i < rows.length; i += CHUNK) {
        const batch = rows.slice(i, i + CHUNK).map((r) => ({ household_id: householdId, id: r.key, data: r.data, updated_at: r.updatedAt, deleted: r.deleted }));
        const { error } = await client.from('items').upsert(batch, { onConflict: 'household_id,id' });
        if (error) throw new Error(error.message);
      }
    },

    subscribe(onRow) {
      const channel = client
        .channel('items-' + householdId)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'items', filter: 'household_id=eq.' + householdId }, (payload) => {
          const row = payload.new as DbRow | undefined;
          if (row && row.id) onRow(fromDb(row));
        })
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

import { type SupabaseClient, createClient } from '@supabase/supabase-js';
import type { HomeKind, PersonId } from '../engine/types';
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

/* ---------- Foyers ---------- */

export interface Membership {
  householdId: string;
  name: string;
  kind: HomeKind;
  /** Qui est le compte connecté dans ce foyer. */
  person: PersonId;
  inviteCode: string;
  /** Personnes du foyer qui ont un compte. */
  claimed: PersonId[];
}

/** Tous les foyers du compte connecté. */
export async function fetchMemberships(client: SupabaseClient, uid: string): Promise<Membership[]> {
  const mine = await client.from('members').select('household_id,person').eq('user_id', uid);
  if (mine.error) throw new Error(mine.error.message);
  const rows = (mine.data ?? []) as { household_id: string; person: string }[];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.household_id);
  const [homes, all] = await Promise.all([
    client.from('households').select('id,name,kind,invite_code').in('id', ids),
    client.from('members').select('household_id,person').in('household_id', ids),
  ]);
  if (homes.error) throw new Error(homes.error.message);
  if (all.error) throw new Error(all.error.message);
  const byId = new Map(((homes.data ?? []) as { id: string; name: string; kind: HomeKind; invite_code: string }[]).map((h) => [h.id, h]));
  const members = (all.data ?? []) as { household_id: string; person: string }[];
  return rows
    .filter((r) => byId.has(r.household_id))
    .map((r) => {
      const h = byId.get(r.household_id)!;
      return {
        householdId: h.id,
        name: h.name,
        kind: h.kind,
        person: r.person,
        inviteCode: h.invite_code,
        claimed: members.filter((m) => m.household_id === h.id).map((m) => m.person),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function createHousehold(client: SupabaseClient, person: PersonId, name: string, kind: HomeKind): Promise<string> {
  const { data, error } = await client.rpc('create_household', { p_person: person, p_name: name, p_kind: kind });
  if (error) throw new Error(error.message);
  return ((data ?? []) as { household_id: string }[])[0].household_id;
}

export interface HouseholdPeek {
  householdId: string;
  name: string;
  kind: HomeKind;
  people: { id: string; name: string; fur: string; taken: boolean }[];
}

/** Aperçu d'un foyer à partir de son code : son nom, et qui y a déjà un compte. */
export async function peekHousehold(client: SupabaseClient, code: string): Promise<HouseholdPeek> {
  const { data, error } = await client.rpc('peek_household', { p_code: code });
  if (error) throw new Error(error.message);
  const row = ((data ?? []) as { household_id: string; name: string; kind: HomeKind; people: HouseholdPeek['people'] }[])[0];
  if (!row) throw new Error('Code inconnu');
  return { householdId: row.household_id, name: row.name, kind: row.kind, people: row.people ?? [] };
}

export async function joinHousehold(client: SupabaseClient, code: string, person: PersonId): Promise<string> {
  const { data, error } = await client.rpc('join_household', { p_code: code, p_person: person });
  if (error) throw new Error(error.message);
  return ((data ?? []) as { household_id: string }[])[0].household_id;
}

export async function leaveHousehold(client: SupabaseClient, householdId: string): Promise<void> {
  const { error } = await client.rpc('leave_household', { p_household: householdId });
  if (error) throw new Error(error.message);
}

export async function renewInviteCode(client: SupabaseClient, householdId: string): Promise<void> {
  const { error } = await client.rpc('renew_invite_code', { p_household: householdId });
  if (error) throw new Error(error.message);
}

export async function renameHousehold(client: SupabaseClient, householdId: string, name: string, kind: HomeKind): Promise<void> {
  const { error } = await client.rpc('rename_household', { p_household: householdId, p_name: name, p_kind: kind });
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

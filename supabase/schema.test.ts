import { describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';

/**
 * Teste le script de la base sur un vrai Postgres (en mémoire), avec ce que Supabase
 * fournit d'office : rôles, schéma auth, publication du direct.
 */

const SUPABASE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant usage on schema public to anon, authenticated;
  create publication supabase_realtime;
`;
const V3 = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const V2 = fs.readFileSync(new URL('./tests/schema-v2.sql', import.meta.url), 'utf8');

const U = (n: number) => `${n}${n}${n}${n}${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}-${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}${n}`;
const [A, B, C, D, E] = [1, 2, 3, 4, 5].map(U);

async function fresh(scripts: string[]) {
  const db = new PGlite();
  await db.exec(SUPABASE);
  await db.exec(`insert into auth.users values ('${A}'), ('${B}'), ('${C}'), ('${D}'), ('${E}')`);
  for (const sql of scripts) await db.exec(sql);
  const as = async (uid: string | null) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`);
  };
  const fails = async (sql: string, params: unknown[] = []) => {
    try {
      await db.query(sql, params);
      return '';
    } catch (e) {
      return (e as Error).message;
    }
  };
  const count = async (sql: string, params: unknown[] = []) => (await db.query<{ n: number }>(`select count(*)::int n from (${sql}) x`, params)).rows[0].n;
  const person = (hid: string, id: string, name: string) =>
    db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, $2, $3, 1)`, [hid, 'person:' + id, JSON.stringify({ id, name, fur: 'roux' })]);
  return { db, as, fails, count, person };
}

describe('base de données', () => {
  it('le script passe sur une base neuve, deux fois de suite', async () => {
    const { db, count } = await fresh([V3, V3]);
    await db.exec('reset role');
    expect(await count(`select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'items'`)).toBe(1);
  }, 60000);

  it('colocation : aperçu, chacun choisit qui il est, foyers séparés', async () => {
    const { db, as, fails, count, person } = await fresh([V3]);

    await as(A);
    const h = (await db.query<{ household_id: string; invite_code: string }>(`select * from public.create_household('p1', 'La coloc', 'coloc')`)).rows[0];
    expect(h.invite_code).toMatch(/^[A-HJKMNP-Z2-9]{8}$/);
    await person(h.household_id, 'p1', 'Alice');
    await person(h.household_id, 'p2', 'Bruno');
    await person(h.household_id, 'p3', 'Chloé');
    expect(await fails(`insert into public.members values ($1, $2, 'p2')`, [h.household_id, B])).not.toBe('');

    // Bruno regarde le foyer avant de le rejoindre
    await as(B);
    expect(await count(`select * from public.items`)).toBe(0);
    expect(await count(`select * from public.members`)).toBe(0);
    const peek = (await db.query<{ name: string; kind: string; people: { id: string; name: string; taken: boolean }[] }>(`select * from public.peek_household($1)`, [h.invite_code.toLowerCase()])).rows[0];
    expect(peek.name).toBe('La coloc');
    expect(peek.kind).toBe('coloc');
    expect(peek.people.map((p) => [p.name, p.taken])).toEqual([['Alice', true], ['Bruno', false], ['Chloé', false]]);
    expect(await fails(`select * from public.peek_household('ZZZZZZZZ')`)).toContain('Code inconnu');
    expect(await fails(`select * from public.join_household($1, 'p1')`, [h.invite_code])).toContain('déjà un compte');
    await db.query(`select * from public.join_household($1, 'p2')`, [h.invite_code]);
    expect(await fails(`select * from public.join_household($1, 'p3')`, [h.invite_code])).toContain('déjà partie');
    expect(await count(`select * from public.items`)).toBe(3);

    // Chloé rejoint, puis une nouvelle personne
    await as(C);
    await db.query(`select * from public.join_household($1, 'p3')`, [h.invite_code]);
    await as(D);
    await db.query(`select * from public.join_household($1, 'pnew')`, [h.invite_code]);
    expect(await count(`select * from public.members`)).toBe(4);

    // Bruno a aussi un autre foyer, que les autres ne voient pas
    await as(B);
    const h2 = (await db.query<{ household_id: string }>(`select * from public.create_household('p1', 'Chez papa', 'famille')`)).rows[0];
    await person(h2.household_id, 'p1', 'Bruno');
    expect(await count(`select * from public.households`)).toBe(2);
    expect(await count(`select * from public.items`)).toBe(4);
    await as(A);
    expect(await count(`select * from public.households`)).toBe(1);
    expect(await count(`select * from public.items where household_id = $1`, [h2.household_id])).toBe(0);
    expect(await fails(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:x', '{}', 1)`, [h2.household_id])).not.toBe('');

    // La plus récente l'emporte
    await db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:a', '{"v":2}', 20) on conflict (household_id, id) do update set data = excluded.data, updated_at = excluded.updated_at`, [h.household_id]);
    await db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:a', '{"v":1}', 10) on conflict (household_id, id) do update set data = excluded.data, updated_at = excluded.updated_at`, [h.household_id]);
    expect((await db.query<{ data: { v: number } }>(`select data from public.items where id = 'task:a'`)).rows[0].data.v).toBe(2);
    expect(await fails(`delete from public.items`)).not.toBe('');

    // Nouveau code : l'ancien ne marche plus ; quitter le foyer coupe l'accès
    const code2 = (await db.query<{ renew_invite_code: string }>(`select public.renew_invite_code($1)`, [h.household_id])).rows[0].renew_invite_code;
    expect(code2).not.toBe(h.invite_code);
    await as(E);
    expect(await fails(`select * from public.join_household($1, 'p9')`, [h.invite_code])).toContain('Code inconnu');
    await as(C);
    await db.query(`select public.leave_household($1)`, [h.household_id]);
    expect(await count(`select * from public.items`)).toBe(0);

    // Sans compte : rien
    await as(null);
    expect(await fails(`select * from public.items`)).not.toBe('');
    expect(await fails(`select * from public.create_household('p1', 'x', 'seul')`)).not.toBe('');
  }, 60000);

  it('passer de la version 2 garde le foyer et ses données', async () => {
    const { db, as, count } = await fresh([V2]);
    await as(A);
    const h = (await db.query<{ household_id: string; invite_code: string }>(`select * from public.create_household('p1')`)).rows[0];
    await db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:a', '{}', 1)`, [h.household_id]);
    await as(B);
    await db.query(`select * from public.join_household($1)`, [h.invite_code]);
    await db.exec('reset role');
    await db.exec(V3);
    await as(B);
    expect(await count(`select * from public.items`)).toBe(1);
    expect((await db.query<{ name: string; kind: string }>(`select name, kind from public.households`)).rows[0]).toEqual({ name: 'Mon foyer', kind: 'couple' });
    // Désormais, un compte peut avoir un autre foyer
    await db.query(`select * from public.create_household('p1', 'Autre', 'seul')`);
    expect(await count(`select * from public.households`)).toBe(2);
  }, 60000);

  it('rappels : seul un membre abonne ses appareils, et quitter le foyer les désabonne', async () => {
    const { db, as, fails, count } = await fresh([V3]);
    await as(A);
    const h = (await db.query<{ household_id: string }>(`select * from public.create_household('p1', 'Chez nous', 'couple')`)).rows[0].household_id;
    const save = (endpoint: string, person = 'p1') =>
      fails(`select public.save_push_subscription($1, $2, $3, 'cle', 'auth', 'Europe/Paris', '{"morning": true}'::jsonb)`, [h, person, endpoint]);
    expect(await save('https://push.example/a')).toBe('');
    expect(await save('https://push.example/a')).toBe(''); // relancé : mise à jour, pas de doublon
    expect(await save('http://pas-https')).toMatch(/check/);
    expect(await save('https://push.example/x', 'p 1')).toMatch(/check/);
    expect(await fails('select * from public.push_subscriptions')).toMatch(/permission/);

    await as(B);
    expect(await save('https://push.example/b')).toMatch(/Foyer inconnu/);
    await db.query(`select public.delete_push_subscription('https://push.example/a')`);
    await as(null);
    expect(await fails(`select public.save_push_subscription($1, 'p1', 'https://x', 'k', 'a', '', '{}'::jsonb)`, [h])).toMatch(/permission/);

    await db.exec('reset role');
    expect(await count('select 1 from public.push_subscriptions')).toBe(1); // B n'a rien pu supprimer
    await db.query(`insert into public.push_sent (subscription_id, day, tag) select id, current_date, 'matin' from public.push_subscriptions`);
    await as(A);
    await db.query(`select public.leave_household($1)`, [h]);
    await db.exec('reset role');
    expect(await count('select 1 from public.push_subscriptions')).toBe(0);
    expect(await count('select 1 from public.push_sent')).toBe(0);
  }, 60000);
});

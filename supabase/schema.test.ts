import { it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';

/**
 * Teste le script de la base sur un vrai Postgres (en mémoire), avec ce que Supabase
 * fournit d'office : rôles, schéma auth, publication du direct. Trois comptes A, B et C.
 */
it('la base protège chaque foyer et accueille deux comptes', async () => {
  const db = new PGlite();
  const failures: string[] = [];
  const check = (name: string, cond: boolean) => {
    if (!cond) failures.push(name);
  };
  const fails = async (sql: string, params: unknown[] = []) => {
    try {
      await db.query(sql, params);
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };
  // Ce que Supabase fournit d'office : rôles, schéma auth, publication du direct
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    create publication supabase_realtime;
    -- table de la version 1, déjà créée chez Hugo
    create table public.items (user_id uuid, id text, data jsonb, updated_at bigint, deleted boolean, server_at timestamptz, primary key (user_id, id));
    create function public.items_keep_latest() returns trigger language plpgsql as $$ begin return new; end; $$;
    create trigger items_keep_latest before insert or update on public.items for each row execute function public.items_keep_latest();
  `);
  const schema = fs.readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  await db.exec(schema);
  await db.exec(schema); // relancer ne casse rien
  check('le script passe, deux fois de suite', true);

  const A = '11111111-1111-1111-1111-111111111111', B = '22222222-2222-2222-2222-222222222222', C = '33333333-3333-3333-3333-333333333333';
  await db.exec(`insert into auth.users values ('${A}'), ('${B}'), ('${C}')`);
  const as = async (uid: string | null) => { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${uid ?? ''}', false); set role ${uid ? 'authenticated' : 'anon'};`); };

  await as(A);
  const created = (await db.query<{ household_id: string; invite_code: string }>(`select * from public.create_household('p1')`)).rows[0];
  check('A crée le foyer, code de 8 caractères', /^[A-HJKMNP-Z2-9]{8}$/.test(created.invite_code));
  const H = created.household_id;
  check('A ne peut pas créer un second foyer', !!(await fails(`select * from public.create_household('p2')`))?.includes('déjà'));
  await db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:a', '{"v":1}', 10)`, [H]);
  check('A écrit dans son foyer', (await db.query<{ n: number }>(`select count(*)::int n from public.items`)).rows[0].n === 1);
  check("A ne peut pas s'ajouter un membre à la main", !!(await fails(`insert into public.members values ($1, $2, 'p2')`, [H, B])));

  await as(B);
  check('B ne voit rien avant de rejoindre', (await db.query<{ n: number }>(`select count(*)::int n from public.items`)).rows[0].n === 0);
  check('B ne voit ni le foyer ni ses membres avant de rejoindre', (await db.query<{ n: number }>(`select count(*)::int n from public.members`)).rows[0].n === 0 && (await db.query(`select * from public.households`)).rows.length === 0);
  check("B ne peut pas écrire dans le foyer de A", !!(await fails(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:x', '{}', 1)`, [H])));
  check('mauvais code refusé', !!(await fails(`select * from public.join_household('ZZZZZZZZ')`))?.includes('Code inconnu'));
  const code = created.invite_code.toLowerCase().slice(0, 4) + '-' + created.invite_code.toLowerCase().slice(4);
  const joined = (await db.query<{ household_id: string; person: string }>(`select * from public.join_household($1)`, [code])).rows[0];
  check('B rejoint avec le code (minuscules et tiret acceptés), place p2', joined.household_id === H && joined.person === 'p2');
  check('B voit les données du foyer', (await db.query<{ n: number }>(`select count(*)::int n from public.items`)).rows[0].n === 1);
  check('B voit les deux membres et le code', (await db.query<{ n: number }>(`select count(*)::int n from public.members`)).rows[0].n === 2 && (await db.query(`select invite_code from public.households`)).rows.length === 1);
  await db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:a', '{"v":2}', 20) on conflict (household_id, id) do update set data = excluded.data, updated_at = excluded.updated_at`, [H]);
  await db.query(`insert into public.items (household_id, id, data, updated_at) values ($1, 'task:a', '{"v":0}', 5) on conflict (household_id, id) do update set data = excluded.data, updated_at = excluded.updated_at`, [H]);
  const row = (await db.query<{ data: { v: number }; updated_by: string }>(`select data, updated_by from public.items where id = 'task:a'`)).rows[0];
  check('la modification la plus récente l\'emporte', row.data.v === 2 && row.updated_by === B);
  check('suppression directe interdite', !!(await fails(`delete from public.items`)) || (await db.query<{ n: number }>(`select count(*)::int n from public.items`)).rows[0].n === 1);

  await as(C);
  check('un troisième compte ne peut pas rejoindre', !!(await fails(`select * from public.join_household($1)`, [created.invite_code]))?.includes('complet'));
  await db.query(`select * from public.create_household('p2')`);
  check('C a son propre foyer, sans voir celui de A', (await db.query<{ n: number }>(`select count(*)::int n from public.items`)).rows[0].n === 0);

  await as(null);
  check('sans compte : aucun accès', !!(await fails(`select * from public.items`)) && !!(await fails(`select * from public.create_household('p1')`)));
  await db.exec('reset role');
  check('table dans le direct', (await db.query<{ n: number }>(`select count(*)::int n from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'items'`)).rows[0].n === 1);
  expect(failures).toEqual([]);
}, 60000);

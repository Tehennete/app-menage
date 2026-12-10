-- App ménage : base de données du foyer (version 2, deux comptes).
-- À exécuter dans Supabase : SQL Editor, coller tout ce fichier, Run.
-- Le script peut être relancé sans risque. Il remplace la table "items" de la
-- version 1, qui n'a jamais servi (aucune version de l'app ne s'y est connectée).
--
-- Principe : chacun a son compte. Le premier crée le foyer et reçoit un code
-- d'invitation, le second rejoint le foyer avec ce code. Les données (tâches,
-- pièces, historique...) appartiennent au foyer, et seuls ses deux membres y ont accès.

-- ---------- Nettoyage de la version 1 ----------
drop trigger if exists items_keep_latest on public.items;
drop table if exists public.items;
drop function if exists public.items_keep_latest();

-- ---------- Foyers et membres ----------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

create table if not exists public.members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null unique references auth.users (id) on delete cascade, -- un seul foyer par compte
  person       text not null check (person in ('p1', 'p2')),                      -- qui on est dans l'app
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id),
  unique (household_id, person)
);

-- Foyer du compte connecté (fonction utilisée par les règles de sécurité)
create or replace function public.my_household() returns uuid
language sql stable security definer
set search_path = ''
as $$
  select household_id from public.members where user_id = auth.uid()
$$;

alter table public.households enable row level security;
alter table public.members enable row level security;

drop policy if exists "households_select" on public.households;
create policy "households_select" on public.households
  for select to authenticated using (id = (select public.my_household()));

drop policy if exists "members_select" on public.members;
create policy "members_select" on public.members
  for select to authenticated using (household_id = (select public.my_household()));

-- Les foyers et membres ne se créent que par les deux fonctions ci-dessous
revoke all on public.households, public.members from anon, authenticated;
grant select on public.households, public.members to authenticated;

-- Code d'invitation lisible : 8 caractères sans 0, O, 1, I ni L
create or replace function public.new_invite_code() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text := '';
begin
  for i in 1..8 loop
    code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return code;
end;
$$;

-- Crée le foyer du compte connecté. `p_person` : qui il est dans l'app ('p1' ou 'p2').
create or replace function public.create_household(p_person text)
returns table (household_id uuid, invite_code text)
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  code text;
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if p_person not in ('p1', 'p2') then raise exception 'Personne inconnue'; end if;
  if exists (select 1 from public.members m where m.user_id = uid) then
    raise exception 'Ce compte fait déjà partie d''un foyer';
  end if;
  loop
    code := public.new_invite_code();
    exit when not exists (select 1 from public.households h where h.invite_code = code);
  end loop;
  insert into public.households (invite_code, created_by) values (code, uid) returning id into hid;
  insert into public.members (household_id, user_id, person) values (hid, uid, p_person);
  return query select hid, code;
end;
$$;

-- Rejoint un foyer avec son code. On y prend la place restante.
create or replace function public.join_household(p_code text)
returns table (household_id uuid, person text)
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  taken text;
  mine text;
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if exists (select 1 from public.members m where m.user_id = uid) then
    raise exception 'Ce compte fait déjà partie d''un foyer';
  end if;
  select h.id into hid from public.households h
    where h.invite_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if hid is null then raise exception 'Code inconnu'; end if;
  perform 1 from public.households h where h.id = hid for update; -- deux arrivées en même temps
  if (select count(*) from public.members m where m.household_id = hid) >= 2 then
    raise exception 'Ce foyer est déjà complet';
  end if;
  select m.person into taken from public.members m where m.household_id = hid;
  mine := case when taken = 'p1' then 'p2' else 'p1' end;
  insert into public.members (household_id, user_id, person) values (hid, uid, mine);
  return query select hid, mine;
end;
$$;

revoke execute on function public.my_household(), public.new_invite_code(),
  public.create_household(text), public.join_household(text) from public, anon;
grant execute on function public.my_household(), public.create_household(text),
  public.join_household(text) to authenticated;

-- ---------- Données du foyer ----------
-- Chaque ligne est une "entité" de l'app : une tâche, une pièce, une ligne d'historique...
create table if not exists public.items (
  household_id uuid        not null references public.households (id) on delete cascade,
  id           text        not null,
  data         jsonb,
  updated_at   bigint      not null,               -- date de la modification, donnée par l'appareil (ms)
  deleted      boolean     not null default false,
  updated_by   uuid        default auth.uid(),
  server_at    timestamptz not null default now(), -- instant d'enregistrement côté serveur
  primary key (household_id, id)
);

create index if not exists items_server_at on public.items (household_id, server_at);

alter table public.items enable row level security;

drop policy if exists "items_select" on public.items;
drop policy if exists "items_insert" on public.items;
drop policy if exists "items_update" on public.items;

create policy "items_select" on public.items
  for select to authenticated using (household_id = (select public.my_household()));
create policy "items_insert" on public.items
  for insert to authenticated with check (household_id = (select public.my_household()));
create policy "items_update" on public.items
  for update to authenticated
  using (household_id = (select public.my_household()))
  with check (household_id = (select public.my_household()));

revoke all on public.items from anon, authenticated;
grant select, insert, update on public.items to authenticated;

-- La modification la plus récente l'emporte : une écriture plus ancienne que la ligne en place est ignorée
create or replace function public.items_keep_latest() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.updated_at < old.updated_at then
    return old;
  end if;
  new.server_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;

drop trigger if exists items_keep_latest on public.items;
create trigger items_keep_latest
  before insert or update on public.items
  for each row execute function public.items_keep_latest();

-- Mises à jour en direct entre les appareils
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;
end;
$$;

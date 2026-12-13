-- App ménage : base de données (version 4 : foyers de toutes tailles, rappels sur le téléphone).
-- À exécuter dans Supabase : SQL Editor, coller tout ce fichier, Run.
-- Le script peut être relancé sans risque, et il garde les données des versions 2 et 3.
--
-- Principe : un foyer réunit des personnes (seul, couple, colocation, famille).
-- Chaque personne peut avoir un compte ou non (un petit enfant, par exemple).
-- Un compte peut faire partie de plusieurs foyers (un enfant entre deux maisons) ;
-- chaque foyer ne voit que ses propres membres et ses propres données.

-- ---------- Foyers et membres ----------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  invite_code text not null unique,
  created_by  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);
alter table public.households add column if not exists name text not null default 'Mon foyer';
alter table public.households add column if not exists kind text not null default 'couple';

create table if not exists public.members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  person       text not null, -- qui est ce compte parmi les personnes du foyer
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id),
  unique (household_id, person)
);
-- Version 2 : un compte n'avait qu'un foyer, et seulement deux personnes p1 et p2
alter table public.members drop constraint if exists members_user_id_key;
alter table public.members drop constraint if exists members_person_check;
alter table public.members drop constraint if exists members_person_format;
alter table public.members add constraint members_person_format check (person ~ '^[A-Za-z0-9_-]{1,64}$');

-- ---------- Données des foyers ----------
-- Chaque ligne est une "entité" de l'app : une tâche, une pièce, une personne, une ligne d'historique...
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

-- Règles de sécurité : on les recrée après avoir remplacé la fonction de la version 2
drop policy if exists "households_select" on public.households;
drop policy if exists "members_select" on public.members;
drop policy if exists "items_select" on public.items;
drop policy if exists "items_insert" on public.items;
drop policy if exists "items_update" on public.items;
drop function if exists public.my_household();

-- Le compte connecté fait-il partie de ce foyer ?
create or replace function public.is_member(p_household uuid) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (select 1 from public.members m where m.household_id = p_household and m.user_id = auth.uid())
$$;

alter table public.households enable row level security;
alter table public.members enable row level security;

create policy "households_select" on public.households
  for select to authenticated using ((select public.is_member(id)));
create policy "members_select" on public.members
  for select to authenticated using ((select public.is_member(household_id)));

-- Foyers et membres ne se modifient que par les fonctions ci-dessous
revoke all on public.households, public.members from anon, authenticated;
grant select on public.households, public.members to authenticated;

-- Code d'invitation lisible : 8 caractères sans 0, O, 1, I ni L
create or replace function public.new_invite_code() returns text
language plpgsql volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  code text;
  r bytea;
  b int;
begin
  loop
    code := '';
    -- Hasard cryptographique : les octets d'un identifiant aléatoire (gen_random_uuid), sans les bits fixes
    -- de version (octets 6 et 8) ; un octet de 248 ou plus est écarté pour que les 31 lettres soient équiprobables.
    while length(code) < 8 loop
      r := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
      for i in 0..15 loop
        continue when i = 6 or i = 8;
        b := get_byte(r, i);
        if b < 248 and length(code) < 8 then
          code := code || substr(alphabet, 1 + b % 31, 1);
        end if;
      end loop;
    end loop;
    exit when not exists (select 1 from public.households h where h.invite_code = code);
  end loop;
  return code;
end;
$$;

create or replace function public.clean_code(p_code text) returns text
language sql immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

-- Crée un foyer ; le compte connecté y est `p_person`.
drop function if exists public.create_household(text);
create or replace function public.create_household(p_person text, p_name text default 'Mon foyer', p_kind text default 'couple')
returns table (household_id uuid, invite_code text)
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
  code text := public.new_invite_code();
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if p_person !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'Personne inconnue'; end if;
  if p_kind not in ('seul', 'couple', 'coloc', 'famille') then raise exception 'Type de foyer inconnu'; end if;
  if (select count(*) from public.members m where m.user_id = uid) >= 10 then
    raise exception 'Ce compte fait déjà partie de trop de foyers';
  end if;
  insert into public.households (invite_code, created_by, name, kind)
    values (code, uid, left(coalesce(nullif(trim(p_name), ''), 'Mon foyer'), 80), p_kind)
    returning id into hid;
  insert into public.members (household_id, user_id, person) values (hid, uid, p_person);
  return query select hid, code;
end;
$$;

-- Aperçu d'un foyer avant de le rejoindre : son nom et ses personnes, avec celles déjà prises par un compte.
create or replace function public.peek_household(p_code text)
returns table (household_id uuid, name text, kind text, people jsonb)
language plpgsql stable security definer
set search_path = ''
as $$
declare
  hid uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select h.id into hid from public.households h where h.invite_code = public.clean_code(p_code);
  if hid is null then raise exception 'Code inconnu'; end if;
  return query
    select h.id, h.name, h.kind,
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', i.data ->> 'id',
          'name', i.data ->> 'name',
          'fur', i.data ->> 'fur',
          'taken', exists (select 1 from public.members m where m.household_id = hid and m.person = i.data ->> 'id')
        ) order by i.id)
        from public.items i
        where i.household_id = hid and i.id like 'person:%' and not i.deleted
          and coalesce((i.data ->> 'left')::boolean, false) = false
      ), '[]'::jsonb)
    from public.households h where h.id = hid;
end;
$$;

-- Rejoint un foyer avec son code, en tant que `p_person` (une personne sans compte, ou une nouvelle).
drop function if exists public.join_household(text);
create or replace function public.join_household(p_code text, p_person text)
returns table (household_id uuid, person text)
language plpgsql security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  hid uuid;
begin
  if uid is null then raise exception 'Connexion requise'; end if;
  if p_person !~ '^[A-Za-z0-9_-]{1,64}$' then raise exception 'Personne inconnue'; end if;
  select h.id into hid from public.households h where h.invite_code = public.clean_code(p_code);
  if hid is null then raise exception 'Code inconnu'; end if;
  perform 1 from public.households h where h.id = hid for update; -- deux arrivées en même temps
  if exists (select 1 from public.members m where m.household_id = hid and m.user_id = uid) then
    raise exception 'Vous faites déjà partie de ce foyer';
  end if;
  if exists (select 1 from public.members m where m.household_id = hid and m.person = p_person) then
    raise exception 'Cette personne a déjà un compte dans ce foyer';
  end if;
  if (select count(*) from public.members m where m.household_id = hid) >= 12 then
    raise exception 'Ce foyer est complet';
  end if;
  if (select count(*) from public.members m where m.user_id = uid) >= 10 then
    raise exception 'Ce compte fait déjà partie de trop de foyers';
  end if;
  insert into public.members (household_id, user_id, person) values (hid, uid, p_person);
  return query select hid, p_person;
end;
$$;

-- Quitter un foyer (le foyer et ses données restent pour les autres).
create or replace function public.leave_household(p_household uuid) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.members m where m.household_id = p_household and m.user_id = auth.uid();
end;
$$;

-- Change le code d'invitation (l'ancien ne marche plus).
create or replace function public.renew_invite_code(p_household uuid) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  code text := public.new_invite_code();
begin
  if not public.is_member(p_household) then raise exception 'Foyer inconnu'; end if;
  update public.households set invite_code = code where id = p_household;
  return code;
end;
$$;

-- Le nom et le type du foyer se changent depuis l'app
create or replace function public.rename_household(p_household uuid, p_name text, p_kind text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_member(p_household) then raise exception 'Foyer inconnu'; end if;
  if p_kind not in ('seul', 'couple', 'coloc', 'famille') then raise exception 'Type de foyer inconnu'; end if;
  update public.households set name = left(coalesce(nullif(trim(p_name), ''), 'Mon foyer'), 80), kind = p_kind where id = p_household;
end;
$$;

revoke execute on function public.is_member(uuid), public.new_invite_code(), public.clean_code(text),
  public.create_household(text, text, text), public.peek_household(text), public.join_household(text, text),
  public.leave_household(uuid), public.renew_invite_code(uuid), public.rename_household(uuid, text, text) from public, anon;
grant execute on function public.is_member(uuid), public.create_household(text, text, text),
  public.peek_household(text), public.join_household(text, text), public.leave_household(uuid),
  public.renew_invite_code(uuid), public.rename_household(uuid, text, text) to authenticated;

alter table public.items enable row level security;

create policy "items_select" on public.items
  for select to authenticated using ((select public.is_member(household_id)));
create policy "items_insert" on public.items
  for insert to authenticated with check ((select public.is_member(household_id)));
create policy "items_update" on public.items
  for update to authenticated
  using ((select public.is_member(household_id)))
  with check ((select public.is_member(household_id)));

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

-- ---------- Rappels (notifications sur le téléphone) ----------
-- Chaque appareil qui veut des rappels enregistre ici son abonnement. La fonction « notify »
-- (Edge Function), lancée toutes les 5 minutes, lit les tâches du foyer et envoie les rappels.

create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  person       text not null check (person ~ '^[A-Za-z0-9_-]{1,64}$'),
  endpoint     text not null unique check (endpoint ~ '^https://'),
  p256dh       text not null,
  auth         text not null,
  time_zone    text not null default 'Europe/Paris',
  prefs        jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- Ce qui a déjà été envoyé, pour ne jamais envoyer deux fois le même rappel le même jour
create table if not exists public.push_sent (
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  day             date not null,
  tag             text not null,
  sent_at         timestamptz not null default now(),
  primary key (subscription_id, day, tag)
);

alter table public.push_subscriptions enable row level security;
alter table public.push_sent enable row level security;
-- Personne ne lit ces tables depuis l'app : tout passe par les fonctions ci-dessous
revoke all on public.push_subscriptions, public.push_sent from anon, authenticated;

-- Enregistre (ou met à jour) l'abonnement de cet appareil pour un foyer
create or replace function public.save_push_subscription(
  p_household uuid, p_person text, p_endpoint text, p_p256dh text, p_auth text, p_time_zone text, p_prefs jsonb
) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if not public.is_member(p_household) then raise exception 'Foyer inconnu'; end if;
  if (select count(*) from public.push_subscriptions s where s.user_id = auth.uid() and s.endpoint <> p_endpoint) >= 20 then
    raise exception 'Trop d''appareils abonnés';
  end if;
  insert into public.push_subscriptions as s (user_id, household_id, person, endpoint, p256dh, auth, time_zone, prefs)
  values (auth.uid(), p_household, p_person, p_endpoint, p_p256dh, p_auth, coalesce(nullif(p_time_zone, ''), 'Europe/Paris'), coalesce(p_prefs, '{}'::jsonb))
  on conflict (endpoint) do update
    set user_id = auth.uid(), household_id = excluded.household_id, person = excluded.person,
        p256dh = excluded.p256dh, auth = excluded.auth, time_zone = excluded.time_zone,
        prefs = excluded.prefs, updated_at = now();
end;
$$;

-- Désabonne cet appareil (seulement s'il appartient au compte connecté)
create or replace function public.delete_push_subscription(p_endpoint text) returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions s where s.endpoint = p_endpoint and s.user_id = auth.uid();
end;
$$;

-- Quitter un foyer coupe aussi ses rappels
create or replace function public.push_forget_member() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from public.push_subscriptions s where s.household_id = old.household_id and s.user_id = old.user_id;
  return old;
end;
$$;
drop trigger if exists push_forget_member on public.members;
create trigger push_forget_member after delete on public.members
  for each row execute function public.push_forget_member();

revoke execute on function public.save_push_subscription(uuid, text, text, text, text, text, jsonb), public.delete_push_subscription(text), public.push_forget_member() from public, anon;
grant execute on function public.save_push_subscription(uuid, text, text, text, text, text, jsonb), public.delete_push_subscription(text) to authenticated;

-- La fonction « notify » lit les foyers et écrit les envois avec le rôle d'administration (service_role).
-- Les projets Supabase récents ne lui donnent plus ces droits d'office : on les donne ici.
grant usage on schema public to service_role;
grant select on public.households, public.members, public.items to service_role;
grant select, insert, update, delete on public.push_subscriptions, public.push_sent to service_role;

-- Mise à jour du 13 décembre 2026 : droits de la fonction des rappels sur la base.
-- À coller une fois dans Supabase › SQL Editor › Run.

-- La fonction « notify » lit les foyers et écrit les envois avec le rôle d'administration (service_role).
-- Les projets Supabase récents ne lui donnent plus ces droits d'office : on les donne ici.
grant usage on schema public to service_role;
grant select on public.households, public.members, public.items to service_role;
grant select, insert, update, delete on public.push_subscriptions, public.push_sent to service_role;

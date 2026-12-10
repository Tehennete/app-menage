-- Rappels : lance la fonction « notify » toutes les 5 minutes.
-- À exécuter UNE fois dans Supabase (SQL Editor), APRÈS avoir installé la fonction « notify ».
-- Remplacez les deux valeurs entre chevrons :
--   <PROJET>        : l'identifiant du projet (le début de l'adresse https://<PROJET>.supabase.co)
--   <CRON_SECRET>   : le même secret que celui enregistré dans les secrets de la fonction
-- Relancer ce script remplace la planification précédente.

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'menage-rappels',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := 'https://<PROJET>.supabase.co/functions/v1/notify',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
  $$
);

-- Nettoyage : l'historique des rappels envoyés ne sert que quelques jours
select cron.schedule(
  'menage-rappels-menage',
  '17 4 * * *',
  $$ delete from public.push_sent where day < current_date - 7 $$
);

-- Pour tout arrêter : select cron.unschedule('menage-rappels'); select cron.unschedule('menage-rappels-menage');

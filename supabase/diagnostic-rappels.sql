-- Diagnostic des rappels : pourquoi les notifications ne partent pas toutes seules.
-- À coller dans Supabase (SQL Editor) puis « Run ». Ce script ne change rien et n'affiche aucun secret.
-- La première ligne du résultat (« Verdict ») dit quoi faire.
-- Si Supabase répond « relation "cron.job" does not exist » : la planification n'a jamais été installée,
-- lancez le fichier « 3 Planifier les rappels.sql ».

with
job as (select jobid, schedule, active, command from cron.job where jobname = 'menage-rappels' limit 1),
run as (
  select d.status, d.return_message, d.start_time
  from cron.job_run_details d
  where d.jobid = (select jobid from job)
  order by d.start_time desc limit 1
),
resp as (select status_code, content, timed_out, error_msg, created from net._http_response order by created desc limit 1),
recent as (select status_code from net._http_response order by created desc limit 60),
verdict as (
  select case
    when not exists (select 1 from job)
      then 'La planification n''existe pas : lancez le fichier « 3 Planifier les rappels.sql ».'
    when not (select active from job)
      then 'La planification est arrêtée : relancez le fichier « 3 Planifier les rappels.sql ».'
    when (select command from job) not like '%/functions/v1/notify%'
      then 'La planification appelle une mauvaise adresse : relancez le fichier « 3 Planifier les rappels.sql ».'
    when not exists (select 1 from run)
      then 'La planification existe mais n''a pas encore tourné : attendez 5 minutes et relancez ce diagnostic.'
    when (select status from run) <> 'succeeded'
      then 'La planification échoue avant d''appeler la fonction : ' || coalesce((select left(return_message, 200) from run), '?')
    when not exists (select 1 from resp)
      then 'Aucune réponse de la fonction n''est enregistrée : attendez 5 minutes et relancez ce diagnostic.'
    when (select coalesce(timed_out, false) from resp)
      then 'La fonction « notify » ne répond pas à temps : vérifiez qu''elle est bien déployée (Edge Functions).'
    when (select status_code from resp) is null
      then 'L''appel n''aboutit pas : ' || coalesce((select left(error_msg, 200) from resp), '?')
    when (select status_code from resp) = 401 and (select content from resp) ilike '%Interdit%'
      then 'Le secret ne correspond pas : dans Edge Functions > Secrets, CRON_SECRET doit être exactement celui du fichier secrets.txt.'
    when (select status_code from resp) in (401, 403)
      then 'Supabase bloque l''appel avant la fonction : dans Edge Functions > notify > Settings, désactivez « Verify JWT », puis enregistrez.'
    when (select status_code from resp) = 404
      then 'La fonction « notify » est introuvable : son nom (slug) doit être exactement notify.'
    when (select status_code from resp) >= 500
      then 'La fonction plante : ' || coalesce((select left(content, 300) from resp), '?')
    when (select status_code from resp) = 200
      then 'Le serveur passe bien toutes les 5 minutes. Si rien n''arrive, regardez les lignes « Appareils abonnés » et « Rappels envoyés aujourd''hui » ci-dessous.'
    else 'Réponse inattendue (code ' || (select status_code from resp)::text || ') : ' || coalesce((select left(content, 200) from resp), '')
  end as v
)
select 1 as n, 'Verdict' as point, (select v from verdict) as resultat
union all
select 2, 'Planification', coalesce((select schedule || case when active then ' (active)' else ' (arrêtée)' end from job), 'absente')
union all
select 3, 'Dernier lancement', coalesce((select to_char(start_time at time zone 'Europe/Paris', 'DD/MM HH24:MI') || ' · ' || status from run), 'jamais')
union all
select 4, 'Dernière réponse de la fonction', coalesce((select to_char(created at time zone 'Europe/Paris', 'DD/MM HH24:MI') || ' · code ' || coalesce(status_code::text, 'aucun') || ' · ' || left(coalesce(content, error_msg, ''), 200) from resp), 'aucune')
union all
select 5, 'Codes des 60 dernières réponses', coalesce((select string_agg(c, ', ') from (select coalesce(status_code::text, 'aucun') || ' × ' || count(*) as c from recent group by status_code) t), 'aucune')
union all
select 6, 'Appareils abonnés', (select count(*)::text || coalesce(' : ' || string_agg(person || ' (' || time_zone || ', matin ' || coalesce(prefs->>'morningAt', '08:30') || case when coalesce((prefs->>'morning')::boolean, true) then '' else ' coupé' end || case when coalesce((prefs->>'fixed')::boolean, true) then '' else ', heures fixes coupées' end || ')', ', '), '') from public.push_subscriptions)
union all
select 7, 'Rappels envoyés aujourd''hui', coalesce((select string_agg(split_part(tag, ':', 1) || ' ' || to_char(sent_at at time zone 'Europe/Paris', 'HH24:MI'), ', ' order by sent_at) from public.push_sent where day = (now() at time zone 'Europe/Paris')::date), 'aucun')
order by n;

import { describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import fs from 'fs';

/** Le diagnostic des rappels, sur un Postgres en mémoire avec les tables de pg_cron et pg_net. */
const SQL = fs.readFileSync(new URL('./diagnostic-rappels.sql', import.meta.url), 'utf8');
const BASE = `
  create schema cron; create schema net;
  create table cron.job (jobid bigint primary key, schedule text, command text, active boolean, jobname text);
  create table cron.job_run_details (jobid bigint, status text, return_message text, start_time timestamptz);
  create table net._http_response (id bigserial, status_code int, content text, timed_out boolean, error_msg text, created timestamptz default now());
  create table public.push_subscriptions (id uuid primary key default gen_random_uuid(), person text, time_zone text, prefs jsonb default '{}');
  create table public.push_sent (subscription_id uuid, day date, tag text, sent_at timestamptz default now());
`;
const JOB = `insert into cron.job values (1, '*/5 * * * *', 'select net.http_post(url := ''https://x.supabase.co/functions/v1/notify'', headers := jsonb_build_object(''x-cron-secret'', ''TOP-SECRET''))', true, 'menage-rappels');
  insert into cron.job_run_details values (1, 'succeeded', '1 row', now());`;

async function verdict(setup: string) {
  const db = new PGlite();
  await db.exec(BASE + setup);
  const r = await db.query<{ n: number; point: string; resultat: string }>(SQL);
  return { v: r.rows[0].resultat, all: r.rows.map((x) => x.resultat).join('\n'), rows: r.rows };
}

describe('diagnostic des rappels', () => {
  it('dit quoi faire dans chaque cas, sans jamais montrer le secret', { timeout: 60_000 }, async () => {
    expect((await verdict('')).v).toMatch(/n'existe pas/);
    expect((await verdict(JOB)).v).toMatch(/Aucune réponse/);
    const jwt = await verdict(JOB + `insert into net._http_response (status_code, content) values (401, '{"code":401,"message":"Missing authorization header"}');`);
    expect(jwt.v).toMatch(/désactivez « Verify JWT »/);
    expect(jwt.all).not.toMatch(/TOP-SECRET/);
    expect((await verdict(JOB + `insert into net._http_response (status_code, content) values (401, '{"error":"Interdit"}');`)).v).toMatch(/CRON_SECRET/);
    expect((await verdict(JOB + `insert into net._http_response (status_code, content) values (404, 'Function not found');`)).v).toMatch(/slug/);
    expect((await verdict(JOB + `insert into net._http_response (status_code, content) values (500, '{"error":"Secret manquant : VAPID_SUBJECT"}');`)).v).toMatch(/plante : .*VAPID_SUBJECT/);
    const ok = await verdict(JOB + `insert into net._http_response (status_code, content) values (200, '{"ok":true,"sent":0}');
      insert into public.push_subscriptions (person, time_zone, prefs) values ('p1', 'Europe/Paris', '{"morningAt":"07:45","fixed":false}');
      insert into public.push_sent values (gen_random_uuid(), (now() at time zone 'Europe/Paris')::date, 'heure:t-chats', now());`);
    expect(ok.v).toMatch(/passe bien/);
    expect(ok.rows[5].resultat).toBe('1 : p1 (Europe/Paris, matin 07:45, heures fixes coupées)');
    expect(ok.rows[6].resultat).toMatch(/^heure \d\d:\d\d$/);
  });
});

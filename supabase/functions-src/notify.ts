/*
 * Edge Function « notify » : envoie les rappels sur les téléphones.
 * Lancée toutes les 5 minutes par pg_cron (avec l'en-tête x-cron-secret), ou par l'app avec le jeton
 * de la personne connectée : pour une notification d'essai, ou pour annoncer tout de suite à son foyer
 * ce qu'elle vient d'y faire (un petit mot laissé, une tâche proposée) sans attendre le passage suivant.
 *
 * Ce fichier est la source ; supabase/functions/notify/index.ts en est la version
 * assemblée (npm run build:notify), à coller telle quelle dans Supabase.
 */
import webpush from 'npm:web-push@3.6.7';
import { type SupabaseClient, createClient } from 'npm:@supabase/supabase-js@2';
import { emptyState } from '../../src/engine/actions';
import { addDays } from '../../src/engine/dates';
import { fromEntities } from '../../src/sync/entities';
import { type Note, type NotifyPrefs, fullPrefs, isEventTag, localNow, notesFor, pushPayload } from '../../src/notify/plan';

interface Sub {
  id: string;
  user_id: string;
  household_id: string;
  person: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  time_zone: string;
  prefs: Partial<NotifyPrefs>;
}

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS } });

/** Clé d'administration : la nouvelle clé secrète (sb_secret_...) si elle existe, sinon l'ancienne service_role. */
/**
 * Les clés d'administration possibles : l'ancienne clé service_role (toujours fournie par Supabase),
 * puis la nouvelle clé secrète (sb_secret_...).
 */
const adminKeys = (): string[] => {
  const out: string[] = [];
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (legacy) out.push(legacy);
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}') as Record<string, string>;
    if (keys.default) out.push(keys.default);
  } catch {
    /* format inattendu */
  }
  if (!out.length) throw new Error('Secret manquant : SUPABASE_SERVICE_ROLE_KEY');
  return out;
};

/**
 * Un client qui a vraiment les droits d'administration : une clé refusée, ou qui ne voit pas les
 * abonnements (traitée comme un simple visiteur), est écartée au profit de la suivante.
 */
let adminDb: SupabaseClient | null = null;
async function admin(): Promise<SupabaseClient> {
  if (adminDb) return adminDb;
  const url = env('SUPABASE_URL');
  let last = '';
  for (const key of adminKeys()) {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    // Les droits d'administration voient la table des envois, fermée à tous les autres
    const { error } = await db.from('push_sent').select('subscription_id').limit(1);
    if (!error) {
      adminDb = db;
      return db;
    }
    last = error.message;
  }
  throw new Error('Accès administrateur à la base refusé' + (last ? ` (${last})` : '') + ' : lancez supabase/maj-droits-rappels.sql dans le SQL Editor');
}

const env = (name: string): string => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Secret manquant : ${name}`);
  return v;
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  try {
    const db = await admin();
    // Vérifie les secrets sans jamais renvoyer leur valeur dans un message d'erreur
    const subject = env('VAPID_SUBJECT');
    if (!/^(mailto:|https:)/.test(subject)) throw new Error('Secret VAPID_SUBJECT mal rempli : il doit commencer par « mailto: » suivi d\'une adresse e-mail');
    try {
      webpush.setVapidDetails(subject, env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
    } catch {
      throw new Error('Secrets VAPID_PUBLIC_KEY ou VAPID_PRIVATE_KEY mal remplis : recopiez-les depuis secrets.txt');
    }

    /**
     * Un appareil abonné dans plusieurs foyers : on dit de quel foyer vient la notification (son nom devant le titre),
     * on sépare ses étiquettes (le résumé du matin d'un foyer ne remplace pas celui de l'autre), et on donne le foyer
     * à l'app, qui l'ouvre quand on touche la notification.
     */
    const push = async (s: Sub, n: Note, home: { id: string; name: string; shared: boolean }): Promise<'ok' | 'gone' | 'error'> => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(pushPayload(n, home)),
          // À l'heure dite, ou quelqu'un vient d'écrire : le téléphone ne doit pas attendre son prochain réveil
          { TTL: 3600, urgency: /^(heure|suite|relance|mot|echange|reponse):/.test(n.tag) ? 'high' : 'normal' },
        );
        return 'ok';
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) {
          // Abonnement expiré (app désinstallée, notifications coupées) : on l'oublie
          await db.from('push_subscriptions').delete().eq('id', s.id);
          return 'gone';
        }
        console.error('envoi impossible', code, (e as Error).message);
        return 'error';
      }
    };

    /** Un passage : pour chaque foyer, ses données, puis pour chaque appareil ce qui est à envoyer maintenant. */
    const pass = async (byHousehold: Map<string, Sub[]>): Promise<number> => {
      let sent = 0;
      // Les appareils abonnés dans plus d'un foyer
      const endpoints = [...new Set([...byHousehold.values()].flat().map((s) => s.endpoint))];
      const homesOf = new Map<string, Set<string>>();
      for (let i = 0; i < endpoints.length; i += 200) {
        const { data } = await db.from('push_subscriptions').select('endpoint, household_id').in('endpoint', endpoints.slice(i, i + 200));
        for (const r of data ?? []) homesOf.set(r.endpoint as string, (homesOf.get(r.endpoint as string) ?? new Set()).add(r.household_id as string));
      }
      for (const [household, list] of byHousehold) {
        // Les données du foyer, par pages de 1000
        const items = new Map<string, unknown>();
        for (let from = 0; ; from += 1000) {
          const { data, error: e } = await db.from('items').select('id, data').eq('household_id', household).eq('deleted', false).range(from, from + 999);
          if (e) throw e;
          for (const it of data ?? []) items.set(it.id as string, it.data);
          if (!data || data.length < 1000) break;
        }
        if (!items.size) continue;

        for (const s of list) {
          const { today, clock } = localNow(new Date(), s.time_zone);
          const state = fromEntities(items, emptyState(today));
          // Déjà envoyé : tout ce qui est parti aujourd'hui, et les annonces « entre nous » d'hier (un mot ne sonne qu'une fois)
          const { data: done } = await db.from('push_sent').select('tag, day').eq('subscription_id', s.id).in('day', [today, addDays(today, -1)]);
          const already = new Set((done ?? []).filter((d) => d.day === today || isEventTag(d.tag as string)).map((d) => d.tag as string));
          const notes = notesFor(state, s.person, fullPrefs(s.prefs), today, clock, already, Date.now());
          for (const n of notes) {
            // On note l'envoi d'abord : si deux passages se croisent, un seul gagne
            const { data: claimed } = await db.from('push_sent').upsert({ subscription_id: s.id, day: today, tag: n.tag }, { onConflict: 'subscription_id,day,tag', ignoreDuplicates: true }).select();
            if (!claimed?.length) continue;
            if (n.covers?.length) {
              await db.from('push_sent').upsert(n.covers.map((tag) => ({ subscription_id: s.id, day: today, tag })), { onConflict: 'subscription_id,day,tag', ignoreDuplicates: true });
            }
            const r = await push(s, n, { id: household, name: state.home?.name || 'Foyer', shared: (homesOf.get(s.endpoint)?.size ?? 1) > 1 });
            if (r === 'ok') sent++;
            if (r === 'gone') break;
          }
        }
      }
      return sent;
    };

    /* Demandes venues de l'app, au nom de la personne connectée */
    if (req.headers.get('x-cron-secret') === null) {
      const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
      const { data: user } = await db.auth.getUser(token);
      if (!user?.user) return json({ error: 'Connexion requise' }, 401);
      const { endpoint, household } = (await req.json().catch(() => ({}))) as { endpoint?: unknown; household?: unknown };

      /* « Annoncez-le maintenant » : un passage pour son seul foyer, dont elle doit être membre */
      if (typeof household === 'string') {
        if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(household)) return json({ error: 'Foyer inconnu' }, 400);
        const { data: member, error: memberError } = await db.from('members').select('person').eq('household_id', household).eq('user_id', user.user.id).maybeSingle();
        if (memberError) throw new Error('Lecture des membres impossible : ' + memberError.message);
        if (!member) return json({ error: 'Foyer inconnu' }, 403);
        const { data: subs, error: subsError } = await db.from('push_subscriptions').select('*').eq('household_id', household);
        if (subsError) throw new Error('Lecture des abonnements impossible : ' + subsError.message);
        const list = (subs ?? []) as Sub[];
        return json({ ok: true, sent: list.length ? await pass(new Map([[household, list]])) : 0 });
      }

      /* Notification d'essai */
      const { data: sub, error: subError } = await db.from('push_subscriptions').select('*').eq('endpoint', typeof endpoint === 'string' ? endpoint : '').eq('user_id', user.user.id).maybeSingle();
      if (subError) throw new Error('Lecture des abonnements impossible : ' + subError.message);
      if (!sub) return json({ error: 'Cet appareil n’est pas abonné' }, 404);
      const r = await push(sub as Sub, { tag: 'essai', title: 'Ménage : les rappels marchent', body: 'Vous recevrez ici vos rappels de tâches.' }, { id: (sub as Sub).household_id, name: '', shared: false });
      return json({ result: r });
    }

    if (req.headers.get('x-cron-secret') !== env('CRON_SECRET')) return json({ error: 'Interdit' }, 401);

    /* Passage programmé : chaque foyer qui a des abonnés */
    const { data: subs, error } = await db.from('push_subscriptions').select('*');
    if (error) throw error;
    const byHousehold = new Map<string, Sub[]>();
    for (const s of (subs ?? []) as Sub[]) byHousehold.set(s.household_id, [...(byHousehold.get(s.household_id) ?? []), s]);
    return json({ ok: true, sent: await pass(byHousehold) });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});

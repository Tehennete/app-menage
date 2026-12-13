// Types minimaux pour l'environnement Deno des Edge Functions (vérification seulement).
declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

declare module 'npm:web-push@3.6.7' {
  interface PushSubscription { endpoint: string; keys: { p256dh: string; auth: string } }
  const webpush: {
    setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
    sendNotification(sub: PushSubscription, payload: string, options?: { TTL?: number; urgency?: string; topic?: string }): Promise<{ statusCode: number }>;
  };
  export default webpush;
}

declare module 'npm:@supabase/supabase-js@2' {
  export { createClient, type SupabaseClient } from '@supabase/supabase-js';
}

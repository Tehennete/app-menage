// Assemble la fonction « notify » en un seul fichier, prêt à coller dans Supabase.
export default {
  input: 'supabase/functions-src/notify.ts',
  external: [/^npm:/],
  platform: 'neutral',
  output: {
    file: 'supabase/functions/notify/index.ts',
    format: 'esm',
    banner: '// @ts-nocheck\n// Fichier assemblé automatiquement depuis supabase/functions-src/notify.ts (npm run build:notify).\n// À coller tel quel dans Supabase : Edge Functions > notify.\n',
  },
};

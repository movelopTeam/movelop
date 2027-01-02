import { type Env, handle } from './handler.ts';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (request: Request) => Promise<Response>): void;
};

const env: Env = {
  SUPABASE_URL: Deno.env.get('SUPABASE_URL') ?? '',
  SECRET_KEY:
    JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default ??
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ??
    '',
  SESSION_SECRET: Deno.env.get('SESSION_SECRET') ?? '',
  BACKUP_KEY: Deno.env.get('BACKUP_KEY') ?? '',
  TESTERS: Deno.env.get('TESTERS') ?? '',
};

Deno.serve((request) => handle(request, env));

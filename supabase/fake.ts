// 시험용. 진짜 SQL을 이 안의 Postgres에서 돌리고, 가짜 GitHub과 Supabase 주소를 만든다
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { type Env, handle } from './functions/backup/handler.ts';

export const USERS: Record<string, number> = { ['a'.repeat(40)]: 1, ['b'.repeat(40)]: 2, ['c'.repeat(40)]: 3, ['e'.repeat(40)]: 4 };
const OTHER_APP = new Set([4]); // 다른 서비스가 받은 토큰

const listen = (server: Server) =>
  new Promise<string>((done) =>
    server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${(server.address() as any).port}`)),
  );

const serve = (reply: (request: Request) => Promise<Response>) =>
  createServer(async (incoming, outgoing) => {
    const chunks: Buffer[] = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const response = await reply(
      new Request(`http://local${incoming.url}`, {
        method: incoming.method,
        headers: incoming.headers as Record<string, string>,
        body: body.length ? body : undefined,
      }),
    );
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  });

export async function start() {
  const db = new PGlite();
  await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
  const folder = join(import.meta.dirname, 'migrations');
  for (const file of readdirSync(folder).sort()) await db.exec(readFileSync(join(folder, file), 'utf8'));
  await db.exec('grant usage on schema public to anon, authenticated, service_role; set role service_role;');

  const supabase = serve(async (request) => {
    if (request.headers.get('apikey') !== 'test-key') return Response.json({}, { status: 401 });
    const name = new URL(request.url).pathname.replace('/rest/v1/rpc/', '');
    const body = Object.entries(await request.json());
    const args = body.map(([key], index) => `${key} => $${index + 1}`).join(', ');
    const { rows } = await db.query<any>(`select public.${name}(${args}) as result`, body.map(([, value]) => value));
    return Response.json(rows[0].result);
  });
  const github = serve(async (request) => {
    const id = USERS[request.headers.get('Authorization')?.slice(7) ?? ''];
    if (!id) return Response.json({}, { status: 401 });
    const path = new URL(request.url).pathname;
    if (path === '/user') return Response.json({ id }, { headers: { 'X-OAuth-Client-Id': OTHER_APP.has(id) ? 'other' : '01ab8ac9400c4e429b23' } });
    return path.startsWith('/repos/') ? Response.json({ id: 77 }) : Response.json({}, { status: 404 });
  });
  const env: Env = {
    SUPABASE_URL: await listen(supabase),
    SECRET_KEY: 'test-key',
    SESSION_SECRET: 'test-secret',
    BACKUP_KEY: '5a'.repeat(32),
    TESTERS: '1, 2, 4',
    GITHUB_URL: await listen(github),
  };
  const backup = serve((request) => handle(request, env));
  const url = `${await listen(backup)}/backup`;
  const stop = async () => {
    for (const server of [supabase, github, backup]) server.close();
    await db.close();
  };
  return { db, env, url, github: env.GITHUB_URL!, stop };
}

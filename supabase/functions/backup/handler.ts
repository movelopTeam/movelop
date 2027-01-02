import { Buffer } from 'node:buffer';
import { open, seal } from './cipher.ts';
import { issue, verify } from './session.ts';

export type Env = {
  SUPABASE_URL: string;
  SECRET_KEY: string; // Supabase가 함수에 넣어 주는 관리 키
  SESSION_SECRET: string;
  BACKUP_KEY: string; // 저장하는 내용을 잠그는 열쇠. 잃어버리면 저장한 것을 읽을 수 없다
  TESTERS: string; // 쓸 수 있는 GitHub 사용자 번호. 쉼표로 나누고, 비어 있으면 모두 막는다
  GITHUB_URL?: string; // 시험할 때만 넣는다
};

// 이 앱들이 받은 GitHub 토큰만 믿는다. 아니면 사용자가 로그인해 본 다른 서비스가 그 토큰으로 .env를 읽을 수 있다
const APPS = [
  'Ov23ligiYjhvoUgYl2wS', // Movelop.
  '01ab8ac9400c4e429b23', // VS Code
];

const MAX = { code: 4_000_000, env: 256_000 }; // 저장하는 것 하나의 바이트
const MAX_USER = 30_000_000; // 한 사람이 쓸 수 있는 바이트
const MAX_BODY = 6_000_000;

const STATUS: Record<string, number> = { conflict: 409, full: 413 };

const fail = (status: number, error: string) => Response.json({ error }, { status });

async function readJson(request: Request): Promise<any> {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY) return null;
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function call(env: Env, name: string, body: object): Promise<any> {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: env.SECRET_KEY,
      // 예전 방식의 키(JWT)는 이 머리글도 있어야 한다
      ...(env.SECRET_KEY.startsWith('ey') && { Authorization: `Bearer ${env.SECRET_KEY}` }),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${name} ${response.status}`);
  return response.json();
}

const answer = (result: { error?: string }) =>
  Response.json(result, { status: result.error ? (STATUS[result.error] ?? 502) : 200 });

// GitHub 토큰은 누구인지 확인하는 데만 쓰고 저장하거나 기록하지 않는다
async function startSession(request: Request, env: Env) {
  const token = (await readJson(request))?.token;
  if (typeof token !== 'string' || !/^[\w-]{20,255}$/.test(token)) return fail(400, 'bad_request');
  const response = await fetch(`${env.GITHUB_URL ?? 'https://api.github.com'}/user`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'backup',
    },
  });
  if (response.status === 401) return fail(401, 'github');
  if (!response.ok) return fail(502, 'failed');
  if (!APPS.includes(response.headers.get('X-OAuth-Client-Id') ?? '')) return fail(403, 'app');
  const { id } = await response.json();
  if (!Number.isSafeInteger(id)) return fail(502, 'failed');
  if (!env.TESTERS.split(',').some((tester) => tester.trim() === String(id))) return fail(403, 'closed');
  return Response.json({ session: await issue(env.SESSION_SECRET, id) });
}

const isVersion = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;

const isBase64 = (value: unknown): value is string =>
  typeof value === 'string' && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);

async function save(request: Request, env: Env, user: number, repo: number, kind: 'code' | 'env') {
  const body = await readJson(request);
  const { base, device, data, name } = body ?? {};
  if (!isVersion(base)) return fail(400, 'bad_request');
  if (device !== 'laptop' && device !== 'phone') return fail(400, 'bad_request');
  if (name !== undefined && (typeof name !== 'string' || !name || name.length > 100)) return fail(400, 'bad_request');
  if (!isBase64(data)) return fail(400, 'bad_request');
  if ((data.length / 4) * 3 > MAX[kind] + 2) return fail(413, 'too_big');
  return answer(
    await call(env, 'save_backup', {
      p_user: user,
      p_repo: repo,
      p_kind: kind,
      p_base: base,
      p_device: device,
      p_data: await seal(env.BACKUP_KEY, user, `${repo}:${kind}`, data),
      p_limit: MAX_USER,
      p_name: name ? await seal(env.BACKUP_KEY, user, `${repo}:name`, Buffer.from(name).toString('base64')) : null,
    }),
  );
}

// 저장해 둔 프로젝트 모두. name은 GitHub 레포가 없는 것에만 있다
async function listProjects(env: Env, user: number) {
  const rows: { repo: number; updated: string; name: string | null }[] = await call(env, 'list_projects', { p_user: user });
  const projects = rows.map(async ({ repo, updated, name }) => ({
    repo,
    updatedAt: updated,
    name: name && Buffer.from(await open(env.BACKUP_KEY, user, `${repo}:name`, name), 'base64').toString('utf8'),
  }));
  return Response.json({ projects: await Promise.all(projects) });
}

// POST /session                 GitHub 토큰을 전용 토큰으로 바꾼다
// GET /repos                     저장해 둔 프로젝트
// GET /repos/번호                저장된 것의 버전과 시각
// GET, PUT, DELETE /repos/번호/code 또는 env
async function route(request: Request, env: Env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^(\/functions\/v1)?\/backup/, '');
  if (path === '/session' && request.method === 'POST') return startSession(request, env);

  const match = /^\/repos(?:\/(\d{1,15})(?:\/(code|env))?)?$/.exec(path);
  if (!match) return fail(404, 'not_found');
  const session = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  const verified = await verify(env.SESSION_SECRET, session);
  if (!verified) return fail(401, 'session');
  const user = Number(verified);
  if (!match[1]) return request.method === 'GET' ? listProjects(env, user) : fail(405, 'bad_request');
  const repo = Number(match[1]);
  const kind = match[2] as 'code' | 'env' | undefined;

  if (!kind) {
    if (request.method !== 'GET') return fail(405, 'bad_request');
    return Response.json({ items: await call(env, 'list_backups', { p_user: user, p_repo: repo }) });
  }
  if (request.method === 'GET') {
    const found = await call(env, 'load_backup', { p_user: user, p_repo: repo, p_kind: kind });
    if (!found) return fail(404, 'not_found');
    return Response.json({ ...found, data: await open(env.BACKUP_KEY, user, `${repo}:${kind}`, found.data) });
  }
  if (request.method === 'PUT') return save(request, env, user, repo, kind);
  if (request.method === 'DELETE') {
    const base = Number(url.searchParams.get('base') ?? NaN);
    if (!isVersion(base)) return fail(400, 'bad_request');
    return answer(
      await call(env, 'delete_backup', { p_user: user, p_repo: repo, p_kind: kind, p_base: base }),
    );
  }
  return fail(405, 'bad_request');
}

export async function handle(request: Request, env: Env) {
  if (!env.SESSION_SECRET || !/^[0-9a-f]{64}$/.test(env.BACKUP_KEY)) return fail(503, 'closed');
  try {
    return await route(request, env);
  } catch {
    return fail(502, 'failed');
  }
}

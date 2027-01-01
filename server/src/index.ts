import { type EditRequest, FREE_CONTEXT, MAX_REQUEST } from '../../src/ai/prompt';
import type { Quota } from './quota';
import { issue, verify } from './session';

export { Quota } from './quota';

export type Env = {
  QUOTA: DurableObjectNamespace<Quota>;
  NVIDIA_API_KEY: string;
  TESTERS: string; // 쓸 수 있는 GitHub 사용자 번호. 쉼표로 나눈다
  SESSION_SECRET: string;
  // 시험할 때만 넣는다
  NIM_URL?: string;
  GITHUB_URL?: string;
};

const MAX_BODY = 200_000;

// NVIDIA 무료 약관은 내부 시험만 허용한다. 정한 사람만 쓰게 하고, 비어 있으면 모두 막는다
const isTester = (env: Env, user: string) =>
  (env.TESTERS ?? '').split(',').some((id) => id.trim() === user);

const STATUS = { user_limit: 429, daily_limit: 429, busy: 503, failed: 502 };

const fail = (status: number, error: string) => Response.json({ error }, { status });

async function readJson(request: Request): Promise<any> {
  const text = await request.text();
  if (text.length > MAX_BODY) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

// GitHub 토큰은 누구인지 확인하는 데만 쓰고 저장하거나 기록하지 않는다
async function startSession(request: Request, env: Env) {
  const token = (await readJson(request))?.token;
  if (typeof token !== 'string' || !/^[\w-]{20,255}$/.test(token)) return fail(400, 'bad_request');
  const response = await fetch(`${env.GITHUB_URL ?? 'https://api.github.com'}/user`, {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'relay',
    },
  });
  if (response.status === 401) return fail(401, 'github');
  if (!response.ok) return fail(502, 'failed');
  const { id } = await response.json<{ id: number }>();
  if (!Number.isSafeInteger(id)) return fail(502, 'failed');
  if (!isTester(env, String(id))) return fail(403, 'closed');
  return Response.json({ session: await issue(env.SESSION_SECRET, id) });
}

function editOf(data: any): EditRequest | null {
  const { path, before, target, after, picked, request } = data ?? {};
  const all = [path, before, target, after, picked, request];
  if (!all.every((value) => typeof value === 'string') || !request.trim()) return null;
  if (request.length > MAX_REQUEST || path.length > 1_000 || picked.length > target.length) return null;
  if (before.length + target.length + after.length > FREE_CONTEXT) return null;
  return { path, before, target, after, picked, request };
}

async function runEdit(request: Request, env: Env) {
  const session = request.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  const user = await verify(env.SESSION_SECRET, session);
  if (!user) return fail(401, 'session');
  if (!isTester(env, String(user))) return fail(403, 'closed');
  const edit = editOf(await readJson(request));
  if (!edit) return fail(400, 'bad_request');

  const outcome = await env.QUOTA.get(env.QUOTA.idFromName('all')).edit(user, edit);
  return 'error' in outcome
    ? fail(STATUS[outcome.error], outcome.error)
    : Response.json(outcome.result);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (request.method !== 'POST') return fail(404, 'not_found');
    try {
      if (pathname === '/session') return await startSession(request, env);
      if (pathname === '/edit') return await runEdit(request, env);
    } catch {
      return fail(502, 'failed');
    }
    return fail(404, 'not_found');
  },
} satisfies ExportedHandler<Env>;

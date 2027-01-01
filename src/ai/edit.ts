import { RELAY_URL } from '../config';
import { bodyOf } from '../editor';
import { fileName } from '../files';
import { type Selection, selectedText } from '../selection';
import { AnswerError, type EditRequest, type EditResult, FREE_CONTEXT } from './prompt';
import { type ProviderId, providerOf } from './providers';
import { type Choice, loadKey, loadSession, saveSession } from './settings';

export type Reason =
  | 'key' // 키가 틀렸거나 지워짐
  | 'credit' // 내 키의 한도나 잔액이 다 됨
  | 'limit' // 무료 한도를 다 씀
  | 'busy'
  | 'closed' // 무료 AI를 쓸 수 없는 계정
  | 'login'
  | 'too_long'
  | 'failed';

export class AIError extends Error {
  constructor(readonly reason: Reason) {
    super(reason);
  }
}

const TIMEOUT = 120_000;
const OWN_CONTEXT = 200_000;

// 비밀번호나 키가 들어 있을 파일은 AI에 보내지 않는다
export const isSecret = (path: string) =>
  /^\.env(\..+)?$|\.(pem|key|p8|p12|pfx|jks|keystore)$|^id_(rsa|dsa|ecdsa|ed25519)$|^\.(npmrc|netrc)$/i.test(
    fileName(path),
  ) && !/\.(example|sample|template)$/i.test(path);

// 고른 줄과 그 주변을 limit 글자 안에서 담는다. 위아래를 번갈아 늘린다
export function requestOf(
  path: string,
  lines: string[],
  selection: Selection,
  request: string,
  limit: number,
): EditRequest {
  const text = lines.map(bodyOf);
  const { from, to } = selection;
  const target = text.slice(from.line, to.line + 1).join('\n');
  let left = limit - target.length - 2;
  if (left < 0) throw new AIError('too_long');
  let first = from.line;
  let last = to.line;
  const fits = (line?: string) => line !== undefined && line.length + 1 <= left;
  for (let more = true; more; ) {
    more = false;
    if (fits(text[first - 1])) {
      left -= text[--first].length + 1;
      more = true;
    }
    if (fits(text[last + 1])) {
      left -= text[++last].length + 1;
      more = true;
    }
  }
  return {
    path,
    before: text.slice(first, from.line).join('\n'),
    target,
    after: text.slice(to.line + 1, last + 1).join('\n'),
    picked: selectedText(lines, selection),
    request,
  };
}

// 답을 고른 줄 자리에 넣을 줄들로 바꾼다. 줄 끝(\r)은 원래 파일을 따른다
export function replacementOf(lines: string[], { from, to }: Selection, code: string) {
  const old = lines.slice(from.line, to.line + 1);
  let bodies = code.replace(/\r\n?/g, '\n').split('\n');
  if (bodies.length > 1 && bodies[bodies.length - 1] === '' && bodyOf(old[old.length - 1]) !== '') {
    bodies = bodies.slice(0, -1);
  }
  if (code === '') return [];
  const last = old[old.length - 1].endsWith('\r') ? '\r' : '';
  const inner = lines[0].endsWith('\r') ? '\r' : '';
  return bodies.map((body, index) => body + (index === bodies.length - 1 ? last : inner));
}

type Call = { url: string; headers?: Record<string, string>; body?: object };

async function send({ url, headers, body }: Call, signal?: AbortSignal) {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { ...headers, ...(body && { 'Content-Type': 'application/json' }) },
    body: body && JSON.stringify(body),
    signal,
  });
  return { status: response.status, data: await response.json().catch(() => null) };
}

// 키를 저장하기 전에 쓸 수 있는지 확인한다. 권한이 좁은 키는 목록을 못 볼 수 있어서 통과시킨다
export async function checkKey(id: ProviderId, key: string) {
  const { status } = await send(providerOf(id).check(key));
  if (status === 401 || (id === 'gemini' && (status === 400 || status === 403))) {
    throw new AIError('key');
  }
  if (status !== 200 && status !== 403) throw new AIError('failed');
}

async function editWithKey(id: ProviderId, edit: EditRequest, signal: AbortSignal) {
  const key = await loadKey(id);
  if (!key) throw new AIError('key');
  const provider = providerOf(id);
  const { status, data } = await send(provider.edit(key, edit), signal);
  if (status === 200) return provider.result(data);
  if (status === 401 || (id === 'gemini' && isBadGeminiKey(data))) throw new AIError('key');
  if (status === 402 || status === 429) throw new AIError('credit');
  if (status >= 500) throw new AIError('busy');
  // Claude는 잔액이 없을 때 400으로 답하기도 한다
  if (data?.error?.type === 'billing_error' || /credit balance/i.test(data?.error?.message ?? '')) {
    throw new AIError('credit');
  }
  throw new AIError('failed');
}

const isBadGeminiKey = (data: any) =>
  (data?.error?.details ?? []).some((item: any) => item.reason === 'API_KEY_INVALID');

// GitHub 토큰은 서버가 누구인지 확인할 때만 보낸다. 그 뒤로는 서버가 준 전용 토큰을 쓴다
async function startSession(token: string, signal: AbortSignal) {
  const { status, data } = await send({ url: `${RELAY_URL}/session`, body: { token } }, signal);
  if (status === 401) throw new AIError('login');
  if (status === 403) throw new AIError('closed');
  if (status !== 200) throw new AIError('busy');
  await saveSession(data.session);
  return data.session as string;
}

async function editFree(token: string, edit: EditRequest, signal: AbortSignal): Promise<EditResult> {
  const saved = await loadSession();
  const run = (session: string) =>
    send({ url: `${RELAY_URL}/edit`, headers: { Authorization: `Bearer ${session}` }, body: edit }, signal);
  let answer = await run(saved ?? (await startSession(token, signal)));
  if (answer.status === 401) answer = await run(await startSession(token, signal));
  if (answer.status === 200) return answer.data;
  if (answer.status === 429) throw new AIError('limit');
  if (answer.status === 403) throw new AIError('closed');
  throw new AIError(answer.status === 503 ? 'busy' : 'failed');
}

export async function askEdit(
  choice: Choice,
  token: string,
  file: { path: string; lines: string[]; selection: Selection; request: string },
  signal: AbortSignal,
): Promise<EditResult> {
  const limit = choice === 'free' ? FREE_CONTEXT : OWN_CONTEXT;
  const edit = requestOf(file.path, file.lines, file.selection, file.request, limit);
  const stop = new AbortController();
  const abort = () => stop.abort();
  const timer = setTimeout(abort, TIMEOUT);
  signal.addEventListener('abort', abort);
  try {
    return choice === 'free'
      ? await editFree(token, edit, stop.signal)
      : await editWithKey(choice, edit, stop.signal);
  } catch (error) {
    if (error instanceof AnswerError) throw new AIError('failed');
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abort);
  }
}

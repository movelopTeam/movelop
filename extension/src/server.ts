import type { Device, Kind } from '../../src/handoff/format.ts';

export type Reason =
  | 'login' // GitHub에 로그인해야 한다
  | 'closed' // 아직 쓸 수 없는 계정
  | 'conflict'
  | 'full'
  | 'too_big'
  | 'offline'
  | 'failed';

export class ServerError extends Error {
  readonly reason: Reason;
  constructor(reason: Reason) {
    super(reason);
    this.reason = reason;
  }
}

export type Item = { kind: Kind; version: number; device: Device; updatedAt: string };

const REASONS: Record<string, Reason> = {
  session: 'login', github: 'login', closed: 'closed', app: 'closed', conflict: 'conflict', full: 'full', too_big: 'too_big',
};

export class Server {
  readonly url: string;
  private session: (fresh: boolean) => Promise<string>;
  constructor(url: string, session: (fresh: boolean) => Promise<string>) {
    this.url = url;
    this.session = session;
  }

  private async call(method: string, path: string, body?: object) {
    const attempt = async (fresh: boolean) =>
      send(this.url + path, method, { Authorization: `Bearer ${await this.session(fresh)}` }, body);
    try {
      return await attempt(false);
    } catch (error) {
      // 전용 토큰은 30일이 지나면 다시 받는다
      if (error instanceof ServerError && error.reason === 'login') return attempt(true);
      throw error;
    }
  }

  async list(repo: number): Promise<Item[]> {
    return (await this.call('GET', `/repos/${repo}`)).items;
  }

  load = (repo: number, kind: Kind): Promise<Item & { data: string }> =>
    this.call('GET', `/repos/${repo}/${kind}`);

  async save(repo: number, kind: Kind, base: number, data: Buffer, name?: string) {
    const body = { base, device: 'laptop', data: data.toString('base64'), name };
    return (await this.call('PUT', `/repos/${repo}/${kind}`, body)).version as number;
  }

  remove = (repo: number, kind: Kind, base: number) =>
    this.call('DELETE', `/repos/${repo}/${kind}?base=${base}`);
}

async function send(url: string, method: string, headers: Record<string, string>, body?: object) {
  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new ServerError('offline');
  }
  const data: any = await response.json().catch(() => null);
  if (!response.ok || !data) throw new ServerError(REASONS[data?.error] ?? 'failed');
  return data;
}

// GitHub 토큰은 여기서 한 번만 보내고, 그 뒤로는 받은 전용 토큰을 쓴다
export const startSession = async (url: string, token: string): Promise<string> =>
  (await send(`${url}/session`, 'POST', {}, { token })).session;

import { DurableObject } from 'cloudflare:workers';
import { AnswerError, type Answers, type Ask, type Kind } from '../../src/ai/prompt';
import type { Env } from './index';
import { nimBody, nimResult, nimUrl } from './nim';

// 임시: 혼자 시험하는 동안만 NVIDIA NIM을 쓴다. 앞의 모델이 막히면 다음 것을 쓴다
const MODELS = ['z-ai/glm-5.3-flash', 'qwen/qwen4-35b-a3b'];
const PER_USER = 100;
const PICKS = 200; // 파일 고르기는 수정 한 번의 준비라 횟수에 넣지 않고 따로 막는다
const TIMEOUT = 90_000;

export type Outcome =
  | { result: Answers[Kind] }
  | { error: 'user_limit' | 'daily_limit' | 'busy' | 'failed' };

// 한국 시간 오전 9시에 초기화된다
const today = () => new Date().toISOString().slice(0, 10);

// 하나만 만들어 모든 요청이 거쳐 간다. 횟수만 저장하고 코드는 저장하지 않는다
export class Quota extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS uses (day TEXT, name TEXT, count INTEGER, PRIMARY KEY (day, name))',
    );
  }

  private used(day: string, name: string) {
    const sql = 'SELECT count FROM uses WHERE day = ? AND name = ?';
    return Number(this.ctx.storage.sql.exec(sql, day, name).toArray()[0]?.count ?? 0);
  }

  private add(day: string, name: string, count: number) {
    this.ctx.storage.sql.exec(
      `INSERT INTO uses VALUES (?1, ?2, ?3)
       ON CONFLICT (day, name) DO UPDATE SET count = count + ?3`,
      day,
      name,
      count,
    );
  }

  async run(userId: string, ask: Ask): Promise<Outcome> {
    const day = today();
    const user = `user:${userId}`;
    this.ctx.storage.sql.exec('DELETE FROM uses WHERE day < ?', day);
    if (this.used(day, user) >= PER_USER) return { error: 'user_limit' };

    const picks = `pick:${userId}`;
    if (ask.kind === 'pick' && this.used(day, picks) >= PICKS) return { error: 'user_limit' };

    const name = ask.kind === 'pick' ? picks : user;
    this.add(day, name, 1); // 동시에 여러 번 보내도 넘지 않게 먼저 센다
    const outcome = await this.ask(ask).catch((): Outcome => ({ error: 'failed' }));
    if ('error' in outcome) this.add(day, name, -1); // 답을 못 받았으면 돌려준다
    return outcome;
  }

  private async ask(ask: Ask): Promise<Outcome> {
    let error: 'busy' | 'failed' = 'failed';
    for (const model of MODELS) {
      const response = await fetch(nimUrl(this.env.NIM_URL), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.env.NVIDIA_API_KEY}`,
        },
        body: JSON.stringify(nimBody(model, ask)),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (response.ok) {
        try {
          return { result: nimResult(ask, await response.json()) };
        } catch (reason) {
          if (!(reason instanceof AnswerError)) throw reason;
          error = 'failed'; // 읽을 수 없는 답이면 다음 모델에 다시 묻는다
          continue;
        }
      }
      await response.body?.cancel();
      if (response.status === 402) return { error: 'daily_limit' }; // 체험 크레딧을 다 씀
      if (response.status === 429 || response.status >= 500) {
        error = 'busy';
      } else {
        console.error(`nim ${model} ${response.status}`); // 키가 틀렸거나 모델이 없어졌을 때. 내용은 남기지 않는다
        if (response.status !== 404 && response.status !== 410) return { error: 'failed' };
      }
    }
    return { error };
  }
}

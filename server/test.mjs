// 가짜 GitHub와 NIM을 띄우고 서버를 통째로 시험한다. 실제 한도는 쓰지 않는다
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const calls = [];
let nim = () => answer({ code: 'const a = 2;', summary: '값을 2로 바꿨어요.' });
const say = (content, finish_reason = 'stop') => [200, { choices: [{ finish_reason, message: { content } }] }];
const typed = (result) => ({ type: 'edit', answer: '', ...result });
const answer = (result) => say(JSON.stringify('paths' in result ? result : typed(result)));
const users = { ['a'.repeat(40)]: 1, ['b'.repeat(40)]: 2, ['c'.repeat(40)]: 3 };

const mock = createServer(async (request, response) => {
  let body = '';
  for await (const chunk of request) body += chunk;
  let reply;
  if (request.url === '/user') {
    const id = users[request.headers.authorization?.slice(7)];
    reply = id ? [200, { id }] : [401, {}];
  } else {
    const data = JSON.parse(body);
    calls.push({ url: request.url, model: data.model, key: request.headers.authorization, body: data });
    reply = nim(data.model);
  }
  response.writeHead(reply[0], { 'Content-Type': 'application/json' }).end(JSON.stringify(reply[1]));
}).listen(8799, '127.0.0.1');

const PORT = 8798;
const vars = {
  NVIDIA_API_KEY: 'test-key',
  TESTERS: '1, 2',
  SESSION_SECRET: 'test-secret',
  NIM_URL: 'http://127.0.0.1:8799',
  GITHUB_URL: 'http://127.0.0.1:8799',
};
const state = mkdtempSync(join(tmpdir(), 'relay-'));
const worker = spawn(
  'node_modules/.bin/wrangler',
  ['dev', '--port', PORT, '--persist-to', state, ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`])],
  { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
);
let log = '';
worker.stdout.on('data', (data) => (log += data));
worker.stderr.on('data', (data) => (log += data));

const post = async (path, body, session) => {
  const response = await fetch(`http://127.0.0.1:${PORT}${path}`, {
    method: 'POST',
    headers: session ? { Authorization: `Bearer ${session}` } : {},
    body: JSON.stringify(body),
  });
  return [response.status, await response.json()];
};
const login = async (letter) => (await post('/session', { token: letter.repeat(40) }))[1].session;
const edit = {
  kind: 'edit', path: 'a.ts', before: '', target: 'const a = 1;', after: '', picked: '1', request: '2로 바꿔줘',
};

try {
  for (let i = 0; i < 60; i++) {
    if (await fetch(`http://127.0.0.1:${PORT}/`).catch(() => null)) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  assert.equal((await post('/session', { token: 'x'.repeat(40) }))[0], 401);
  assert.equal((await post('/session', { token: 'short' }))[0], 400);
  const a = await login('a');
  assert.deepEqual(await post('/session', { token: 'c'.repeat(40) }), [403, { error: 'closed' }]); // 시험하는 사람이 아님
  assert.match(a, /^1\.\d+\.[0-9a-f]{64}$/);

  assert.equal((await post('/edit', edit))[0], 401);
  assert.equal((await post('/edit', edit, a.replace(/^1/, '2')))[0], 401); // 남의 번호로 바꾼 토큰
  assert.equal((await post('/edit', { ...edit, request: ' ' }, a))[0], 400);
  assert.equal((await post('/edit', { ...edit, before: 'x'.repeat(30_000) }, a))[0], 400);

  assert.deepEqual(await post('/edit', edit, a), [200, typed({ code: 'const a = 2;', summary: '값을 2로 바꿨어요.' })]);
  assert.equal(calls[0].url, '/v1/chat/completions');
  assert.equal(calls[0].model, 'z-ai/glm-5.3-flash');
  assert.equal(calls[0].key, 'Bearer test-key');
  assert.match(calls[0].body.messages[1].content, /2로 바꿔줘/);

  // 답을 못 받으면 횟수를 쓰지 않는다
  for (const reply of [say('{"code":"', 'length'), say('{"code": 못 해요}'), [401, {}]]) {
    nim = () => reply;
    assert.equal((await post('/edit', edit, a))[0], 502);
  }
  nim = () => [429, {}];
  assert.deepEqual(await post('/edit', edit, a), [503, { error: 'busy' }]);

  // 동시에 보내도 하루 100번까지만
  nim = () => answer({ code: '', summary: '' });
  const many = await Promise.all(Array.from({ length: 102 }, () => post('/edit', edit, a)));
  assert.equal(many.filter(([status]) => status === 200).length, 99);
  assert.deepEqual(many.find(([status]) => status !== 200), [429, { error: 'user_limit' }]);

  // 앞의 모델이 막히거나 없어지면 다음 모델로 넘어간다
  const b = await login('b');
  for (const status of [429, 500, 410]) {
    nim = (model) => (model.startsWith('z-ai') ? [status, {}] : answer({ code: 'x', summary: 'y' }));
    assert.equal((await post('/edit', edit, b))[0], 200);
    assert.equal(calls.at(-1).model, 'qwen/qwen4-35b-a3b');
  }

  // 생각한 내용이나 코드 표시가 붙어도 읽는다
  nim = () => say('<think>음 {"code"</think>\n```json\n{"type":"edit","answer":"","code":"x","summary":"y"}\n```');
  assert.deepEqual(await post('/edit', edit, b), [200, typed({ code: 'x', summary: 'y' })]);

  // 여러 파일 고치기. 고르기는 수정 횟수에 넣지 않는다
  const pick = { kind: 'pick', paths: 'a.ts 12', open: '', talk: [], request: '고쳐줘' };
  const files = { kind: 'files', files: [{ path: 'a.ts', text: 'const a = 1;' }], creates: true, talk: [], request: '고쳐줘' };
  const changed = { edits: [{ path: 'a.ts', find: '1', replace: '2' }], summary: '바꿨어요.' };
  nim = () => answer({ paths: ['a.ts'] });
  for (let i = 0; i < 8; i++) assert.deepEqual(await post('/edit', pick, b), [200, { paths: ['a.ts'] }]);
  nim = () => answer(changed);
  assert.deepEqual(await post('/edit', files, b), [200, typed(changed)]);
  assert.match(calls.at(-1).body.messages[1].content, /<file path="a.ts">/);
  nim = () => answer({ edits: [{ path: 'a.ts' }], summary: '' });
  assert.equal((await post('/edit', files, b))[0], 502);

  // 질문에는 답만 하고, 앞선 대화도 함께 보낸다
  const told = { type: 'answer', answer: 'a.ts에 있어요.', edits: [], summary: '' };
  nim = () => answer(told);
  const talk = [{ question: '뭐 하는 파일이야?', answer: '값을 정해요.' }];
  assert.deepEqual(await post('/edit', { ...files, talk, request: '어디 있어?' }, b), [200, told]);
  assert.match(calls.at(-1).body.messages[1].content, /<question>뭐 하는 파일이야\?<\/question>/);
  // 형식을 잊고 글로만 답해도 답으로 받는다
  nim = () => say('a.ts에 `a`가 있어요.');
  assert.equal((await post('/edit', files, b))[1].answer, 'a.ts에 `a`가 있어요.');
  for (const wrong of [{ ...told, answer: ' ' }, { ...told, type: 'chat' }]) {
    nim = () => answer(wrong);
    assert.equal((await post('/edit', files, b))[0], 502);
  }
  for (const bad of [
    { ...files, talk: Array(7).fill(talk[0]) },
    { ...files, talk: [{ question: 'a', answer: 'x'.repeat(4_001) }] },
    { ...pick, talk: 'a' },
    { ...edit, kind: 'other' },
    { ...pick, paths: 'x'.repeat(60_001) },
    { ...files, files: [{ path: 'a.ts', text: 'x'.repeat(40_000) }, { path: 'b.ts', text: 'x'.repeat(40_000) }] },
    { ...files, files: Array(13).fill({ path: 'a.ts', text: '' }) },
    { ...files, files: [{ path: 'a.ts' }] },
  ]) assert.equal((await post('/edit', bad, b))[0], 400);

  // 체험 크레딧을 다 쓰면 한도로 알린다
  nim = () => [402, {}];
  assert.deepEqual(await post('/edit', edit, b), [429, { error: 'daily_limit' }]);

  assert.ok(!/const a|바꿔줘|aaaaaaaa/.test(log)); // 기록에 코드나 토큰이 없다
  console.log('모두 통과');
} catch (error) {
  console.error(error, log.slice(-3000));
  process.exitCode = 1;
} finally {
  worker.kill();
  mock.close();
}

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
const answer = (result) => say(JSON.stringify(result));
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
  path: 'a.ts', before: '', target: 'const a = 1;', after: '', picked: '1', request: '2로 바꿔줘',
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

  assert.deepEqual(await post('/edit', edit, a), [200, { code: 'const a = 2;', summary: '값을 2로 바꿨어요.' }]);
  assert.equal(calls[0].url, '/v1/chat/completions');
  assert.equal(calls[0].model, 'z-ai/glm-5.3-flash');
  assert.equal(calls[0].key, 'Bearer test-key');
  assert.match(calls[0].body.messages[1].content, /2로 바꿔줘/);

  // 답을 못 받으면 횟수를 쓰지 않는다
  for (const reply of [say('{"code":"', 'length'), say('못 해요'), [401, {}]]) {
    nim = () => reply;
    assert.equal((await post('/edit', edit, a))[0], 502);
  }
  nim = () => [429, {}];
  assert.deepEqual(await post('/edit', edit, a), [503, { error: 'busy' }]);

  // 동시에 보내도 하루 10번까지만
  nim = () => answer({ code: '', summary: '' });
  const many = await Promise.all(Array.from({ length: 12 }, () => post('/edit', edit, a)));
  assert.equal(many.filter(([status]) => status === 200).length, 9);
  assert.deepEqual(many.find(([status]) => status !== 200), [429, { error: 'user_limit' }]);

  // 앞의 모델이 막히거나 없어지면 다음 모델로 넘어간다
  const b = await login('b');
  for (const status of [429, 500, 410]) {
    nim = (model) => (model.startsWith('z-ai') ? [status, {}] : answer({ code: 'x', summary: 'y' }));
    assert.equal((await post('/edit', edit, b))[0], 200);
    assert.equal(calls.at(-1).model, 'qwen/qwen4-35b-a3b');
  }

  // 생각한 내용이나 코드 표시가 붙어도 읽는다
  nim = () => say('<think>음 {"code"</think>\n```json\n{"code":"x","summary":"y"}\n```');
  assert.deepEqual(await post('/edit', edit, b), [200, { code: 'x', summary: 'y' }]);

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

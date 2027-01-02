import assert from 'node:assert/strict';
import { issue } from './functions/backup/session.ts';
import { start, USERS } from './fake.ts';

const { db, env, url, stop } = await start();
const [A, B, C, E] = Object.keys(USERS);
const text = (value: string) => Buffer.from(value).toString('base64');

async function call(method: string, path: string, session = '', body?: object) {
  const response = await fetch(url + path, {
    method,
    headers: { Authorization: `Bearer ${session}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  return [response.status, await response.json()] as [number, any];
}
const put = (path: string, session: string, body: object) =>
  call('PUT', path, session, { base: 0, device: 'laptop', data: text('x'), ...body });

// 로그인
const a = (await call('POST', '/session', '', { token: A }))[1].session;
const b = (await call('POST', '/session', '', { token: B }))[1].session;
assert.match(a, /^1\./);
assert.deepEqual(await call('POST', '/session', '', { token: C }), [403, { error: 'closed' }]);
assert.deepEqual(await call('POST', '/session', '', { token: 'd'.repeat(40) }), [401, { error: 'github' }]);
assert.deepEqual(await call('POST', '/session', '', { token: E }), [403, { error: 'app' }]);
assert.equal((await call('POST', '/session', '', { token: 1 }))[0], 400);
assert.equal((await call('GET', '/repos/77'))[0], 401);
assert.equal((await call('GET', '/repos/77', a.replace(/^1/, '2')))[0], 401);
assert.equal((await call('GET', '/repos/77', await issue(env.SESSION_SECRET, 1, 0)))[0], 401);

// 저장하고 읽기. 길어도 줄바꿈이 섞이지 않는다
const long = text('가나다'.repeat(500));
const [saved, { version }] = await put('/repos/77/env', a, { data: long });
assert.equal(saved, 200);
const [, found] = await call('GET', '/repos/77/env', a);
assert.equal(found.data, long);
assert.equal(found.version, version);
assert.equal(found.device, 'laptop');
const [, list] = await call('GET', '/repos/77', a);
assert.deepEqual(list.items.map((item: any) => [item.kind, item.version, 'data' in item]), [['env', version, false]]);

// 남의 것은 보이지 않는다
assert.deepEqual(await call('GET', '/repos/77', b), [200, { items: [] }]);
assert.equal((await call('GET', '/repos/77/env', b))[0], 404);

// 그 사이 다른 기기가 저장했으면 덮어쓰지 않는다
const [, next] = await put('/repos/77/env', a, { base: version, device: 'phone', data: text('phone') });
assert.ok(next.version > version);
assert.deepEqual(await put('/repos/77/env', a, { base: version }), [409, { error: 'conflict', version: next.version }]);
assert.deepEqual(await put('/repos/77/env', a, {}), [409, { error: 'conflict', version: next.version }]);
assert.equal((await call('GET', '/repos/77/env', a))[1].data, text('phone'));
const race = await Promise.all([1, 2, 3].map((n) => put('/repos/77/env', a, { base: next.version, data: text(`r${n}`) })));
assert.deepEqual(race.map(([status]) => status).sort(), [200, 409, 409]);

// 지우기. 지웠다 다시 저장해도 예전 버전과 겹치지 않는다
const now = race.find(([status]) => status === 200)![1].version;
assert.equal((await call('DELETE', `/repos/77/env?base=${version}`, a))[0], 409);
assert.equal((await call('DELETE', '/repos/77/env', a))[0], 400);
assert.equal((await call('DELETE', `/repos/77/env?base=${now}`, a))[0], 200);
assert.equal((await call('DELETE', `/repos/77/env?base=${now}`, a))[0], 200);
const [, again] = await put('/repos/77/env', a, {});
assert.ok(again.version > now);

// 표에는 암호문만 있고, 다른 사용자나 레포 자리로 옮기면 풀리지 않는다
await put('/repos/5/code', b, {});
await put('/repos/88/env', a, { data: text('SECRET=plain') });
const { rows } = await db.query<any>(`select encode(data, 'escape') as data from public.backups`);
assert.ok(rows.length && rows.every(({ data }) => !data.includes('plain') && !data.includes('SECRET')));
assert.equal((await call('GET', '/repos/88/env', a))[1].data, text('SECRET=plain'));
for (const change of ['user_id = 2', 'repo_id = 89', "kind = 'code'"]) {
  await db.exec(`begin; update public.backups set ${change} where user_id = 1 and repo_id = 88;`);
  const [user, repo, kind] = [change.startsWith('user') ? b : a, change.startsWith('repo') ? 89 : 88, change.startsWith('kind') ? 'code' : 'env'];
  assert.deepEqual(await call('GET', `/repos/${repo}/${kind}`, user), [502, { error: 'failed' }]);
  await db.exec('rollback;');
}
await call('DELETE', `/repos/88/env?base=${(await call('GET', '/repos/88', a))[1].items[0].version}`, a);

// 레포가 없는 프로젝트는 이름도 잠가서 둔다. 폰이 이름 없이 저장해도 이름은 남는다
const local = 100_000_000_000_001;
const [, made] = await put(`/repos/${local}/env`, a, { name: '새 폴더' });
await put(`/repos/${local}/env`, a, { base: made.version, device: 'phone' });
const [, { projects }] = await call('GET', '/repos', a);
assert.deepEqual(projects.map(({ repo, name }: any) => [repo, name]).slice(0, 2), [[local, '새 폴더'], [77, null]]);
assert.deepEqual((await call('GET', '/repos', b))[1].projects.map(({ repo }: any) => repo), [5]);
assert.equal((await call('GET', '/repos'))[0], 401);
assert.equal((await put(`/repos/${local}/env`, a, { name: 'x'.repeat(101) }))[0], 400);
assert.ok(!JSON.stringify((await db.query('select name from public.backups')).rows).includes('새 폴더'));

// 잘못된 요청과 한도
for (const bad of [{ base: -1 }, { base: '0' }, { device: 'x' }, { data: '' }, { data: 'a*==' }])
  assert.equal((await put('/repos/9/env', a, bad))[0], 400, JSON.stringify(bad));
assert.equal((await put('/repos/9/other', a, {}))[0], 404);
assert.deepEqual(await put('/repos/9/env', a, { data: Buffer.alloc(256_010).toString('base64') }), [413, { error: 'too_big' }]);
const big = Buffer.alloc(4_000_000).toString('base64');
for (let repo = 100; repo < 107; repo++) assert.equal((await put(`/repos/${repo}/code`, a, { data: big }))[0], 200);
assert.deepEqual(await put('/repos/107/code', a, { data: big }), [413, { error: 'full' }]);

// 함수를 거치지 않으면 아무것도 읽을 수 없다
for (const role of ['anon', 'authenticated']) {
  await db.exec(`reset role; set role ${role};`);
  await assert.rejects(db.query('select * from public.backups'), /permission denied/);
  await assert.rejects(db.query('select public.load_backup(2, 5, $1)', ['code']), /permission denied/);
}

await stop();
console.log('통과');

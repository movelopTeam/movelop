// 진짜 git 폴더와 진짜 SQL로 저장부터 폰이 읽는 것까지 시험한다. GitHub과 폰은 흉내 낸다
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type EnvFile, isSafePath } from '../src/handoff/format.ts';
import { start, USERS } from '../supabase/fake.ts';
import { collect, envCandidates, repoOf } from './src/git.ts';
import { pack, unpack } from './src/pack.ts';
import { Server, startSession } from './src/server.ts';
import { type Host, type State, Sync } from './src/sync.ts';

const fake = await start();
const temp = mkdtempSync(join(tmpdir(), 'movelop-'));
const root = join(temp, 'work');
const REPO = 77;
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const put = (path: string, text: string | Buffer) => {
  mkdirSync(join(root, path, '..'), { recursive: true });
  writeFileSync(join(root, path), text);
};
const read = (path: string) => readFileSync(join(root, path), 'utf8');

mkdirSync(root);
execFileSync('git', ['init', '-q', '--bare', join(temp, 'origin.git')]);
git('init', '-q', '-b', 'main');
git('remote', 'add', 'origin', join(temp, 'origin.git'));
put('.gitignore', '.env*\n!.env.example\nnode_modules\n');
put('a.ts', 'one\n');
put('지울 것.ts', 'bye\n');
put('.env.example', 'A=\n');
git('add', '.');
git('commit', '-qm', 'first');
// 푸시한 적이 없으면 모든 파일을 넣는다
const whole = (await collect('git', root, true))!;
assert.equal(whole.base, null);
assert.deepEqual(whole.files.map(({ path, status }) => `${status} ${path}`).sort(), ['added .env.example', 'added .gitignore', 'added a.ts', 'added 지울 것.ts'].sort());
git('push', '-qu', 'origin', 'main');
const pushed = git('rev-parse', 'HEAD').trim();

// 바뀐 파일 모으기
assert.equal(await collect('git', root, true), null);
put('a.ts', 'two\n');
git('commit', '-qam', 'local only');
put('새 폴더/한글.ts', '안녕\n');
put('pic.bin', Buffer.from([0, 255, 1]));
put('big.txt', 'x'.repeat(1_000_001));
put('server.pem', 'secret');
put('.env', 'KEY=laptop\n');
put('web/.env.local', 'WEB=1\n');
put('node_modules/x/.env', 'NO=1\n');
rmSync(join(root, '지울 것.ts'));
symlinkSync('/etc/hosts', join(root, 'link.txt'));
const code = (await collect('git', root, true))!;
assert.equal(code.base, pushed);
assert.deepEqual(code.files.map(({ path, status }) => `${status} ${path}`).sort(), [
  'added pic.bin', 'added 새 폴더/한글.ts', 'deleted 지울 것.ts', 'modified a.ts',
].sort());
assert.deepEqual(code.skipped, ['big.txt', 'link.txt', 'server.pem']);
assert.ok(!JSON.stringify(code).includes('laptop'));
assert.deepEqual(await envCandidates('git', root), ['.env', 'web/.env.local']);

// 주소 읽기
for (const [url, name] of [
  ['https://github.com/o/r.git', 'o/r'], ['git@github.com:o/r.js.git', 'o/r.js'], ['ssh://git@github.com/o/r', 'o/r'],
  ['https://x:y@github.com/o/r', 'o/r'], ['https://gitlab.com/o/r', null], ['https://evil.com/github.com/o/r', null], ['https://evil.com@github.com.evil.com/o/r', null],
] as const) {
  git('remote', 'set-url', 'origin', url);
  assert.equal(await repoOf('git', root), name, url);
}
git('remote', 'set-url', 'origin', join(temp, 'origin.git'));

// 레포 밖을 가리키는 경로
for (const bad of ['../.env', '/etc/.env', 'a/../../.env', '.git/.env', '.GIT/x', 'a\\b', '', 'a//b']) assert.ok(!isSafePath(bad), bad);

// 저장하기
const [A] = Object.keys(USERS);
let session = 'expired';
const server = new Server(fake.url, async (fresh) => (fresh ? (session = await startSession(fake.url, A)) : session));
const asked: string[] = [];
let replaced: EnvFile[] = [];
let answers: Record<string, any> = {};
const hostOf = (state: State): Host & { state: State } => {
  const host = {
    state,
    load: () => host.state,
    store: async (next: State) => void (host.state = next),
    askCode: async () => (asked.push('code'), answers.code ?? false),
    onEnvWritten: (before: EnvFile[]) => ((replaced = before), void asked.push('written')),
  };
  return host;
};
const fresh = (): State => ({ on: true, repo: REPO, name: 'o/r', noEnv: ['.env.extra'] });
const host = hostOf(fresh());
const sync = new Sync('git', root, server, host);
const versions = async () => Object.fromEntries((await server.list(REPO)).map(({ kind, version }) => [kind, version]));
const envFiles = async () => (unpack((await server.load(REPO, 'env')).data) as any).files;
// 폰이 저장하는 것
async function phone(files: object[], repo = REPO) {
  const base = (await versions()).env ?? 0;
  const data = pack({ files }).toString('base64');
  const response = await fetch(`${fake.url}/repos/${repo}/env`, {
    method: 'PUT', headers: { Authorization: `Bearer ${session}` },
    body: JSON.stringify({ base, device: 'phone', data }),
  });
  assert.equal(response.status, 200);
}

await sync.run();
assert.notEqual(session, 'expired');
const v1 = await versions();
assert.ok(v1.code && v1.env);
assert.deepEqual(unpack((await server.load(REPO, 'code')).data), code);
assert.deepEqual(await envFiles(), [{ path: '.env', content: 'KEY=laptop\n' }, { path: 'web/.env.local', content: 'WEB=1\n' }]);
// 저장소에는 내용도 파일 이름도 보이지 않는다
const { rows } = await fake.db.query<any>(`select encode(data, 'escape') as data from public.backups`);
assert.ok(rows.every(({ data }) => !/laptop|a\.ts|\.env/.test(data)));

// 바뀐 것이 없으면 다시 올리지 않는다
await Promise.all([sync.run(), sync.run(), sync.run()]);
assert.deepEqual(await versions(), v1);

// 폰에서 고치면 노트북 파일이 바뀐다. 제외한 파일과 레포 밖은 쓰지 않는다
await phone([{ path: '.env', content: 'KEY=phone\n' }, { path: 'web/.env.local', content: 'WEB=1\n' }, { path: '.env.extra', content: 'X' }]);
await sync.run();
assert.equal(read('.env'), 'KEY=phone\n');
assert.ok(!existsSync(join(root, '.env.extra')));
assert.deepEqual(asked.splice(0), ['written']);
const v2 = await versions();
await sync.run();
assert.deepEqual(await versions(), v2);
await phone([{ path: '../.env', content: 'X' }]);
await assert.rejects(sync.run(), /format/);
assert.ok(!existsSync(join(temp, '.env')));

// 양쪽에서 고치면 묻지 않고 더 나중에 고친 쪽을 쓴다
const edited = (path: string, seconds: number) => utimesSync(join(root, path), new Date(), new Date(Date.now() + seconds * 1000));
await phone([{ path: '.env', content: 'KEY=phone2\n' }]);
put('.env', 'KEY=laptop2\n');
edited('.env', 60);
await sync.run();
assert.equal(read('.env'), 'KEY=laptop2\n');
assert.equal((await envFiles())[0].content, 'KEY=laptop2\n');
assert.deepEqual(asked.splice(0), []);
put('.env', 'KEY=laptop3\n');
edited('.env', -60);
edited('web/.env.local', -60);
await phone([{ path: '.env', content: 'KEY=phone3\n' }]);
await sync.run();
assert.equal(read('.env'), 'KEY=phone3\n');
assert.equal(replaced.find(({ path }) => path === '.env')?.content, 'KEY=laptop3\n'); // 되돌릴 수 있게 넘긴다
assert.equal(read('web/.env.local'), 'WEB=1\n');
asked.length = 0;

// 노트북 것이 더 최신이어도 폰에만 있는 파일은 잃지 않는다. 제외하면 백업에서도 빠진다
await phone([{ path: '.env', content: 'KEY=old\n' }, { path: '.env.phone', content: 'P=1\n' }]);
put('.env', 'KEY=new\n');
edited('.env', 60);
await sync.run();
assert.equal(read('.env.phone'), 'P=1\n');
assert.deepEqual((await envFiles()).map(({ path, content }: any) => path + content), ['.envKEY=new\n', '.env.phoneP=1\n', 'web/.env.localWEB=1\n']);
const steady = await versions();
await sync.run();
assert.deepEqual(await versions(), steady);
host.state = { ...host.state, noEnv: ['.env.extra', '.env.phone'] };
await sync.run();
assert.deepEqual((await envFiles()).map(({ path }: any) => path), ['.env', 'web/.env.local']);
edited('.env', -120);
asked.length = 0;

// 폰 것이 더 최신이어도 노트북에만 있는 파일이 백업에서 빠지지 않는다
put('.env', 'KEY=laptop4\n');
edited('.env', -60);
await phone([{ path: '.env', content: 'KEY=phone4\n' }]);
await sync.run();
assert.equal(read('.env'), 'KEY=phone4\n');
assert.deepEqual((await envFiles()).map(({ path }: any) => path), ['.env', 'web/.env.local']);
asked.length = 0;

// 레포 밖을 가리키는 링크로는 읽지도 쓰지도 않는다
const outside = join(temp, 'outside');
writeFileSync(outside, 'safe');
rmSync(join(root, 'web/.env.local'));
symlinkSync(outside, join(root, 'web/.env.local'));
await sync.run();
assert.deepEqual((await envFiles()).map(({ path }: any) => path), ['.env']);
await phone([{ path: 'web/.env.local', content: 'bad' }]);
await sync.run();
assert.equal(readFileSync(outside, 'utf8'), 'safe');
rmSync(join(root, 'web/.env.local'));
asked.length = 0;

// 다른 노트북은 덮어쓰기 전에 묻는다
answers = {};
const second = hostOf({ ...fresh(), noEnv: ['.env', '.env.phone', 'web/.env.local', '.env.extra'] });
const other = new Sync('git', root, server, second);
put('a.ts', 'three\n');
const before = (await versions()).code;
await other.run();
assert.deepEqual(asked.splice(0), ['code']);
assert.equal((await versions()).code, before);

// 푸시하면 저장한 코드를 지운다. 다른 노트북이 저장한 것은 지우지 않는다
await sync.run();
rmSync(join(root, 'link.txt')); rmSync(join(root, 'big.txt')); rmSync(join(root, 'server.pem'));
git('add', '-A');
git('commit', '-qm', 'done');
git('push', '-q');
await other.run();
assert.ok((await versions()).code);
await sync.run();
assert.equal((await versions()).code, undefined);
assert.ok((await versions()).env);

// 두 번째 노트북. 파일이 없으면 묻지 않고 받고, 로그인이 같으면 그대로 이어서 저장한다
put('.env', 'KEY=first\n');
await sync.run();
rmSync(join(root, '.env'));
const third = hostOf(fresh());
const laptop2 = new Sync('git', root, server, third);
await laptop2.run();
assert.equal(read('.env'), 'KEY=first\n');
assert.deepEqual(asked.splice(0), ['written']);

// Git을 쓰지 않는 폴더. 폴더에는 아무것도 만들지 않는다
const plain = join(temp, '새 폴더');
mkdirSync(join(plain, 'node_modules/x'), { recursive: true });
mkdirSync(join(plain, 'build'));
for (const [path, text] of [['main.py', 'print(1)\n'], ['node_modules/x/i.js', ''], ['.env', 'A=1\n'], ['build/out', ''], ['.gitignore', 'build\n']])
  writeFileSync(join(plain, path), text);
const before2 = readdirSync(plain).sort();
const LOCAL = 100_000_000_000_001;
assert.deepEqual(await envCandidates('git', plain), ['.env']);
const fourth = hostOf({ on: true, repo: LOCAL, name: '새 폴더', local: true });
const loose = new Sync('git', plain, server, fourth);
await loose.run();
const got = unpack((await server.load(LOCAL, 'code')).data) as any;
assert.deepEqual([got.base, got.files.map(({ path }: any) => path), got.skipped], [null, ['.gitignore', 'main.py'], ['.env']]);
assert.deepEqual(readdirSync(plain).sort(), before2);
const { projects } = (await (await fetch(`${fake.url}/repos`, { headers: { Authorization: `Bearer ${session}` } })).json()) as any;
assert.equal(projects.find(({ repo }: any) => repo === LOCAL).name, '새 폴더');
const v3 = (await server.list(LOCAL)).map(({ version }) => version);
await loose.run();
assert.deepEqual((await server.list(LOCAL)).map(({ version }) => version), v3);
// git init만 하고 커밋하지 않았을 때와, GitHub이 아닌 곳에 올렸을 때도 모든 파일을 넣는다
execFileSync('git', ['init', '-q'], { cwd: plain });
assert.equal((await collect('git', plain, false))!.files.length, 2);
assert.equal((await collect('git', root, false))!.base, null);

// 끄면 아무것도 하지 않는다
third.state = { ...third.state, on: false };
const off = await versions();
put('.env', 'KEY=off\n');
await laptop2.run();
assert.deepEqual(await versions(), off);

await fake.stop();
await assert.rejects(server.list(REPO), /offline/);
rmSync(temp, { recursive: true });
console.log('통과');

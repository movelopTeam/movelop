import { execFile } from 'node:child_process';
import { lstat, mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Code, type CodeFile, isEnvFile, isSafePath } from '../../src/handoff/format.ts';
import { isSecret } from '../../src/secret.ts';

const MAX_FILE = 1_000_000;
const MAX_FILES = 2_000;

export class TooMany extends Error {}

const run = (git: string, cwd: string, args: string[]) =>
  new Promise<string>((done, fail) =>
    execFile(
      git,
      args,
      // 잠금을 잡지 않아서 사용자가 쓰는 git을 막지 않는다
      { cwd, maxBuffer: 50_000_000, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' } },
      (error, out) => (error ? fail(error) : done(out)),
    ),
  );

const attempt = (git: string, cwd: string, args: string[]) =>
  run(git, cwd, args).then((out) => out.trim(), () => '');

const split = (out: string) => out.split('\0').filter(Boolean);

export const rootOf = (git: string, cwd: string) => attempt(git, cwd, ['rev-parse', '--show-toplevel']);

// Git을 쓰지 않는 폴더는 빈 저장소를 빌려서 읽는다. 폴더에는 아무것도 만들지 않고 .gitignore도 지킨다
let empty: Promise<string> | undefined;
async function placeOf(git: string, root: string) {
  if (await rootOf(git, root)) return [];
  empty ??= mkdtemp(join(tmpdir(), 'movelop-git-')).then(async (folder) => {
    await run(git, folder, ['init', '-q', '--bare']);
    return folder;
  });
  return ['--git-dir', await empty, '--work-tree', root];
}

// github.com에 있는 origin의 "주인/이름"
export async function repoOf(git: string, root: string) {
  const url = await attempt(git, root, ['remote', 'get-url', 'origin']);
  const match = /^(?:https:\/\/(?:[^/@]+@)?|ssh:\/\/git@|git@)github\.com[/:]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i.exec(url);
  return match?.[1] ?? null;
}

// 폰은 GitHub에 있는 커밋만 볼 수 있다. 지금 브랜치가 갈라져 나온, 이미 올라간 커밋을 찾는다
async function baseOf(git: string, root: string, branch: string) {
  for (const remote of [`origin/${branch}`, 'origin/HEAD', 'origin/main', 'origin/master']) {
    const base = await attempt(git, root, ['merge-base', 'HEAD', `refs/remotes/${remote}`]);
    if (base) return base;
  }
  return null;
}

// GitHub에 있는 커밋과 달라진 파일
async function changesOf(git: string, root: string, base: string) {
  const changed = split(await run(git, root, ['diff', '--name-status', '--no-renames', '--no-ext-diff', '--ignore-submodules', '-z', base, '--']));
  const fresh = split(await run(git, root, ['ls-files', '--others', '--exclude-standard', '-z']));
  const status = new Map<string, CodeFile['status']>();
  for (let i = 0; i + 1 < changed.length; i += 2)
    status.set(changed[i + 1], changed[i] === 'A' ? 'added' : changed[i] === 'D' ? 'deleted' : 'modified');
  // 지웠다가 다시 만든 파일은 양쪽에 모두 나온다
  for (const path of fresh) status.set(path, status.has(path) ? 'modified' : 'added');
  return status;
}

// 모든 파일. 처음 만든 폴더에는 .gitignore가 없을 수 있어서 다시 설치할 수 있는 것은 뺀다
async function allOf(git: string, root: string) {
  const skip = ['node_modules/', '.venv/', 'venv/', '__pycache__/', '.DS_Store'].flatMap((name) => ['-x', name]);
  const paths = split(await run(git, root, [...(await placeOf(git, root)), 'ls-files', '--cached', '--others', '--exclude-standard', ...skip, '-z']));
  return new Map<string, CodeFile['status']>(paths.map((path) => [path, 'added']));
}

async function readText(root: string, path: string) {
  const full = join(root, path);
  const info = await lstat(full).catch(() => null);
  if (!info) return 'gone';
  if (!info.isFile() || info.size > MAX_FILE) return 'skip';
  const bytes = await readFile(full);
  const text = bytes.toString('utf8');
  return !bytes.includes(0) && Buffer.from(text).equals(bytes)
    ? { content: text }
    : { content: bytes.toString('base64'), base64: true as const };
}

// 폰으로 넘길 파일. GitHub에 모두 올라가 있으면 null
export async function collect(git: string, root: string, onGitHub: boolean): Promise<Code | null> {
  const branch = await attempt(git, root, ['symbolic-ref', '--short', 'HEAD']);
  const base = onGitHub ? await baseOf(git, root, branch) : null;
  const status = base ? await changesOf(git, root, base) : await allOf(git, root);
  if (status.size > MAX_FILES) throw new TooMany();

  const files: CodeFile[] = [];
  const skipped: string[] = [];
  for (const [path, state] of [...status].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (isSecret(path) || !isSafePath(path)) {
      skipped.push(path);
      continue;
    }
    const read = state === 'deleted' ? 'gone' : await readText(root, path);
    if (read === 'skip') skipped.push(path);
    else if (read === 'gone') {
      if (state !== 'added') files.push({ path, status: 'deleted' });
    } else files.push({ path, status: state as 'added' | 'modified', ...read });
  }
  return files.length ? { branch, base, files, skipped } : null;
}

// 고를 수 있는 .env. Git이 무시하는 것도 찾되 패키지 폴더 안은 뺀다
export async function envCandidates(git: string, root: string) {
  const spec = ['--', ':(glob)**/.env', ':(glob)**/.env.*'];
  const place = await placeOf(git, root);
  const lists = await Promise.all([
    run(git, root, [...place, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', ...spec]),
    run(git, root, [...place, 'ls-files', '-z', '--others', '--exclude-standard', '--cached', ...spec]),
  ]);
  const paths = new Set(lists.flatMap(split));
  return [...paths]
    .filter((path) => isSafePath(path) && isEnvFile(path) && !/(^|\/)(node_modules|vendor|\.venv|venv)\//.test(path))
    .sort();
}

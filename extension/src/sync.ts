import { envOf, type EnvFile } from '../../src/handoff/format.ts';
import { readEnv, writeEnv } from './env.ts';
import { collect, envCandidates } from './git.ts';
import { hashOf, pack, unpack } from './pack.ts';
import { type Item, type Server, ServerError } from './server.ts';

// 마지막으로 맞춘 버전과 그때의 내용
type Seen = { version: number; hash: string };
// local은 GitHub 레포가 없는 프로젝트. repo는 이 노트북이 만든 번호다
export type State = { on: boolean; repo: number; name: string; local?: boolean; noEnv?: string[]; seenEnv?: Seen; seenCode?: Seen };

export type Host = {
  load(): State;
  store(state: State): Promise<void>;
  // 다른 노트북이 저장한 작업을 덮어쓸지
  askCode(other: Item): Promise<boolean>;
  onEnvWritten(before: EnvFile[]): void;
};

const NONE: Seen = { version: 0, hash: '' };
const MAX = { code: 4_000_000, env: 256_000 };

export class Sync {
  private running: Promise<void> | null = null;
  private again = false;
  envPaths: string[] = []; // 마지막으로 백업한 .env
  waiting = false; // 골라야 할 것이 남아 있다
  private declined = new Set<string>(); // 나중에 고르기로 한 것은 바뀌기 전까지 다시 묻지 않는다
  private stopped = false;

  private git: string;
  private root: string;
  private server: Server;
  private host: Host;
  constructor(git: string, root: string, server: Server, host: Host) {
    this.git = git;
    this.root = root;
    this.server = server;
    this.host = host;
  }

  stop() {
    this.stopped = true;
  }

  // 나중에 고르기로 한 것을 다시 묻는다
  retry() {
    this.declined.clear();
    return this.run();
  }

  // 겹쳐 부르면 지금 것이 끝난 뒤 한 번만 더 한다
  run(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      try {
        do {
          this.again = false;
          await this.once();
        } while (this.again && !this.stopped);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  private async once() {
    if (this.stopped || !this.host.load().on) return;
    const items = await this.server.list(this.host.load().repo);
    this.waiting = false;
    // 한쪽이 막혀도 다른 쪽은 저장한다
    const failed: unknown[] = [];
    await this.code(items.find(({ kind }) => kind === 'code')).catch((error) => failed.push(error));
    await this.env(items.find(({ kind }) => kind === 'env')).catch((error) => failed.push(error));
    if (failed.length) throw failed[0];
  }

  private later(asked: string) {
    this.declined.add(asked);
    this.waiting = true;
  }

  private async upload(kind: 'code' | 'env', base: number, value: unknown, hash: string) {
    if (this.stopped) return;
    const { repo, name, local } = this.host.load();
    const data = pack(value);
    if (data.length > MAX[kind]) throw new ServerError('too_big');
    const version = await this.server.save(repo, kind, base, data, local ? name.slice(0, 100) : undefined);
    await this.seen(kind, { version, hash });
  }

  private seen(kind: 'code' | 'env', seen: Seen | undefined) {
    const state = this.host.load();
    return this.host.store({ ...state, [kind === 'env' ? 'seenEnv' : 'seenCode']: seen });
  }

  // 사용자가 뺀 것 말고는 모두 백업한다
  private async readEnv() {
    const { noEnv = [] } = this.host.load();
    const paths = (await envCandidates(this.git, this.root)).filter((path) => !noEnv.includes(path));
    const read = await readEnv(this.root, paths);
    this.envPaths = read.files.map(({ path }) => path);
    return read;
  }

  private async env(remote: Item | undefined) {
    const { noEnv = [], seenEnv = NONE, repo } = this.host.load();
    const { files, changedAt } = await this.readEnv();
    const hash = hashOf(files);
    const changedHere = hash !== seenEnv.hash;
    const changedThere = !!remote && remote.version !== seenEnv.version;
    if (!changedThere) {
      // 저장한 것이 지워졌으면 다시 올린다
      if ((changedHere || !remote) && files.length) await this.upload('env', remote?.version ?? 0, { files }, hash);
      return;
    }

    const loaded = await this.server.load(repo, 'env');
    const incoming = envOf(unpack(loaded.data)).files.filter(({ path }) => !noEnv.includes(path));
    // 양쪽에서 고쳤으면 더 나중에 고친 쪽을 쓴다. 한쪽에만 있는 파일은 양쪽에 모두 남긴다
    const mine = changedHere && changedAt > Date.parse(loaded.updatedAt);
    const result = mine ? merge(incoming, files) : merge(files, incoming);
    if (this.stopped) return;
    let now = hash;
    if (hashOf(result) !== hash) {
      await writeEnv(this.root, result.filter((file) => !files.some((old) => old.path === file.path && old.content === file.content)));
      now = hashOf((await this.readEnv()).files);
      if (now !== hash) this.host.onEnvWritten(files);
    }
    if (hashOf(result) !== hashOf(merge([], incoming))) return this.upload('env', loaded.version, { files: result }, now);
    await this.seen('env', { version: loaded.version, hash: now });
  }

  private async code(remote: Item | undefined) {
    const { seenCode = NONE, repo, local } = this.host.load();
    const code = await collect(this.git, this.root, !local);
    const mine = !remote || remote.version === seenCode.version;
    if (!code) {
      // 커밋하고 푸시했으면 저장한 것도 필요 없다. 다른 노트북의 것은 두고 온다
      if (remote && mine) await this.server.remove(repo, 'code', remote.version);
      if (seenCode.version) await this.seen('code', undefined);
      return;
    }
    const hash = hashOf(code);
    if (remote && mine && hash === seenCode.hash) return;
    if (!mine) {
      const asked = `code ${remote.version}`;
      if (this.declined.has(asked)) return void (this.waiting = true);
      if (!(await this.host.askCode(remote))) return this.later(asked);
    }
    await this.upload('code', remote?.version ?? 0, code, hash);
  }
}

const merge = (here: EnvFile[], there: EnvFile[]) => {
  const all = new Map(here.map((file) => [file.path, file]));
  for (const file of there) all.set(file.path, file);
  return [...all.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
};

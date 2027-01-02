import { randomInt } from 'node:crypto';
import { homedir } from 'node:os';
import { basename } from 'node:path';
import * as vscode from 'vscode';
import { writeEnv } from './env.ts';
import { envCandidates, repoOf, rootOf, TooMany } from './git.ts';
import { Server, ServerError, startSession } from './server.ts';
import { type State, Sync } from './sync.ts';
import { type Row, StatusView } from './view.ts';

declare const BACKUP_URL: string;

const SCOPES = ['repo']; // 비공개 레포의 번호를 읽는 데 쓴다
const EVERY = 60_000;
const AFTER_SAVE = 5_000;


const LIMIT = '무료 버전은 파일 2,000개, 압축해서 4MB까지 백업할 수 있어요. 더 쓰려면 PRO를 사용해 주세요.';

const MESSAGES: Record<string, string> = {
  login: 'GitHub에 다시 로그인해 주세요.',
  closed: '아직 사용할 수 없는 계정이에요.',
  conflict: '다른 기기에서 먼저 백업했어요. 곧 다시 시도해요.',
  full: '백업 공간이 가득 찼어요. 쓰지 않는 프로젝트의 백업을 삭제해 주세요.',
  too_big: LIMIT,
  offline: '인터넷 연결을 확인해 주세요.',
  too_many: LIMIT,
  repo: '연결된 GitHub 레포가 바뀌어서 백업을 껐어요.',
  failed: '백업하지 못했어요. 곧 다시 시도해요.',
};

const reasonOf = (error: unknown) =>
  error instanceof ServerError ? error.reason : error instanceof TooMany ? 'too_many' : 'failed';

// GitHub 레포 번호와 겹치지 않게 열다섯 자리로 만든다
const newId = () => 100_000_000_000_000 + randomInt(2 ** 47);

const clock = (date: Date) =>
  date.toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export async function activate(context: vscode.ExtensionContext) {
  const git = await gitPath();
  const syncs = new Map<string, Sync>();
  const bar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 0);
  bar.name = 'Movelop.';
  const view = new StatusView();
  context.subscriptions.push(bar, vscode.window.registerTreeDataProvider('movelop.status', view));
  let interactive = false; // 사용자가 직접 눌렀을 때만 창을 띄워 묻는다

  const keyOf = (root: string) => `project:${root}`;
  const load = (root: string) => context.globalState.get<State>(keyOf(root));
  const store = (root: string, project: State | undefined) => context.globalState.update(keyOf(root), project);

  // 아래 상태 표시줄과 왼쪽 창에 같은 상태를 보여준다
  function show(rows: Row[]) {
    view.show(rows);
    const warn = rows.find((row) => row.warn);
    bar.text = `$(movelop-logo) Movelop.${warn ? ' $(warning)' : ''}`;
    bar.tooltip = `${(warn ?? rows[0]).status}\n지금 백업하기`;
    bar.command = 'movelop.now';
    bar.show();
    vscode.commands.executeCommand('setContext', 'movelop.state', 'on');
  }

  // 저장을 켤 수 있는 프로젝트면 켜기 전에도 보여준다
  async function showOff(found: string[]) {
    const possible = found.length > 0;
    view.show([]);
    bar.text = '$(movelop-logo) Movelop.';
    bar.tooltip = '백업 켜기';
    bar.command = 'movelop.on';
    if (possible) bar.show();
    else bar.hide();
    vscode.commands.executeCommand('setContext', 'movelop.state', possible ? 'off' : 'none');
  }

  // --- 로그인

  const github = (ask: boolean) =>
    vscode.authentication.getSession('github', SCOPES, ask ? { createIfNone: true } : { silent: true });

  async function session(fresh = false, ask = false) {
    const saved = fresh ? undefined : await context.secrets.get('session');
    if (saved) return saved;
    const login = await github(ask);
    if (!login) throw new ServerError('login');
    const next = await startSession(BACKUP_URL, login.accessToken);
    await context.secrets.store('session', next);
    return next;
  }

  const server = new Server(BACKUP_URL, session);

  async function repoId(name: string) {
    const login = await github(interactive);
    if (!login) throw new ServerError('login');
    const response = await fetch(`https://api.github.com/repos/${name}`, {
      headers: { Authorization: `Bearer ${login.accessToken}`, Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(30_000),
    }).catch(() => {
      throw new ServerError('offline');
    });
    if (!response.ok) throw new ServerError('failed');
    return ((await response.json()) as { id: number }).id;
  }

  // --- 저장

  // 백그라운드에서는 알리기만 하고, 누르면 그때 묻는다
  async function choose(message: string, detail: string, ...buttons: string[]) {
    if (interactive) return vscode.window.showWarningMessage(message, { modal: true, detail }, ...buttons);
    vscode.window.showWarningMessage(message, '확인').then((picked) => picked && now());
    return undefined;
  }

  function syncOf(root: string) {
    const made = syncs.get(root);
    if (made) return made;
    const sync = new Sync(git, root, server, {
      load: () => load(root) ?? { on: false, repo: 0, name: '' },
      store: async (state) => {
        const project = load(root);
        // 끄는 중에 끝난 저장이 다시 켜지 않게 한다
        if (project?.on) await store(root, { ...project, ...state, on: project.on });
      },
      askCode: async (other) =>
        (await choose(
          '다른 PC의 백업이 있어요',
          `${clock(new Date(other.updatedAt))}에 백업했어요. 덮어쓰면 이전 백업은 사라져요.`,
          '덮어쓰기',
        )) === '덮어쓰기',
      onEnvWritten: (before) => {
        const undo = before.length ? ['되돌리기'] : [];
        vscode.window.showInformationMessage('.env를 최신으로 바꿨어요.', ...undo).then(async (picked) => {
          if (!picked) return;
          await writeEnv(root, before);
          now();
        });
      },
    });
    syncs.set(root, sync);
    return sync;
  }

  // origin이 바뀌었으면 같은 레포의 이름만 바뀐 것인지 확인한다
  async function checkRepo(root: string, project: State) {
    const name = await repoOf(git, root);
    if (project.local && !name) return true;
    if (name === project.name) return true;
    if (project.local && name) {
      // GitHub에 올렸다. 폰에서 고친 것을 먼저 받고 그 레포의 백업으로 옮긴다
      const repo = await repoId(name);
      await syncOf(root).run();
      for (const { kind, version } of await server.list(project.repo)) await server.remove(project.repo, kind, version);
      await store(root, { on: true, repo, name, noEnv: project.noEnv });
      return true;
    }
    if (name && (await repoId(name)) === project.repo) {
      await store(root, { ...project, name });
      return true;
    }
    await store(root, { ...project, on: false });
    return false;
  }

  async function roots() {
    const found = (vscode.workspace.workspaceFolders ?? [])
      .filter(({ uri }) => uri.scheme === 'file')
      .map(async ({ uri }) => (await rootOf(git, uri.fsPath)) || uri.fsPath);
    // 홈 폴더 전체를 훑지 않는다
    return [...new Set(await Promise.all(found))].filter((root) => !`${homedir()}/`.startsWith(`${root.replace(/\/$/, '')}/`));
  }

  async function runAll() {
    const found = await roots();
    const active = found.filter((root) => load(root)?.on);
    if (!active.length) return showOff(found);
    const rows: Row[] = [];
    for (const root of active) {
      const { name } = load(root)!;
      const row = (status: string, warn = false) => rows.push({ root, name, status, warn, env: syncs.get(root)?.envPaths ?? [] });
      try {
        if (!(await checkRepo(root, load(root)!))) {
          vscode.window.showWarningMessage(MESSAGES.repo);
          continue;
        }
        const sync = syncOf(root);
        await (interactive ? sync.retry() : sync.run());
        if (sync.waiting) row('확인이 필요해요', true);
        else row(clock(new Date()));
      } catch (error) {
        const message = MESSAGES[reasonOf(error)];
        row(message, true);
        if (interactive) vscode.window.showErrorMessage(message);
      }
    }
    if (rows.length) show(rows);
    else await showOff(found);
  }

  let last: Promise<void> = Promise.resolve();
  let queued = false;
  // 한 번에 하나씩. 기다리는 것이 있으면 더 쌓지 않는다
  function check() {
    if (queued) return last;
    queued = true;
    last = last.then(() => {
      queued = false;
      return runAll();
    }).catch(() => {});
    return last;
  }

  // 사용자가 직접 한 일은 하던 저장이 끝난 뒤에 한다
  function asked<T>(job: () => Promise<T>) {
    const result = last.then(async () => {
      interactive = true;
      try {
        return await job();
      } finally {
        interactive = false;
      }
    });
    last = result.then(() => {}, () => {});
    return result;
  }

  const now = () => asked(runAll);

  // --- 명령

  const ready = () => {
    if (BACKUP_URL) return true;
    vscode.window.showErrorMessage('백업 서버가 연결되지 않은 버전이에요.');
    return false;
  };

  async function pickRoot(filter: (root: string) => boolean = () => true) {
    const found = (await roots()).filter(filter);
    return found.length > 1 ? vscode.window.showQuickPick(found, { placeHolder: '프로젝트 선택' }) : found[0];
  }

  async function turnOn() {
    if (!ready()) return;
    const root = await pickRoot();
    if (!root) return void vscode.window.showErrorMessage('백업할 폴더를 열어 주세요.');
    const onGitHub = await repoOf(git, root);
    const name = onGitHub ?? basename(root);
    const agreed = await vscode.window.showInformationMessage(
      `${name} 백업을 켤까요?`,
      {
        modal: true,
        detail:
          '.env를 포함해 커밋하지 않은 파일을 암호화해서 Movelop. 서버에 보관해요. 폰에서 같은 GitHub 계정으로 로그인하면 이어서 작업할 수 있어요.\n\n무료 버전은 파일 2,000개, 압축해서 4MB까지 백업할 수 있어요.',
      },
      '켜기',
    );
    if (agreed !== '켜기') return;
    await session(false, true);
    const before = load(root);
    const repo = onGitHub ? await repoId(onGitHub) : before?.local ? before.repo : newId();
    await store(root, { ...(before?.repo === repo ? before : undefined), on: true, repo, name, local: !onGitHub });
    await runAll();
  }

  async function turnOff() {
    const root = await pickRoot((path) => !!load(path)?.on);
    const project = root && load(root);
    if (!root || !project) return void vscode.window.showInformationMessage('백업을 켠 프로젝트가 없어요.');
    const picked = await vscode.window.showWarningMessage(
      `${project.name} 백업을 끌까요?`,
      { modal: true, detail: '백업을 지우면 폰에서 이어서 작업할 수 없어요. PC의 파일은 지워지지 않아요.' },
      '끄고 백업 삭제',
      '끄기',
    );
    if (!picked) return;
    syncs.get(root)?.stop();
    syncs.delete(root);
    await store(root, { ...project, on: false });
    if (picked === '끄고 백업 삭제') {
      for (const { kind, version } of await server.list(project.repo)) await server.remove(project.repo, kind, version);
      await store(root, undefined);
    }
    await runAll();
  }

  async function changeEnv() {
    const root = await pickRoot((path) => !!load(path)?.on);
    const project = root && load(root);
    if (!root || !project) return void vscode.window.showInformationMessage('먼저 백업을 켜 주세요.');
    const noEnv = project.noEnv ?? [];
    const paths = [...new Set([...(await envCandidates(git, root)), ...noEnv])].sort();
    if (!paths.length) return void vscode.window.showInformationMessage('이 프로젝트에는 .env가 없어요.');
    const picked = await vscode.window.showQuickPick(
      paths.map((path) => ({ label: path, picked: noEnv.includes(path) })),
      { canPickMany: true, title: '백업에서 제외할 .env' },
    );
    if (!picked) return;
    const next = picked.map(({ label }) => label);
    await store(root, { ...project, noEnv: next });
    // 모두 뺐으면 백업해 둔 것도 지운다
    if (paths.every((path) => next.includes(path))) {
      const saved = (await server.list(project.repo)).find(({ kind }) => kind === 'env');
      if (saved) await server.remove(project.repo, 'env', saved.version);
      await store(root, { ...project, noEnv: next, seenEnv: undefined });
    }
    await runAll();
  }

  const command = (name: string, job: () => Promise<unknown>) =>
    vscode.commands.registerCommand(name, () =>
      asked(job).catch((error) => {
        // 로그인 창을 닫은 경우
        if (error instanceof Error && /cancel|did not consent/i.test(error.message)) return;
        vscode.window.showErrorMessage(MESSAGES[reasonOf(error)]);
      }),
    );

  let timer: NodeJS.Timeout | undefined;
  context.subscriptions.push(
    command('movelop.on', turnOn),
    command('movelop.off', turnOff),
    command('movelop.env', changeEnv),
    command('movelop.now', runAll),
    vscode.workspace.onDidSaveTextDocument(() => {
      clearTimeout(timer);
      timer = setTimeout(check, AFTER_SAVE);
    }),
    vscode.window.onDidChangeWindowState(() => void check()),
    vscode.workspace.onDidChangeWorkspaceFolders(() => void check()),
    vscode.authentication.onDidChangeSessions(async ({ provider }) => {
      if (provider.id !== 'github') return;
      // 다른 계정으로 바꿨을 수 있다
      await context.secrets.delete('session');
      syncs.forEach((sync) => sync.stop());
      syncs.clear();
    }),
    { dispose: () => { clearTimeout(timer); clearInterval(poll); syncs.forEach((sync) => sync.stop()); } },
  );
  // 터미널이나 다른 프로그램이 고친 것도 저장한다
  const poll = setInterval(check, EVERY);
  if (BACKUP_URL) void check();
}

async function gitPath() {
  const extension = vscode.extensions.getExtension('vscode.git');
  const api = (await extension?.activate())?.getAPI(1);
  return (api?.git?.path as string | undefined) ?? 'git';
}

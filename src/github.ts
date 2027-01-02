import { GITHUB_CLIENT_ID } from './config';
import type { RepoFile } from './files';
import { fetchLocalFiles, localFile } from './handoff/local';
import type { Project } from './projects';

const API = 'https://api.github.com';
const SCOPE = 'user repo codespace'; // user는 Codespaces 사용량을 읽는 데만 쓴다

export type User = { login: string; avatarUrl: string };

export type DeviceCode = {
  deviceCode: string;
  userCode: string;
  url: string;
  interval: number;
};

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message = `GitHub ${status}`,
  ) {
    super(message);
  }
}

type Repo = {
  id: number;
  name: string;
  full_name: string;
  pushed_at: string | null;
  created_at: string;
  archived: boolean;
  default_branch: string;
  owner: { login: string };
  permissions?: { admin: boolean };
};

async function postForm(url: string, fields: Record<string, string>) {
  const body = Object.entries(fields)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body,
  });
  if (!response.ok) throw new GitHubError(response.status);
  return response.json();
}

export async function requestDeviceCode(): Promise<DeviceCode> {
  const data = await postForm('https://github.com/login/device/code', {
    client_id: GITHUB_CLIENT_ID,
    scope: SCOPE,
  });
  if (!data.device_code) throw new Error(data.error ?? 'device_code');
  return {
    deviceCode: data.device_code,
    userCode: data.user_code,
    url: data.verification_uri,
    interval: data.interval,
  };
}

export type PollResult =
  | { type: 'token'; token: string }
  | { type: 'expired' }
  | { type: 'denied' }
  | { type: 'stopped' };

// 사용자가 GitHub에서 승인할 때까지 정해진 간격으로 확인한다
export async function pollToken(code: DeviceCode, signal: AbortSignal): Promise<PollResult> {
  let interval = code.interval;

  while (true) {
    await new Promise((resolve) => setTimeout(resolve, interval * 1000));
    if (signal.aborted) return { type: 'stopped' };

    let data;
    try {
      data = await postForm('https://github.com/login/oauth/access_token', {
        client_id: GITHUB_CLIENT_ID,
        device_code: code.deviceCode,
        grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
      });
    } catch {
      continue; // 잠깐 끊긴 연결은 다음 차례에 다시 확인
    }
    if (signal.aborted) return { type: 'stopped' };

    if (data.access_token) return { type: 'token', token: data.access_token };
    switch (data.error) {
      case 'authorization_pending':
        break;
      case 'slow_down':
        interval = data.interval ?? interval + 5;
        break;
      case 'expired_token':
        return { type: 'expired' };
      case 'access_denied':
        return { type: 'denied' };
      default:
        throw new Error(data.error);
    }
  }
}

type Options = { method?: string; body?: object; accept?: string };

async function request(
  token: string,
  path: string,
  { method = 'GET', body, accept = 'application/vnd.github+json' }: Options = {},
) {
  const response = await fetch(API + path, {
    method,
    headers: {
      Accept: accept,
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new GitHubError(response.status, error?.message);
  }
  return response;
}

export const api = async (token: string, path: string, options?: Options) =>
  (await request(token, path, options)).json();

function toProject(repo: Repo, login: string): Project {
  return {
    id: String(repo.id),
    name: repo.owner.login === login ? repo.name : repo.full_name,
    fullName: repo.full_name,
    branch: repo.default_branch,
    updatedAt: Date.parse(repo.pushed_at ?? repo.created_at),
    canRename: !!repo.permissions?.admin && !repo.archived,
  };
}

export async function fetchUser(token: string): Promise<User> {
  const data = await api(token, '/user');
  return { login: data.login, avatarUrl: data.avatar_url };
}

export async function fetchProjects(token: string, login: string): Promise<Project[]> {
  const projects: Project[] = [];
  const now = Date.now(); // 새로고침 때 iOS가 저장해 둔 이전 응답을 쓰지 않게 한다

  for (let page = 1; ; page++) {
    const repos: Repo[] = await api(
      token,
      `/user/repos?sort=pushed&per_page=100&page=${page}&_=${now}`,
    );
    projects.push(...repos.map((repo) => toProject(repo, login)));
    if (repos.length < 100) return projects;
  }
}

export async function createProject(token: string, login: string, name: string) {
  const repo = await api(token, '/user/repos', {
    method: 'POST',
    body: { name, private: true, auto_init: true },
  });
  return toProject(repo, login);
}

export async function renameProject(
  token: string,
  login: string,
  project: Project,
  name: string,
) {
  const repo = await api(token, `/repos/${project.fullName}`, {
    method: 'PATCH',
    body: { name },
  });
  return toProject(repo, login);
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

type TreeItem = { path: string; type: string; mode: string; sha: string; size?: number };

// 브랜치 맨 끝 커밋의 sha
export async function fetchHead(token: string, project: Project): Promise<string> {
  const ref = await api(
    token,
    `/repos/${project.fullName}/git/ref/heads/${encodePath(project.branch)}?_=${Date.now()}`,
  );
  return ref.object.sha;
}

export const fetchTree = (
  token: string,
  project: Project,
  commit: string,
): Promise<{ tree: TreeItem[]; truncated: boolean }> =>
  api(token, `/repos/${project.fullName}/git/trees/${commit}?recursive=1`);

export type FileList = { commit: string; files: RepoFile[] };

export async function fetchFiles(token: string, project: Project): Promise<FileList> {
  if (project.local) return fetchLocalFiles(token, project.id);
  try {
    const commit = await fetchHead(token, project);
    const { tree } = await fetchTree(token, project, commit);
    const files = tree
      .filter((item) => item.type !== 'commit') // 다른 레포를 가리키는 서브모듈
      .map(({ path, type, mode, sha, size }) => ({
        path,
        sha,
        mode,
        size: size ?? 0,
        folder: type === 'tree',
      }));
    return { commit, files };
  } catch (error) {
    if (error instanceof GitHubError && error.status === 409) return { commit: '', files: [] }; // 커밋이 없는 레포
    throw error;
  }
}

export async function fetchCode(token: string, project: Project, sha: string) {
  if (project.local) {
    const { content, base64 } = localFile(project.id, sha);
    return base64 ? '\0' : content;
  }
  const response = await request(token, `/repos/${project.fullName}/git/blobs/${sha}`, {
    accept: 'application/vnd.github.raw+json',
  });
  return response.text();
}

// 파일 원본을 앱 밖에서 바로 내려받을 때 쓰는 주소와 머리글
export const rawFile = (token: string, project: Project, sha: string) => ({
  url: `${API}/repos/${project.fullName}/git/blobs/${sha}`,
  headers: {
    Accept: 'application/vnd.github.raw+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  },
});

// from 뒤에 to까지 쌓인 커밋 수
export async function countCommits(token: string, project: Project, from: string, to: string) {
  const data = await api(token, `/repos/${project.fullName}/compare/${from}...${to}?per_page=1`);
  return data.ahead_by as number;
}

// 글이 아닌 파일을 먼저 올리고 sha를 받는다
export const uploadBlob = async (token: string, project: Project, content: string) =>
  (
    await api(token, `/repos/${project.fullName}/git/blobs`, {
      method: 'POST',
      body: { content, encoding: 'base64' },
    })
  ).sha as string;

// sha가 있으면 이미 올려 둔 파일이고, null이면 지운다
export type Upload = { path: string; mode: string; text: string; sha?: string | null };

// parent 바로 다음에 커밋을 만들어 올린다. newBranch가 있으면 그 이름의 브랜치를 새로 만든다.
// 그 사이 브랜치가 바뀌었으면 덮어쓰지 않고 GitHub가 422로 거절한다
export async function push(
  token: string,
  project: Project,
  { parent, files, message, newBranch }: {
    parent: string;
    files: Upload[];
    message: string;
    newBranch?: string;
  },
) {
  const git = `/repos/${project.fullName}/git`;
  const before = await api(token, `${git}/commits/${parent}`);
  const tree = await api(token, `${git}/trees`, {
    method: 'POST',
    body: {
      base_tree: before.tree.sha,
      tree: files.map(({ path, mode, text, sha }) => ({
        path,
        mode,
        type: 'blob',
        ...(sha === undefined ? { content: text } : { sha }),
      })),
    },
  });
  const commit = await api(token, `${git}/commits`, {
    method: 'POST',
    body: { message, tree: tree.sha, parents: [parent] },
  });
  if (newBranch) {
    await api(token, `${git}/refs`, {
      method: 'POST',
      body: { ref: `refs/heads/${newBranch}`, sha: commit.sha },
    });
  } else {
    await api(token, `${git}/refs/heads/${encodePath(project.branch)}`, {
      method: 'PATCH',
      body: { sha: commit.sha, force: false },
    });
  }
}

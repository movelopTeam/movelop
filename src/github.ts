import { GITHUB_CLIENT_ID } from './config';
import type { Project } from './projects';

const API = 'https://api.github.com';
const SCOPE = 'read:user repo';

export type User = { login: string; avatarUrl: string };

export type DeviceCode = {
  deviceCode: string;
  userCode: string;
  url: string;
  interval: number;
};

export class GitHubError extends Error {
  constructor(readonly status: number) {
    super(`GitHub ${status}`);
  }
}

type Repo = {
  id: number;
  name: string;
  full_name: string;
  pushed_at: string | null;
  created_at: string;
  archived: boolean;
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

async function api(token: string, path: string, method = 'GET', body?: object) {
  const response = await fetch(API + path, {
    method,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) throw new GitHubError(response.status);
  return response.json();
}

function toProject(repo: Repo, login: string): Project {
  return {
    id: String(repo.id),
    name: repo.owner.login === login ? repo.name : repo.full_name,
    fullName: repo.full_name,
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
  const repo = await api(token, '/user/repos', 'POST', { name, private: true, auto_init: true });
  return toProject(repo, login);
}

export async function renameProject(
  token: string,
  login: string,
  project: Project,
  name: string,
) {
  const repo = await api(token, `/repos/${project.fullName}`, 'PATCH', { name });
  return toProject(repo, login);
}

import { gunzipSync, gzipSync, strFromU8, strToU8 } from 'fflate';
import * as SecureStore from 'expo-secure-store';
import { BACKUP_URL } from '../config';
import type { Project } from '../projects';
import { type Code, codeOf, type Device, type EnvFile, envOf, type Kind } from './format';

// PC에서 확장이 백업한 작업을 주고받는다
export class BackupError extends Error {
  constructor(
    readonly status: number,
    reason: string,
  ) {
    super(reason);
  }
}

export type Item = { kind: Kind; version: number; device: Device; updatedAt: string };
export type Saved<T> = Item & { value: T };

const SESSION = 'backup_session';
const TIMEOUT = 60_000;

export const clearBackupSession = () => SecureStore.deleteItemAsync(SESSION).catch(() => {});

export function bytesOf(base64: string) {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i);
  return bytes;
}

function base64Of(bytes: Uint8Array) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text);
}

const unpack = (data: string): unknown => JSON.parse(strFromU8(gunzipSync(bytesOf(data))));
export const pack = (value: unknown) => base64Of(gzipSync(strToU8(JSON.stringify(value))));

async function send(path: string, method: string, session?: string, body?: object) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT);
  try {
    // iOS가 저장해 둔 이전 응답을 쓰지 않게 한다
    const response = await fetch(`${BACKUP_URL}${path}?_=${Date.now()}`, {
      method,
      headers: {
        ...(session && { Authorization: `Bearer ${session}` }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
      signal: stop.signal,
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new BackupError(response.status, data?.error ?? 'failed');
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// GitHub 토큰은 누구인지 확인할 때만 보낸다. 그 뒤로는 서버가 준 전용 토큰을 쓴다
async function call(token: string, path: string, method = 'GET', body?: object) {
  const start = async () => {
    const { session } = await send('/session', 'POST', undefined, { token });
    await SecureStore.setItemAsync(SESSION, session).catch(() => {});
    return session as string;
  };
  const saved = await SecureStore.getItemAsync(SESSION).catch(() => null);
  if (!saved) return send(path, method, await start(), body);
  try {
    return await send(path, method, saved, body);
  } catch (error) {
    if (error instanceof BackupError && error.status === 401) {
      return send(path, method, await start(), body);
    }
    throw error;
  }
}

// GitHub에 올리지 않고 PC에만 있는 프로젝트
export async function fetchLocalProjects(token: string): Promise<Project[]> {
  const { projects } = await call(token, '/repos');
  return projects
    .filter(({ name }: { name: string | null }) => name)
    .map(({ repo, name, updatedAt }: { repo: number; name: string; updatedAt: string }) => ({
      id: String(repo),
      name,
      fullName: '',
      branch: '',
      updatedAt: Date.parse(updatedAt),
      canRename: false,
      local: true,
    }));
}

export const listBackups = async (token: string, id: string): Promise<Item[]> =>
  (await call(token, `/repos/${id}`)).items;

const load = async (token: string, id: string, kind: Kind) => {
  const { data, ...item } = await call(token, `/repos/${id}/${kind}`);
  return { ...(item as Item), kind, value: unpack(data) };
};

export async function loadCode(token: string, id: string): Promise<Saved<Code>> {
  const saved = await load(token, id, 'code');
  return { ...saved, value: codeOf(saved.value) };
}

export async function loadEnv(token: string, id: string): Promise<Saved<EnvFile[]>> {
  const saved = await load(token, id, 'env');
  return { ...saved, value: envOf(saved.value).files };
}

// base는 마지막으로 받은 버전. 그 사이 PC가 저장했으면 409로 거절된다
export const saveEnv = async (token: string, id: string, base: number, files: EnvFile[]) =>
  (await call(token, `/repos/${id}/env`, 'PUT', { base, device: 'phone', data: pack({ files }) }))
    .version as number;

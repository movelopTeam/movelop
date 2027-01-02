import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { dirname, join, relative, isAbsolute } from 'node:path';
import { type EnvFile, isEnvFile, isSafePath } from '../../src/handoff/format.ts';

const MAX_FILE = 200_000;

// 링크를 따라 레포 밖을 읽거나 쓰지 않는다
async function placeOf(root: string, path: string) {
  if (!isSafePath(path) || !isEnvFile(path)) return null;
  const full = join(root, path);
  const folder = await realpath(dirname(full)).catch(() => null);
  if (!folder) return null;
  const inside = relative(await realpath(root), folder);
  if (inside.startsWith('..') || isAbsolute(inside)) return null;
  const info = await lstat(full).catch(() => null);
  return info && !info.isFile() ? null : { full, info };
}

export async function readEnv(root: string, paths: string[]) {
  const files: EnvFile[] = [];
  let changedAt = 0;
  for (const path of [...paths].sort()) {
    const place = await placeOf(root, path);
    if (!place?.info || place.info.size > MAX_FILE) continue;
    files.push({ path, content: await readFile(place.full, 'utf8') });
    changedAt = Math.max(changedAt, place.info.mtimeMs);
  }
  return { files, changedAt };
}

export async function writeEnv(root: string, files: EnvFile[]) {
  for (const { path, content } of files) {
    const place = await placeOf(root, path);
    if (place) await writeFile(place.full, content, { mode: 0o600 });
  }
}

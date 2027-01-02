import { Directory, File, Paths } from 'expo-file-system';
import type { Draft } from './drafts';
import { fileName, type RepoFile } from './files';
import { bytesOf } from './handoff/server';
import { localFile } from './handoff/local';
import { rawFile } from './github';
import type { Project } from './projects';

export type MediaKind = 'image' | 'svg' | 'audio' | 'video';

const KINDS: [MediaKind, RegExp][] = [
  ['svg', /\.svg$/i],
  ['image', /\.(png|apng|jpe?g|gif|webp|avif|heic|heif|bmp|ico|icns|tiff?)$/i],
  ['audio', /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|aiff?|caf|amr|wma)$/i],
  ['video', /\.(mp4|m4v|mov|webm|mkv|avi|3gp|wmv|flv|mpe?g)$/i],
];
const MAX_SAVED = 300_000_000;
const LFS = 'version https://git-lfs';

export const mediaKind = (path: string) => KINDS.find(([, name]) => name.test(path))?.[0] ?? null;

export class LfsError extends Error {}

const folder = () => new Directory(Paths.cache, 'media');
const extension = (path: string) => fileName(path).split('.').pop()!.toLowerCase();

function prepare() {
  const saved = folder();
  if (saved.exists && (saved.size ?? 0) > MAX_SAVED) saved.delete();
  saved.create({ intermediates: true, idempotent: true });
  return saved;
}

// 비공개 레포의 파일은 재생기가 직접 읽을 수 없어서 휴대폰에 받아 두고 연다
export async function downloadMedia(
  token: string,
  project: Project,
  file: RepoFile,
  signal: AbortSignal,
) {
  const saved = prepare();
  const target = new File(saved, `${file.sha}.${extension(file.path)}`);
  if (target.exists) return target.uri;

  if (project.local) {
    const { content, base64 } = localFile(project.id, file.sha);
    target.write(base64 ? bytesOf(content) : content);
    return target.uri;
  }

  const { url, headers } = rawFile(token, project, file.sha);
  // 받다가 끊긴 파일을 다 받은 것으로 여기지 않게 다른 이름으로 받는다
  const part = new File(saved, `${file.sha}-${Date.now()}.part`);
  try {
    await File.downloadFileAsync(url, part, { headers, signal });
    if (file.size < 1000 && (await part.text()).startsWith(LFS)) throw new LfsError();
    if (!target.exists) await part.move(target);
    return target.uri;
  } finally {
    const rest = new File(saved, part.name);
    if (rest.exists && rest.uri !== target.uri) rest.delete();
  }
}

// 아직 커밋하지 않은 이미지, 오디오, 영상을 보여줄 파일
export function saveDraftMedia({ path, text, base64 }: Draft) {
  const file = new File(prepare(), `draft-${Date.now()}.${extension(path)}`);
  file.write(base64 ? bytesOf(text) : text);
  return file.uri;
}

export function clearMedia() {
  const saved = folder();
  if (saved.exists) saved.delete();
}

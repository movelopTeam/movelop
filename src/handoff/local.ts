import { byteLength } from '../drafts';
import { type RepoFile, withAdded } from '../files';
import type { CodeFile } from './format';
import { loadCode } from './server';

type Content = Exclude<CodeFile, { status: 'deleted' }>;
type Local = { commit: string; files: Map<string, Content> }; // 열쇠는 아래에서 만든 sha

// PC에만 있는 프로젝트는 GitHub 대신 백업에서 파일을 읽는다. 열어 본 것만 메모리에 둔다
const opened = new Map<string, Local>();

export const clearLocal = () => opened.clear();

export async function fetchLocalFiles(token: string, id: string) {
  const { version, value } = await loadCode(token, id);
  const commit = String(version);
  const contents = value.files.filter((file) => file.status !== 'deleted');
  const files = new Map(contents.map((file, index) => [`${id}-${version}-${index}`, file]));
  opened.set(id, { commit, files });

  const made = new Map([...files].map(([sha, file]) => [file.path, { sha, size: sizeOf(file) }]));
  const list: RepoFile[] = withAdded([], [...made.keys()]).map((file) => ({
    ...file,
    ...made.get(file.path),
  }));
  return { commit, files: list };
}

const sizeOf = ({ content, base64 }: Content) =>
  base64 ? Math.floor((content.length * 3) / 4) : byteLength(content);

export function localFile(id: string, sha: string) {
  const file = opened.get(id)?.files.get(sha);
  if (!file) throw new Error('local file');
  return file;
}

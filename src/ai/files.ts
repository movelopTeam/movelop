import { type Draft, isEditable } from '../drafts';
import { fileName, newPathProblem, NEW_FILE_MODE, type RepoFile, withAdded } from '../files';
import { fetchCode } from '../github';
import { mediaKind } from '../media';
import type { Project } from '../projects';
import { AIError, isSecret } from './edit';
import { type FileEdit, MAX_FILES } from './prompt';

const SYMLINK = '120000';
const MAX_SIZE = 500_000;
// 사람이 고치지 않는 파일과 글자가 아닌 파일
const SKIPPED =
  /(^|\/)(node_modules|vendor|dist|build|Pods|\.next)\/|(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Podfile\.lock|Cargo\.lock|composer\.lock|Gemfile\.lock|poetry\.lock|uv\.lock|go\.sum|\.DS_Store)$|\.(min\.(js|css)|map|pdf|zip|gz|tgz|tar|rar|7z|jar|aar|apk|ipa|so|dylib|dll|exe|bin|wasm|ttf|otf|woff2?|eot|sqlite|db|docx?|xlsx?|pptx?|psd|sketch|fig)$/i;

// draft는 AI가 고치기 전의 내용. 줄 끝은 \n으로 통일해서 보내고 돌려놓을 때 되살린다
export type Source = { path: string; text: string; crlf: boolean; draft: Draft };
export type Change = { draft: Draft; before: string };

// 프로젝트 전체를 맡길 때 AI가 볼 수 있는 파일
export function askableFiles(files: RepoFile[], drafts: Draft[]) {
  const sizes = new Map(drafts.map((draft) => [draft.path, draft.text.length]));
  const added = drafts.filter((draft) => !draft.sha).map((draft) => draft.path);
  const unreadable = new Set(
    drafts.filter(({ base64, deleted }) => base64 || deleted).map((draft) => draft.path),
  );
  return withAdded(files, added)
    .map((file) => ({ ...file, size: sizes.get(file.path) ?? file.size }))
    .filter(
      ({ path, folder, mode, size }) =>
        !folder &&
        !unreadable.has(path) &&
        mode !== SYMLINK &&
        size <= MAX_SIZE &&
        !isSecret(path) &&
        !SKIPPED.test(path) &&
        !mediaKind(path),
    );
}

// 보낼 수 없는 파일이면 null. 글자가 아니거나 다시 저장하면 원본과 달라지는 파일이다
export async function loadSource(
  token: string,
  project: Project,
  file: RepoFile,
  commit: string,
  saved?: Draft,
): Promise<Source | null> {
  let draft = saved;
  if (draft?.base64 || draft?.deleted) return null;
  if (!draft) {
    if (file.mode === SYMLINK || file.size > MAX_SIZE) return null;
    const base = await fetchCode(token, project, file.sha);
    if (base.includes('\0') || !isEditable(base, file.size)) return null;
    draft = { path: file.path, mode: file.mode, commit, sha: file.sha, base, text: base };
  }
  const text = draft.text.replace(/\r\n/g, '\n');
  const crlf = text !== draft.text;
  if (crlf && text.replace(/\n/g, '\r\n') !== draft.text) return null; // 줄 끝이 섞여 있다
  return { path: file.path, text, crlf, draft };
}

// 앞에서부터 limit 글자 안에 드는 파일만 남긴다
export function fitting(sources: Source[], limit: number) {
  let left = limit;
  return sources
    .filter(({ text }) => {
      if (text.length > left) return false;
      left -= text.length;
      return true;
    })
    .slice(0, MAX_FILES);
}

// 고칠 곳이 정확히 한 군데가 아니면 엉뚱한 곳을 고칠 수 있어서 통째로 버린다
function replaceOnce(text: string, find: string, replace: string) {
  if (find === '') {
    if (text.trim()) throw new AIError('failed');
    return replace;
  }
  const at = text.indexOf(find);
  if (at < 0 || text.indexOf(find, at + 1) >= 0) throw new AIError('failed');
  return text.slice(0, at) + replace + text.slice(at + find.length);
}

// repo가 있으면 새 파일도 만들 수 있다
export function applyEdits(
  sources: Source[],
  edits: FileEdit[],
  repo?: { files: RepoFile[]; commit: string },
): Change[] {
  const now = new Map(sources.map((source) => [source.path, source]));
  const texts = new Map(sources.map(({ path, text }) => [path, text]));
  const lf = (value: string) => value.replace(/\r\n/g, '\n');

  for (const { path, find, replace } of edits) {
    if (!now.has(path)) {
      const known = repo && withAdded(repo.files, [...now.keys()]);
      if (!known || isSecret(path) || !fileName(path) || newPathProblem(known, path)) {
        throw new AIError('failed');
      }
      const draft = { path, mode: NEW_FILE_MODE, commit: repo.commit, sha: '', base: '', text: '' };
      now.set(path, { path, text: '', crlf: false, draft });
      texts.set(path, '');
    }
    texts.set(path, replaceOnce(texts.get(path)!, lf(find), lf(replace)));
  }

  return [...now.values()].flatMap(({ path, text, crlf, draft }) => {
    const next = texts.get(path)!;
    if (next === text) return [];
    const saved = crlf ? next.replace(/\n/g, '\r\n') : next;
    return [{ draft: { ...draft, text: saved }, before: draft.text }];
  });
}

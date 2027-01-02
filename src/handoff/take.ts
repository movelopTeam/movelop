import type { Clash } from '../commit';
import { isConflict, merge, type Region, resolve, type Side } from '../diff';
import type { Draft } from '../drafts';
import { NEW_FILE_MODE } from '../files';
import { fetchCode, fetchTree, type FileList } from '../github';
import type { Project } from '../projects';
import type { Code } from './format';
import { localFile } from './local';

// 폰과 PC에서 같은 곳을 고친 파일. pc는 PC의 것을 고르면 남을 수정이다
export type PcClash = Clash & { pc: Draft };
export type Combined = { drafts: Draft[]; clashes: PcClash[] };

const AT_ONCE = 8;

// PC에서 바뀐 파일을 폰의 수정으로 바꾼다. 이미 GitHub에 올라간 것은 뺀다
export async function draftsOf(
  token: string,
  project: Project,
  { base: commit, files }: Code,
  head: FileList,
): Promise<Draft[]> {
  const before = new Map<string, { sha: string; mode: string }>();
  if (commit) {
    const { tree, truncated } = await fetchTree(token, project, commit);
    if (truncated) throw new Error('tree truncated');
    for (const item of tree) if (item.type === 'blob') before.set(item.path, item);
  }
  const now = new Map(head.files.filter(({ folder }) => !folder).map((file) => [file.path, file]));

  const draftOf = async (file: Code['files'][number]): Promise<Draft | null> => {
    const { path } = file;
    const old = before.get(path);
    const current = now.get(path);
    const made = {
      path,
      mode: old?.mode ?? NEW_FILE_MODE,
      commit: commit ?? head.commit,
      sha: old?.sha ?? '',
      base: '',
    };
    if (file.status === 'deleted') {
      if (!old || !current) return null;
      const base = await fetchCode(token, project, old.sha);
      return { ...made, base: base.includes('\0') ? '' : base, text: '', deleted: true };
    }
    if (file.base64) return { ...made, text: file.content, base64: true };
    const [base, latest] = await Promise.all([
      old ? fetchCode(token, project, old.sha) : '',
      current && current.sha !== old?.sha ? fetchCode(token, project, current.sha) : null,
    ]);
    if (latest === file.content || (old && base === file.content)) return null;
    return { ...made, base, text: file.content };
  };

  const drafts: Draft[] = [];
  for (let i = 0; i < files.length; i += AT_ONCE) {
    const made = await Promise.all(files.slice(i, i + AT_ONCE).map(draftOf));
    drafts.push(...made.filter((draft) => draft !== null));
  }
  return drafts;
}

// 폰에 있던 수정과 PC에서 온 수정을 합친다. 같은 곳을 다르게 고친 파일은 clashes로 돌려준다
export function combine(mine: Draft[], incoming: Draft[]): Combined {
  const phone = new Map(mine.map((draft) => [draft.path, draft]));
  const drafts: Draft[] = [];
  const clashes: PcClash[] = [];

  for (const draft of incoming) {
    const pc = { ...draft, pc: draft.text };
    const old = phone.get(draft.path);
    phone.delete(draft.path);
    const same = old && old.text === pc.text && !!old.deleted === !!pc.deleted;
    if (!old || same || isUntouched(old)) {
      drafts.push(pc);
      continue;
    }
    const whole = old.base64 || old.deleted || pc.base64 || pc.deleted;
    const regions: Region[] = whole
      ? [{ kind: 'conflict', mine: linesOf(old), theirs: linesOf(pc), mineAt: 0, theirsAt: 0 }]
      : merge(old.pc ?? old.base, old.text, pc.text);
    if (regions.some(isConflict)) {
      const theirs = pc.deleted ? null : pc.base64 ? '' : pc.text;
      clashes.push({ draft: old, commit: pc.commit, sha: pc.sha, theirs, regions, pc });
    } else {
      drafts.push({ ...pc, text: resolve(regions, []) });
    }
  }
  // PC에서 되돌렸거나 이미 푸시한 것은 폰에서도 뺀다. 폰에서 고친 것은 남긴다
  drafts.push(...[...phone.values()].filter((draft) => !isUntouched(draft)));
  return { drafts, clashes };
}

const isUntouched = (draft: Draft) => draft.pc !== undefined && draft.pc === draft.text;
const linesOf = (draft: Draft) => (draft.base64 || draft.deleted ? [] : draft.text.split('\n'));

// 고른 쪽으로 정한 수정
export function choose({ draft, pc, regions }: PcClash, sides: Side[]): Draft {
  if (!draft.base64 && !draft.deleted && !pc.base64 && !pc.deleted) {
    return { ...pc, text: resolve(regions, sides) };
  }
  if (sides[0] === 'theirs') return pc;
  const { text, base64, deleted } = draft;
  return { ...pc, text, base64, deleted };
}

// PC에만 있는 프로젝트를 PC에서 더 고쳤을 때, 폰의 수정을 새 내용 위로 옮긴다
export function rebaseLocal(id: string, mine: Draft[], { commit, files }: FileList): Combined {
  const now = new Map(files.map((file) => [file.path, file]));
  const incoming = mine.flatMap((draft): Draft[] => {
    const file = now.get(draft.path);
    if (!file) {
      if (!draft.sha) return [];
      return [{ ...draft, commit, sha: '', base: '', text: '', deleted: true }];
    }
    const { content, base64 } = localFile(id, file.sha);
    return [{ path: draft.path, mode: file.mode, commit, sha: file.sha, base: content, text: content, base64 }];
  });
  const { drafts, clashes } = combine(mine, incoming);
  return { drafts: settleLocal(drafts), clashes };
}

export const settleLocal = (drafts: Draft[]) =>
  drafts
    .filter(({ deleted, sha, base, text }) => !deleted && !(sha && base === text))
    .map(({ pc, ...draft }) => draft);

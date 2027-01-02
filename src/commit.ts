import { isConflict, merge, type Region, resolve, type Side } from './diff';
import type { Draft } from './drafts';
import { folderName } from './files';
import {
  countCommits,
  fetchCode,
  fetchHead,
  fetchTree,
  GitHubError,
  push,
  type Upload,
  uploadBlob,
} from './github';
import type { Project } from './projects';

// 같은 곳을 양쪽에서 고친 파일. theirs가 null이면 그쪽에서 파일을 지운 것
export type Clash = {
  draft: Draft;
  commit: string;
  sha: string;
  theirs: string | null;
  regions: Region[];
};

export type Result = { clashes: Clash[]; newCommits: number };

// 새 파일을 둘 자리에 그 사이 같은 이름의 파일이나 폴더가 생겼다
export class PathTakenError extends Error {}

const RETRIES = 3;

// commit 위에 수정 내용을 얹었을 때 올릴 파일과 겹치는 파일을 가린다
async function plan(token: string, project: Project, drafts: Draft[], commit: string) {
  const { tree, truncated } = await fetchTree(token, project, commit);
  const items = new Map(tree.map((item) => [item.path, item]));
  const files: Upload[] = [];
  const clashes: Clash[] = [];

  for (const draft of drafts) {
    const item = items.get(draft.path);
    if (!item && truncated) throw new Error('tree truncated');
    if (!item && draft.deleted) continue; // 이미 지워졌다
    if (!item || item.type !== 'blob') {
      if (!draft.sha) {
        let taken = item !== undefined;
        for (let at = folderName(draft.path); at; at = folderName(at)) {
          const parent = items.get(at);
          if (parent && parent.type !== 'tree') taken = true;
        }
        if (taken) throw new PathTakenError(draft.path);
        files.push(await uploadOf(token, project, draft, draft.mode));
        continue;
      }
      const mine = draft.base64 || draft.deleted ? [] : draft.text.split('\n');
      const regions: Region[] = [{ kind: 'conflict', mine, theirs: [], mineAt: 0, theirsAt: 0 }];
      clashes.push({ draft, commit, sha: '', theirs: null, regions });
      continue;
    }
    if (item.sha === draft.sha) {
      files.push(await uploadOf(token, project, draft, item.mode));
      continue;
    }
    if (draft.base64) {
      const upload = await uploadOf(token, project, draft, item.mode);
      if (upload.sha === item.sha) continue;
      const regions: Region[] = [{ kind: 'conflict', mine: [], theirs: [], mineAt: 0, theirsAt: 0 }];
      clashes.push({ draft, commit, sha: item.sha, theirs: '', regions });
      continue;
    }
    const theirs = await fetchCode(token, project, item.sha);
    if (theirs === draft.text && !draft.deleted) continue; // 이미 올라가 있다
    const regions: Region[] = draft.deleted
      ? [{ kind: 'conflict', mine: [], theirs: theirs.split('\n'), mineAt: 0, theirsAt: 0 }]
      : merge(draft.base, draft.text, theirs);
    if (regions.some(isConflict)) {
      clashes.push({ draft, commit, sha: item.sha, theirs, regions });
    } else {
      const text = resolve(regions, []);
      if (text !== theirs) files.push({ path: draft.path, mode: item.mode, text });
    }
  }
  return { files, clashes };
}

async function uploadOf(token: string, project: Project, draft: Draft, mode: string): Promise<Upload> {
  const { path, text } = draft;
  if (draft.deleted) return { path, mode, text, sha: null };
  if (draft.base64) return { path, mode, text, sha: await uploadBlob(token, project, text) };
  return { path, mode, text };
}

// 브랜치에 커밋해서 올린다. 겹친 곳이 있으면 아무것도 올리지 않고 겹친 파일을 돌려준다
export async function commitDrafts(
  token: string,
  project: Project,
  drafts: Draft[],
  message: string,
): Promise<Result> {
  for (let attempt = 1; ; attempt++) {
    const head = await fetchHead(token, project);
    const { files, clashes } = await plan(token, project, drafts, head);
    if (clashes.length > 0) {
      const from = clashes[0].draft.commit;
      const newCommits = await countCommits(token, project, from, head).catch(() => 0);
      return { clashes, newCommits };
    }
    if (files.length === 0) return { clashes: [], newCommits: 0 };
    try {
      await push(token, project, { parent: head, files, message });
      return { clashes: [], newCommits: 0 };
    } catch (error) {
      // 올리는 사이에 브랜치가 또 바뀌었으면 처음부터 다시 비교한다
      const moved = error instanceof GitHubError && /fast.forward/i.test(error.message);
      if (!moved || attempt === RETRIES) throw error;
    }
  }
}

// 고치기 시작한 커밋에서 갈라진 새 브랜치로 올린다. 겹친 곳은 나중에 GitHub에서 합칠 때 다시 보인다
export async function commitToNewBranch(
  token: string,
  project: Project,
  drafts: Draft[],
  message: string,
  parent: string,
) {
  const { files, clashes } = await plan(token, project, drafts, parent);
  for (const { draft, regions } of clashes) {
    const text = resolve(regions, regions.filter(isConflict).map((): Side => 'mine'));
    const mine = draft.base64 || draft.deleted ? draft : { ...draft, text };
    files.push(await uploadOf(token, project, mine, draft.mode));
  }
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${now.getFullYear()}${two(now.getMonth() + 1)}${two(now.getDate())}`;
  const time = `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`;
  const newBranch = `movelop-${day}-${time}`;
  await push(token, project, { parent, files, message, newBranch });
  return newBranch;
}

// 겹친 곳을 고른 뒤의 수정 내용. 새로 올라온 내용 위에서 고친 것으로 바꾸고, 남는 수정이 없으면 null
export function settle({ draft, commit, sha, theirs, regions }: Clash, sides: Side[]): Draft | null {
  if (theirs === null) {
    return sides[0] === 'mine' ? { ...draft, commit, sha: '', base: '' } : null;
  }
  if (draft.base64 || draft.deleted) {
    return sides[0] === 'mine' ? { ...draft, commit, sha, base: theirs } : null;
  }
  const text = resolve(regions, sides);
  return text === theirs ? null : { ...draft, commit, sha, base: theirs, text };
}

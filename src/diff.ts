import { diff3Merge, diffIndices } from 'node-diff3';

export type DiffLine = { kind: 'same' | 'add' | 'remove'; old: number; new: number };
export type Conflict = { kind: 'conflict'; mine: string[]; theirs: string[]; mineAt: number; theirsAt: number };
export type Region = { kind: 'ok'; lines: string[] } | Conflict;

const CONTEXT = 3;

// 바뀐 줄의 범위. 앞뒤로 같은 부분은 먼저 잘라내서 큰 파일도 빠르게 비교한다
function changesOf(a: string[], b: string[]) {
  const shortest = Math.min(a.length, b.length);
  let start = 0;
  while (start < shortest && a[start] === b[start]) start++;
  let end = 0;
  while (end < shortest - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return diffIndices(a.slice(start, a.length - end), b.slice(start, b.length - end)).map((part) => ({
    old: part.buffer1[0] + start,
    removed: part.buffer1[1],
    new: part.buffer2[0] + start,
    added: part.buffer2[1],
  }));
}

// 빈 파일은 0줄로 본다. 새 파일의 끝 줄바꿈도 한 줄로 세지 않는다
function linesOf(base: string, text: string): [string[], string[]] {
  const split = (value: string, other: string) => {
    if (value === '') return [];
    const lines = value.split('\n');
    return other === '' && value.endsWith('\n') ? lines.slice(0, -1) : lines;
  };
  return [split(base, text), split(text, base)];
}

export function countChanges(base: string, text: string) {
  let added = 0;
  let removed = 0;
  for (const part of changesOf(...linesOf(base, text))) {
    added += part.added;
    removed += part.removed;
  }
  return { added, removed };
}

// 바뀐 줄과 앞뒤 세 줄씩을 묶음으로 나눈다. 숫자는 0부터 세는 줄 위치
export function hunksOf(base: string, text: string): DiffLine[][] {
  const [a, b] = linesOf(base, text);
  const hunks: DiffLine[][] = [];
  let hunk: DiffLine[] = [];
  let old = 0; // 여기까지 보여준 이전 파일의 줄
  let next = 0;

  const same = (count: number) => {
    for (let i = 0; i < count; i++) hunk.push({ kind: 'same', old: old++, new: next++ });
  };

  const changes = changesOf(a, b);
  changes.forEach((part, index) => {
    const gap = part.old - old;
    if (index === 0 || gap > CONTEXT * 2) {
      if (index > 0) {
        same(CONTEXT);
        hunks.push(hunk);
        hunk = [];
      }
      const skip = Math.max(part.old - CONTEXT - old, 0);
      old += skip;
      next += skip;
    }
    same(part.old - old);
    for (let i = 0; i < part.removed; i++) hunk.push({ kind: 'remove', old: old++, new: next });
    for (let i = 0; i < part.added; i++) hunk.push({ kind: 'add', old, new: next++ });
  });
  if (changes.length > 0) {
    same(Math.min(CONTEXT, a.length - old));
    hunks.push(hunk);
  }
  return hunks;
}

// 빠지는 줄 없이 두 묶음을 나란히 비교한다
export function compare(a: string[], b: string[]): DiffLine[] {
  const lines: DiffLine[] = [];
  let old = 0;
  let next = 0;
  for (const part of [...changesOf(a, b), { old: a.length, removed: 0, added: 0 }]) {
    while (old < part.old) lines.push({ kind: 'same', old: old++, new: next++ });
    for (let i = 0; i < part.removed; i++) lines.push({ kind: 'remove', old: old++, new: next });
    for (let i = 0; i < part.added; i++) lines.push({ kind: 'add', old, new: next++ });
  }
  return lines;
}

// 같은 파일을 양쪽에서 고쳤을 때 합친다. 같은 곳을 다르게 고친 부분만 conflict로 남는다
export function merge(base: string, mine: string, theirs: string): Region[] {
  return diff3Merge(mine.split('\n'), base.split('\n'), theirs.split('\n'), {
    excludeFalseConflicts: true,
  }).map((region): Region =>
    region.conflict
      ? {
          kind: 'conflict',
          mine: region.conflict.a,
          theirs: region.conflict.b,
          mineAt: region.conflict.aIndex,
          theirsAt: region.conflict.bIndex,
        }
      : { kind: 'ok', lines: region.ok ?? [] },
  );
}

export type Side = 'mine' | 'theirs';

export const isConflict = (region: Region): region is Conflict => region.kind === 'conflict';

export function resolve(regions: Region[], sides: Side[]) {
  let index = 0;
  return regions
    .flatMap((region) => (isConflict(region) ? region[sides[index++]] : region.lines))
    .join('\n');
}

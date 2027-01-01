export type RepoFile = { path: string; folder: boolean; sha: string; mode: string; size: number };

export const NEW_FILE_MODE = '100644';

export type FileNode = RepoFile & { name: string; depth: number };

export const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderName = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0));

// 아직 커밋하지 않은 새 파일과 그 위의 새 폴더를 목록에 더한다
export function withAdded(files: RepoFile[], paths: string[]) {
  const known = new Set(files.map((file) => file.path));
  const added: RepoFile[] = [];
  for (const path of paths) {
    for (let at = path; at && !known.has(at); at = folderName(at)) {
      known.add(at);
      const folder = at !== path;
      added.push({ path: at, folder, sha: '', mode: folder ? '040000' : NEW_FILE_MODE, size: 0 });
    }
  }
  return [...files, ...added];
}

// 새 파일을 만들 수 없는 경로면 이유를 돌려준다
export function newPathProblem(files: RepoFile[], path: string): [string, string] | null {
  const bad = (name: string) =>
    !name || name !== name.trim() || /^\.{1,2}$|^\.git$|[\x00-\x1f\x7f\\]/i.test(name);
  if (path.split('/').some(bad)) {
    return ['쓸 수 없는 이름이에요', '폴더는 /로 나누고 맨 끝에 파일 이름을 적어 주세요.'];
  }
  const items = new Map(files.map((file) => [file.path, file]));
  if (items.has(path)) return ['이미 있는 이름이에요', '다른 이름을 적어 주세요.'];
  for (let parent = folderName(path); parent; parent = folderName(parent)) {
    if (items.get(parent)?.folder === false) {
      return ['쓸 수 없는 이름이에요', `${parent} 안에는 만들 수 없어요. 폴더가 아니라 파일이에요.`];
    }
  }
  return null;
}

// 폴더 먼저, 그다음 이름순. 검색 중에는 찾은 파일과 그 위 폴더만 모두 펼쳐서 보여준다
export function visibleFiles(files: RepoFile[], open: Set<string>, query: string) {
  const keyword = query.trim().toLowerCase();
  const found = new Set<string>();
  const children = new Map<string, RepoFile[]>();

  for (const file of files) {
    const parent = folderName(file.path);
    const siblings = children.get(parent);
    if (siblings) siblings.push(file);
    else children.set(parent, [file]);

    if (keyword && !file.folder && file.path.toLowerCase().includes(keyword)) {
      for (let path = file.path; path; path = folderName(path)) found.add(path);
    }
  }

  const rows: FileNode[] = [];
  const add = (parent: string, depth: number) => {
    const siblings = (children.get(parent) ?? [])
      .filter((file) => !keyword || found.has(file.path))
      .map((file) => ({ ...file, name: fileName(file.path), depth }))
      .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name));
    for (const file of siblings) {
      rows.push(file);
      if (file.folder && (keyword || open.has(file.path))) add(file.path, depth + 1);
    }
  };
  add('', 0);
  return rows;
}

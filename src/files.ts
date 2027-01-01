export type RepoFile = { path: string; folder: boolean; sha: string; size: number };

export type FileNode = RepoFile & { name: string; depth: number };

export const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
export const folderName = (path: string) => path.slice(0, Math.max(path.lastIndexOf('/'), 0));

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

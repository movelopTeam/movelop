// 노트북(extension)과 폰이 같이 쓰는 형식. 둘 중 하나만 고치면 서로 읽지 못한다
//
// 주고받는 것은 gzip으로 줄인 JSON의 base64다. 잠그고 푸는 것은 backup 함수가 한다

export type Kind = 'code' | 'env';
export type Device = 'laptop' | 'phone';

export type CodeFile =
  | { path: string; status: 'deleted' }
  | { path: string; status: 'added' | 'modified'; content: string; base64?: true }; // 글이 아니면 base64

// base는 GitHub에 이미 올라가 있는 커밋이다. 아직 푸시하지 않은 커밋의 변경도 files에 들어 있다.
// GitHub에 올린 것이 없으면 base는 null이고, files에 모든 파일이 added로 들어 있다
export type Code = {
  branch: string;
  base: string | null;
  files: CodeFile[];
  skipped: string[]; // 너무 크거나 비밀 파일이라 넣지 않은 것
};

export type EnvFile = { path: string; content: string };
export type EnvFiles = { files: EnvFile[] };

// 레포 밖이나 .git 안을 가리키는 경로는 받지 않는다
export const isSafePath = (path: unknown): path is string =>
  typeof path === 'string' &&
  path.length > 0 &&
  path.length <= 1_000 &&
  !/[\\\0]/.test(path) &&
  path.split('/').every((part) => part && part !== '.' && part !== '..' && part.toLowerCase() !== '.git');

export const isEnvFile = (path: string) =>
  /(^|\/)\.env(\.[^/]+)?$/i.test(path) && !/\.(example|sample|template)$/i.test(path);

export function envOf(data: any): EnvFiles {
  const files = data?.files;
  const valid = (file: any) =>
    isSafePath(file?.path) && isEnvFile(file.path) && typeof file.content === 'string';
  if (!Array.isArray(files) || !files.every(valid)) throw new Error('format');
  return { files: files.map(({ path, content }) => ({ path, content })) };
}

export function codeOf(data: any): Code {
  const valid = (file: any) =>
    isSafePath(file?.path) &&
    (file.status === 'deleted' ||
      ((file.status === 'added' || file.status === 'modified') && typeof file.content === 'string'));
  const { branch, base, files, skipped } = data ?? {};
  if (typeof branch !== 'string' || !Array.isArray(files) || !files.every(valid)) throw new Error('format');
  if (base !== null && !/^[0-9a-f]{40,64}$/.test(base)) throw new Error('format');
  return { branch, base, files, skipped: Array.isArray(skipped) ? skipped : [] };
}

import AsyncStorage from '@react-native-async-storage/async-storage';
import { read, write } from './projects';

// 아직 커밋하지 않은 수정. base는 고치기 시작할 때 commit에 있던 내용이고 sha는 그 파일의 것.
// 레포에 없는 새 파일이면 sha와 base가 비어 있다
export type Draft = {
  path: string;
  mode: string;
  commit: string;
  sha: string;
  base: string;
  text: string;
};

const prefix = (projectId: string) => `draft:${projectId}:`;

export async function loadDrafts(projectId: string): Promise<Draft[]> {
  const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix(projectId)));
  const drafts = await Promise.all(keys.map((key) => read<Draft>(key)));
  return drafts
    .filter((draft) => draft !== null)
    .sort((a, b) => a.path.localeCompare(b.path));
}

export const saveDraft = (projectId: string, draft: Draft) =>
  write(prefix(projectId) + draft.path, draft);

export const removeDraft = (projectId: string, path: string) =>
  AsyncStorage.removeItem(prefix(projectId) + path).catch(() => {});

// 받아온 글자를 다시 저장했을 때 원본과 똑같은 파일인지. 한글 EUC-KR이나 BOM이 있는 파일은 달라져서 고칠 수 없다
export function isEditable(text: string, size: number) {
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code < 0xdc00) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes === size;
}

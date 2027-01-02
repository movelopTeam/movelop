import type { Draft } from '../drafts';
import type { EnvFile } from '../handoff/format';
import { pack } from '../handoff/server';

// 터미널에 넣을 것. env가 null이면 아직 받지 못한 것이라 Codespace의 .env를 건드리지 않는다
export type Files = {
  branch: string;
  home: string; // 레포의 기본 브랜치
  drafts: Draft[];
  env: EnvFile[] | null;
};

// 터미널에서도 같은 곳을 고친 파일을 어떻게 할지
export type Choice = { force?: string[]; keep?: string[] };

export type Placed = { clashes: string[]; failed: string[]; error?: true };

const PART = 200_000;
const LINK = '120000'; // 바로 가기 파일은 글을 그대로 쓰면 안 된다

// 한 번에 보내기에 너무 커지지 않게 나눈 메시지
export function placeMessages({ branch, home, drafts, env }: Files, choice: Choice): string[] {
  const files = [
    ...drafts
      .filter(({ mode }) => mode !== LINK)
      .map(({ path, mode, sha, text, base64, deleted }) => ({
        path,
        mode,
        sha,
        text: deleted ? null : text,
        base64: !!base64,
      })),
    ...(env ?? []).map(({ path, content }) => ({ path, text: content, env: true })),
  ];
  const data = pack({ branch, home, files, env: env !== null, ...choice });
  const messages: string[] = [];
  for (let i = 0; i < data.length; i += PART) {
    const last = i + PART >= data.length;
    messages.push(JSON.stringify({ put: data.slice(i, i + PART), last }));
  }
  return messages;
}

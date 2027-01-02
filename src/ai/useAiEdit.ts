import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { compare } from '../diff';
import { bodyOf } from '../editor';
import type { Selection } from '../selection';
import {
  AIError,
  askAi,
  isSecret,
  OWN_CONTEXT,
  type Reason,
  replacementOf,
  requestOf,
} from './edit';
import { FREE_CONTEXT, type Turn } from './prompt';
import { loadChoice } from './settings';

type Asking = { selection: Selection; request: string };
// at은 고른 첫 줄. lines는 그 자리에 들어갈 줄과 빠질 줄
export type Suggestion = {
  at: number;
  lines: ReturnType<typeof compare>;
  text: string; // 적용했을 때의 파일 전체
  summary: string;
};

type Told = Exclude<Reason, 'limit' | 'login'>;

const MESSAGES: Record<Told, [string, string]> = {
  key: ['API 키를 쓸 수 없어요', 'AI 설정에서 키를 확인해 주세요.'],
  credit: ['API 키 한도를 넘었어요', '내 API 키의 한도나 잔액을 확인해 주세요.'],
  busy: ['지금은 답을 받을 수 없어요', '요청이 많아요. 잠시 후 다시 시도해 주세요.'],
  closed: ['이 계정은 무료 AI를 쓸 수 없어요', 'AI 설정에서 내 API 키를 추가해 주세요.'],
  too_long: ['고른 코드가 너무 길어요', '더 짧게 골라서 다시 요청해 주세요.'],
  failed: ['답을 받지 못했어요', '잠시 후 다시 시도해 주세요.'],
};

export const alertReason = (reason: Told) => Alert.alert(...MESSAGES[reason]);
export const alertNoChange = () =>
  Alert.alert('바꾼 곳이 없어요', '요청을 더 자세히 써서 다시 보내 주세요.');

// 비밀번호나 키가 들어 있을 파일이면 알리고 막는다
export function blockSecret(path: string) {
  if (!isSecret(path)) return false;
  Alert.alert('AI에 보낼 수 없는 파일이에요', '비밀번호나 키가 들어 있을 수 있어요.');
  return true;
}

type Props = {
  token: string;
  path: string;
  code: string | null;
  lines: string[];
  onAnswer: (turn: Turn) => void; // 질문이었으면 답을 보여줄 창을 연다
  onSettings: () => void;
  onExpired: () => void;
};

// 고른 코드에 대한 AI 요청 한 번: 입력 → 기다림 → 결과
export function useAiEdit({ token, path, code, lines, onAnswer, onSettings, onExpired }: Props) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [limited, setLimited] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef(''); // 닫았다 다시 열어도 쓰던 글이 남아 있게 한다
  const running = useRef<AbortController | null>(null);

  // 기다리기만 그만둔다. 쓰던 요청은 그대로 둔다
  const stop = () => {
    running.current?.abort();
    running.current = null;
    setBusy(false);
  };

  const close = () => {
    stop();
    setAsking(null);
    setSuggestion(null);
    setLimited(false);
  };

  // 기다리는 사이 파일이 바뀌면 줄이 어긋나서 답을 쓸 수 없다
  const reset = useRef(close);
  reset.current = close;
  useEffect(() => () => reset.current(), [code]);

  const open = (selection: Selection) => {
    if (blockSecret(path)) return;
    setAsking({ selection, request: request.current });
  };

  const send = async () => {
    if (!asking || running.current || !request.current.trim()) return;
    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setBusy(true);
    try {
      const choice = await loadChoice();
      if (signal.aborted) return;
      if (!choice) return onSettings();
      const { selection } = asking;
      const limit = choice === 'free' ? FREE_CONTEXT : OWN_CONTEXT;
      const edit = requestOf(path, lines, selection, request.current.trim(), limit);
      const answer = await askAi<'edit'>(choice, token, { kind: 'edit', ...edit }, signal);
      if (signal.aborted) return;
      if (answer.type === 'answer') {
        const question = request.current.trim();
        request.current = '';
        setAsking(null);
        onAnswer({ question, answer: answer.answer });
        return;
      }

      const from = selection.from.line;
      const to = selection.to.line + 1;
      const old = lines.slice(from, to);
      const added = replacementOf(lines, selection, answer.code);
      const changes = compare(old.map(bodyOf), added.map(bodyOf));
      if (changes.every(({ kind }) => kind === 'same')) {
        alertNoChange();
        return;
      }
      setSuggestion({
        at: from,
        lines: changes,
        text: [...lines.slice(0, from), ...added, ...lines.slice(to)].join('\n'),
        summary: answer.summary,
      });
      setAsking(null);
      request.current = '';
    } catch (error) {
      if (signal.aborted) return;
      const reason = error instanceof AIError ? error.reason : 'failed';
      if (reason === 'login') onExpired();
      else if (reason === 'limit') setLimited(true);
      else alertReason(reason);
    } finally {
      if (running.current === controller) {
        running.current = null;
        setBusy(false);
      }
    }
  };

  return {
    asking,
    suggestion,
    limited,
    busy,
    open,
    stop,
    close,
    send,
    type: (text: string) => {
      request.current = text;
    },
    closeLimit: () => setLimited(false),
    addKey: () => {
      setLimited(false);
      onSettings();
    },
  };
}

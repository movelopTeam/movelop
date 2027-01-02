import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { Draft } from '../drafts';
import { withAdded, type RepoFile } from '../files';
import { type FileList, GitHubError } from '../github';
import type { Project } from '../projects';
import { AIError, askAi, OWN_CONTEXT } from './edit';
import { applyEdits, askableFiles, type Change, fitting, loadSource } from './files';
import { FREE_FILES, FREE_PATHS, MAX_ANSWER, MAX_FILES, MAX_TALK, type Turn } from './prompt';
import { loadChoice } from './settings';
import { alertNoChange, alertReason, blockSecret } from './useAiEdit';

export type Scope = 'file' | 'project';
type Target = { file: RepoFile; commit: string };
type Opened = { target: Target | null; scope: Scope }; // 파일 목록에서 열면 target이 없다
type Result = { request: string; summary: string; changes: Change[] };

type Props = {
  token: string;
  project: Project;
  drafts: Draft[];
  list: () => FileList | null;
  onApply: (drafts: Draft[]) => void;
  onSettings: () => void;
  onExpired: () => void;
};

// 파일 하나나 프로젝트 전체에 대한 AI 요청: 입력 → (볼 파일 고르기) → 기다림 → 결과나 답
export function useAiFiles({ token, project, drafts, list, onApply, onSettings, onExpired }: Props) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [waiting, setWaiting] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [talk, setTalk] = useState<Turn[]>([]); // 창을 닫으면 지운다
  const [limited, setLimited] = useState(false);
  const request = useRef(''); // 닫았다 다시 열어도 쓰던 글이 남아 있게 한다
  const running = useRef<AbortController | null>(null);

  const stop = () => {
    running.current?.abort();
    running.current = null;
    setWaiting(null);
  };
  const close = () => {
    stop();
    setOpened(null);
    setResult(null);
    setTalk([]);
    setLimited(false);
  };
  useEffect(() => () => running.current?.abort(), []);

  const send = async () => {
    const files = list();
    const text = request.current.trim();
    if (!opened || running.current || !text || !files) return;
    const { target, scope } = opened;
    if (scope === 'file' && target && blockSecret(target.file.path)) return;

    const controller = new AbortController();
    const { signal } = controller;
    running.current = controller;
    setWaiting(scope === 'file' ? '답을 준비하고 있어요' : '파일을 찾고 있어요');
    try {
      const choice = await loadChoice();
      if (signal.aborted) return;
      if (!choice) {
        close();
        onSettings();
        return;
      }
      const earlier = talk
        .slice(-MAX_TALK)
        .map(({ question, answer }) => ({ question, answer: answer.slice(0, MAX_ANSWER) }));
      const limit = choice === 'free' ? FREE_FILES : OWN_CONTEXT;
      const load = (file: RepoFile, commit: string) =>
        loadSource(token, project, file, commit, drafts.find((draft) => draft.path === file.path));

      let picked: Target[];
      if (scope === 'file' && target) {
        picked = [target];
      } else {
        const all = askableFiles(files.files, drafts);
        let chosen = all;
        // 작은 프로젝트는 고르지 않고 모두 보낸다
        if (all.length > MAX_FILES || all.reduce((sum, { size }) => sum + size, 0) > limit) {
          const paths = all.map(({ path, size }) => `${path} ${size}`).join('\n');
          if (paths.length > (choice === 'free' ? FREE_PATHS : OWN_CONTEXT)) {
            Alert.alert('프로젝트가 너무 커요', '고칠 파일을 열고 이 파일로 요청해 주세요.');
            return;
          }
          const open = target?.file.path ?? '';
          const answer = await askAi<'pick'>(
            choice,
            token,
            { kind: 'pick', paths, open, limit, talk: earlier, request: text },
            signal,
          );
          const byPath = new Map(all.map((file) => [file.path, file]));
          chosen = [...new Set(answer.paths)].flatMap((path) => byPath.get(path) ?? []);
        }
        picked = chosen.slice(0, MAX_FILES).map((file) => ({ file, commit: files.commit }));
      }
      if (signal.aborted) return;
      setWaiting('답을 준비하고 있어요');

      const loaded = (
        await Promise.all(picked.map(({ file, commit }) => load(file, commit)))
      ).filter((source) => source !== null);
      if (signal.aborted) return;
      const sources = fitting(loaded, limit);
      if (picked.length > 0 && sources.length === 0) {
        if (loaded.length > 0) Alert.alert('파일이 너무 길어요', '고칠 부분만 골라서 요청해 주세요.');
        else Alert.alert('고칠 수 없는 파일이에요', 'UTF-8로 저장된 글자 파일만 고칠 수 있어요.');
        return;
      }

      const creates = scope === 'project';
      const answer = await askAi<'files'>(
        choice,
        token,
        {
          kind: 'files',
          files: sources.map((source) => ({ path: source.path, text: source.text })),
          creates,
          talk: earlier,
          request: text,
        },
        signal,
      );
      if (signal.aborted) return;
      if (answer.type === 'answer') {
        request.current = '';
        setTalk([...talk, { question: text, answer: answer.answer }]);
        return;
      }
      const added = drafts.filter((draft) => !draft.sha).map((draft) => draft.path);
      const repo = { files: withAdded(files.files, added), commit: files.commit };
      const changes = applyEdits(sources, answer.edits, creates ? repo : undefined);
      if (changes.length === 0) {
        alertNoChange();
        return;
      }
      setResult({ request: text, summary: answer.summary, changes });
      request.current = '';
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof GitHubError && error.status === 401) return onExpired();
      const reason = error instanceof AIError ? error.reason : 'failed';
      if (reason === 'login') onExpired();
      else if (reason === 'limit') setLimited(true);
      else alertReason(reason);
    } finally {
      if (running.current === controller) {
        running.current = null;
        setWaiting(null);
      }
    }
  };

  return {
    opened,
    waiting,
    result,
    talk,
    limited,
    request: request.current,
    open: (target: Target | null) => setOpened({ target, scope: target ? 'file' : 'project' }),
    // 고른 코드에 물어본 답을 이어서 보여준다
    openAnswer: (target: Target, turn: Turn) => {
      setTalk([turn]);
      setOpened({ target, scope: 'file' });
    },
    setScope: (scope: Scope) => setOpened((now) => now && { ...now, scope }),
    type: (text: string) => {
      request.current = text;
    },
    send,
    stop,
    close,
    cancel: () => (talk.length > 0 ? setResult(null) : close()),
    closeLimit: () => setLimited(false),
    addKey: () => {
      close();
      onSettings();
    },
    apply: () => {
      if (result) onApply(result.changes.map(({ draft }) => draft));
      close();
    },
  };
}

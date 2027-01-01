import { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { CommitSheet } from '../components/CommitSheet';
import { ConflictSheet } from '../components/ConflictSheet';
import { Sheet } from '../components/Sheet';
import { commitDrafts, commitToNewBranch, PathTakenError, type Result, settle } from '../commit';
import type { Side } from '../diff';
import { type Draft, loadDrafts, removeDraft, saveDraft } from '../drafts';
import { NEW_FILE_MODE, type RepoFile } from '../files';
import { GitHubError } from '../github';
import { mediaKind } from '../media';
import type { Project } from '../projects';
import { ChangesScreen } from './ChangesScreen';
import { CodeScreen } from './CodeScreen';
import { ConflictScreen } from './ConflictScreen';
import { DiffScreen } from './DiffScreen';
import { FilesScreen } from './FilesScreen';
import { MediaScreen } from './MediaScreen';

type Props = {
  token: string;
  project: Project;
  onAiSettings: () => void;
  onBack: () => void;
  onExpired: () => void;
};

// asCode는 SVG를 이미지가 아니라 코드로 열었다는 뜻
type Opened = { file: RepoFile; commit: string; created?: boolean; asCode?: boolean };

// 한 프로젝트의 작업 화면 묶음. 새로 연 화면을 앞 화면 위에 겹쳐서 돌아왔을 때 스크롤이 그대로 있다
export function WorkScreen({ token, project, onAiSettings, onBack, onExpired }: Props) {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [version, setVersion] = useState(0);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [changesOpen, setChangesOpen] = useState(false);
  const [diffPath, setDiffPath] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'commit' | 'conflict' | null>(null);
  const [message, setMessage] = useState('');
  const [conflict, setConflict] = useState<Result | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadDrafts(project.id)
      .catch(() => [])
      .then(setDrafts);
  }, [project.id]);

  const open = useCallback((file: RepoFile, commit: string) => setOpened({ file, commit }), []);
  const showChanges = useCallback(() => setChangesOpen(true), []);

  const list = drafts ?? [];

  const create = (path: string, commit: string) => {
    const draft = { path, mode: NEW_FILE_MODE, commit, sha: '', base: '', text: '' };
    saveDraft(project.id, draft);
    setDrafts((now) => sorted([...(now ?? []), draft]));
    const file = { path, folder: false, sha: '', mode: NEW_FILE_MODE, size: 0 };
    setOpened({ file, commit, created: true });
  };

  const restore = (path: string) => {
    removeDraft(project.id, path);
    setDrafts((now) => (now ?? []).filter((draft) => draft.path !== path));
  };

  const save = (base: string, text: string) => {
    if (!opened) return;
    const { file, commit } = opened;
    const sha = list.find((draft) => draft.path === file.path)?.sha ?? file.sha;
    if (text === base && sha) {
      restore(file.path);
      return;
    }
    setDrafts((now) => {
      const before = (now ?? []).find((draft) => draft.path === file.path);
      const draft = before
        ? { ...before, text }
        : { path: file.path, mode: file.mode, commit, sha: file.sha, base, text };
      saveDraft(project.id, draft);
      return sorted([...(now ?? []).filter((other) => other.path !== file.path), draft]);
    });
  };

  const finish = async (sent: Draft[]) => {
    await Promise.all(sent.map((draft) => removeDraft(project.id, draft.path)));
    setDrafts([]);
    setMessage('');
    setConflict(null);
    setChoosing(false);
    setSheet(null);
    setDiffPath(null);
    setChangesOpen(false);
    setOpened(null);
    setVersion((value) => value + 1);
  };

  const showError = (error: unknown, sent: Draft[]) => {
    const status = error instanceof GitHubError ? error.status : 0;
    const reason = error instanceof Error ? error.message : '';
    const title = '올리지 못했어요';
    if (status === 401) {
      onExpired();
    } else if (error instanceof PathTakenError) {
      Alert.alert(title, `${error.message} 자리에 그 사이 같은 이름의 파일이나 폴더가 생겼어요.`);
    } else if (/workflow/i.test(reason) || (status === 404 && hasWorkflow(sent))) {
      Alert.alert(title, 'GitHub Actions 설정 파일은 앱에서 올릴 수 없어요.');
    } else if (status === 422 && /protect|rule|pull request/i.test(reason)) {
      Alert.alert(title, `${project.branch}에 바로 올리지 못하게 막아둔 레포예요.`, [
        { text: '취소', style: 'cancel' },
        { text: '새 브랜치로 푸시', onPress: () => submitNewBranch(sent) },
      ]);
    } else if ((status === 403 && !/rate limit/i.test(reason)) || status === 404) {
      Alert.alert(title, '이 레포에 올릴 권한이 없어요.');
    } else {
      Alert.alert(title, '고친 내용은 그대로 있어요. 잠시 후 다시 시도해 주세요.');
    }
  };

  const submit = async (sent: Draft[]) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await commitDrafts(token, project, sent, message.trim());
      if (result.clashes.length > 0) {
        setConflict(result);
        setChoosing(false);
        setSheet('conflict');
      } else {
        await finish(sent);
      }
    } catch (error) {
      showError(error, sent);
    }
    setBusy(false);
  };

  const submitNewBranch = async (sent: Draft[]) => {
    setBusy(true);
    try {
      const parent = (conflict?.clashes[0]?.draft ?? sent[0]).commit;
      const branch = await commitToNewBranch(token, project, sent, message.trim(), parent);
      await finish(sent);
      Alert.alert('새 브랜치에 올렸어요', `${branch}\nGitHub에서 ${project.branch}에 합쳐 주세요.`);
    } catch (error) {
      showError(error, sent);
    }
    setBusy(false);
  };

  // 고른 결과를 새로 올라온 내용 위의 수정으로 바꿔 저장한 뒤 다시 올린다
  const submitChoices = async (sides: Side[][]) => {
    if (!conflict || busy) return;
    const paths = conflict.clashes.map((clash) => clash.draft.path);
    const next = list.filter((draft) => !paths.includes(draft.path));
    conflict.clashes.forEach((clash, index) => {
      const draft = settle(clash, sides[index]);
      if (draft) {
        saveDraft(project.id, draft);
        next.push(draft);
      } else {
        removeDraft(project.id, paths[index]);
      }
    });
    setDrafts(sorted(next));
    await submit(next);
  };

  const diff = list.find((draft) => draft.path === diffPath);
  const openedDraft = list.find((draft) => draft.path === opened?.file.path);
  const found = opened ? mediaKind(opened.file.path) : null;
  // 앱에서 만든 파일은 글자라서 SVG가 아니면 코드로 연다
  const kind = found === 'svg' || opened?.file.sha ? found : null;
  const close = () => setOpened(null);

  return (
    <View style={styles.fill}>
      <FilesScreen
        token={token}
        project={project}
        drafts={list}
        version={version}
        onOpen={open}
        onCreate={create}
        onChanges={showChanges}
        onBack={onBack}
        onExpired={onExpired}
      />
      {opened && drafts && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
          {kind && !opened.asCode && !opened.created ? (
            <MediaScreen
              token={token}
              project={project}
              file={opened.file}
              kind={kind}
              draft={openedDraft}
              changes={list.length}
              onCode={() => setOpened({ ...opened, asCode: true })}
              onChanges={showChanges}
              onBack={close}
              onExpired={onExpired}
            />
          ) : (
            <CodeScreen
              token={token}
              project={project}
              file={opened.file}
              draft={openedDraft}
              changes={list.length}
              created={opened.created}
              onSave={save}
              onAiSettings={onAiSettings}
              onChanges={showChanges}
              onBack={opened.asCode ? () => setOpened({ ...opened, asCode: false }) : close}
              onExpired={onExpired}
            />
          )}
        </View>
      )}
      {changesOpen && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
          <ChangesScreen
            branch={project.branch}
            drafts={list}
            onOpen={setDiffPath}
            onCommit={() => setSheet('commit')}
            onBack={() => setChangesOpen(false)}
          />
        </View>
      )}
      {diff && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
          <DiffScreen
            draft={diff}
            onRestore={() => {
              restore(diff.path);
              setDiffPath(null);
              if (!diff.sha && opened?.file.path === diff.path) setOpened(null);
            }}
            onBack={() => setDiffPath(null)}
          />
        </View>
      )}
      {choosing && conflict && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
          <ConflictScreen
            branch={project.branch}
            clashes={conflict.clashes}
            busy={busy}
            onSubmit={submitChoices}
            onBack={() => {
              if (!busy) setChoosing(false);
            }}
          />
        </View>
      )}
      {sheet && (
        <Sheet
          onClose={() => {
            if (!busy) setSheet(null);
          }}
        >
          {sheet === 'conflict' && conflict ? (
            <ConflictSheet
              branch={project.branch}
              result={conflict}
              busy={busy}
              onChoose={() => {
                setSheet(null);
                setChoosing(true);
              }}
              onNewBranch={() => submitNewBranch(list)}
            />
          ) : (
            <CommitSheet
              branch={project.branch}
              message={message}
              busy={busy}
              onMessage={setMessage}
              onSubmit={() => submit(list)}
              onClose={() => setSheet(null)}
            />
          )}
        </Sheet>
      )}
    </View>
  );
}

const sorted = (drafts: Draft[]) => drafts.sort((a, b) => a.path.localeCompare(b.path));

const hasWorkflow = (drafts: Draft[]) =>
  drafts.some((draft) => draft.path.startsWith('.github/workflows/'));

const styles = StyleSheet.create({ fill: { flex: 1 } });

import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CodeEditor, type EditStart } from '../components/CodeEditor';
import {
  CodeLine,
  CodeList,
  colAt,
  LINE,
  longestOf,
  markOf,
  MAX_WIDTH,
  numberWidthOf,
  widthOf,
} from '../components/CodeList';
import { EditButton, HeaderButton } from '../components/HeaderButton';
import { SelectionLayer } from '../components/SelectionLayer';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import { type Draft, isEditable } from '../drafts';
import { bodyOf, type Cursor } from '../editor';
import { fileName, folderName, type RepoFile } from '../files';
import { fetchCode, GitHubError } from '../github';
import { highlight, TAB } from '../highlight';
import type { Project } from '../projects';
import { extend, selectAt, selectedText, type Selection } from '../selection';
import { colors } from '../theme';
import { useBack } from './useBack';

const MAX_SIZE = 1_000_000;
const MAX_EDIT_SIZE = 500_000;
const SYMLINK = '120000';

type Props = {
  token: string;
  project: Project;
  file: RepoFile;
  draft?: Draft;
  changes: number;
  created?: boolean; // 방금 만든 파일이라 바로 고치기 시작한다
  onSave: (base: string, text: string) => void;
  onChanges: () => void;
  onBack: () => void;
  onExpired: () => void;
};

export function CodeScreen({
  token,
  project,
  file,
  draft,
  changes,
  created = false,
  onSave,
  onChanges,
  onBack,
  onExpired,
}: Props) {
  const insets = useSafeAreaInsets();
  const [fetched, setFetched] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [original, setOriginal] = useState(created ? '' : null); // 고치기 시작할 때의 내용
  const [start, setStart] = useState<EditStart | undefined>(
    created ? { from: { line: 0, col: 0 }, to: { line: 0, col: 0 } } : undefined,
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [dragging, setDragging] = useState(false);
  const { width } = useWindowDimensions();
  const view = useRef({ top: 0, left: 0, height: 0 });

  const base = draft?.base ?? fetched;
  const code = draft?.text ?? fetched;
  const needed = code === null;

  useEffect(() => {
    if (!needed) return;
    let active = true;
    const load = async () => {
      if (file.size > MAX_SIZE) return setMessage('파일이 너무 커서 열 수 없어요');
      try {
        const source = await fetchCode(token, project, file.sha);
        if (!active) return;
        if (source.includes('\0')) setMessage('코드 파일이 아니라서 열 수 없어요');
        else setFetched(source);
      } catch (error) {
        if (!active) return;
        if (error instanceof GitHubError && error.status === 401) onExpired();
        else setMessage('파일을 불러오지 못했어요');
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [needed, token, project, file, onExpired]);

  const cancel = () => {
    if (original === null || base === null) return;
    const discard = () => {
      onSave(base, original);
      setOriginal(null);
    };
    Alert.alert('수정을 취소할까요?', '이번에 고친 내용이 사라져요.', [
      { text: '계속 수정', style: 'cancel' },
      { text: '수정 취소', style: 'destructive', onPress: discard },
    ]);
  };

  useBack(original !== null ? cancel : selection ? () => setSelection(null) : onBack);

  const editing = original !== null;
  const lines = useMemo(() => {
    if (code === null || editing) return null;
    const all = highlight(file.path, code);
    return all.length > 1 && all[all.length - 1].length === 0 ? all.slice(0, -1) : all;
  }, [file.path, code, editing]);
  const longest = useMemo(() => longestOf(lines ?? []), [lines]);
  const numberWidth = numberWidthOf(lines?.length ?? 0);
  const firstLine = Math.round(view.current.top / LINE);
  const codeLeft = numberWidth + 7;
  const source = useMemo(() => (code ?? '').split('\n'), [code]);

  const edit = (from?: EditStart) => {
    if (code === null || base === null) return;
    if (file.size > MAX_EDIT_SIZE) {
      Alert.alert('고칠 수 없는 파일이에요', '파일이 너무 커요.');
    } else if (file.mode === SYMLINK || (!draft && !isEditable(base, file.size))) {
      Alert.alert('고칠 수 없는 파일이에요', 'UTF-8로 저장된 글자 파일만 고칠 수 있어요.');
    } else if (longest * 8.5 > MAX_WIDTH - 200 || code.includes(TAB)) {
      Alert.alert('고칠 수 없는 파일이에요', '한 줄이 너무 길거나 특수한 빈칸이 있어요.');
    } else {
      setStart(from);
      setSelection(null);
      setOriginal(code);
    }
  };

  const hold = (line: number, pageX: number) => {
    const body = bodyOf(source[line]);
    const x = pageX + view.current.left - codeLeft;
    const onCode = pageX >= numberWidth && x < widthOf(body);
    // 가장 가까운 글자 사이가 아니라 누른 글자 자체를 찾는다
    const near = colAt(body, x);
    const col = widthOf(body.slice(0, near)) > x ? near - 1 : near;
    setSelection(selectAt(source, line, onCode ? Math.max(col, 0) : null));
  };

  const move = (end: 'from' | 'to', at: Cursor) =>
    setSelection((now) => now && extend(source, now, end, at));

  const copy = () => {
    if (selection) Clipboard.setStringAsync(selectedText(source, selection)).catch(() => {});
    setSelection(null);
  };

  const paste = async () => {
    const copied = await Clipboard.getStringAsync().catch(() => '');
    if (selection && copied) edit({ from: selection.from, to: selection.to, paste: copied });
  };

  const markedOn = (line: number) =>
    selection && !selection.whole ? markOf(source, selection, line) : undefined;

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      {editing && base !== null ? (
        <CodeEditor
          path={file.path}
          title={fileName(file.path)}
          text={original}
          firstLine={firstLine}
          start={start}
          onChange={(text) => onSave(base, text)}
          onCancel={(changed) => (changed ? cancel() : setOriginal(null))}
          onDone={(text, line) => {
            view.current = { top: line * LINE, left: 0, height: 0 };
            onSave(base, text);
            setOriginal(null);
          }}
        />
      ) : (
        <>
          <WorkHeader
            title={fileName(file.path)}
            subtitle={folderName(file.path)}
            onBack={onBack}
          >
            {lines && <EditButton onPress={() => edit()} />}
            {changes > 0 && <HeaderButton label={`변경 ${changes}`} onPress={onChanges} />}
          </WorkHeader>
          {lines ? (
            <CodeList
              data={lines}
              longest={longest}
              numberWidth={numberWidth}
              firstLine={firstLine}
              paddingBottom={insets.bottom + 24}
              extraData={selection}
              locked={dragging}
              onTop={(y) => {
                view.current.top = Math.max(y, 0);
              }}
              onLeft={(x) => {
                view.current.left = Math.max(x, 0);
              }}
              onHeight={(height) => {
                view.current.height = height;
              }}
              header={
                selection ? (
                  <SelectionLayer
                    lines={source}
                    selection={selection}
                    codeLeft={codeLeft}
                    view={() => {
                      const { top, left, height } = view.current;
                      return { top, left, width, height: height - insets.bottom };
                    }}
                    onMove={move}
                    onDragging={setDragging}
                    onCopy={copy}
                    onPaste={paste}
                    onEdit={() => edit({ from: selection.from, to: selection.to })}
                  />
                ) : undefined
              }
              renderItem={(tokens, index, pin) => (
                <Pressable
                  accessibilityLabel={`${index + 1}번째 줄 ${source[index]}`}
                  onPress={() => setSelection(null)}
                  onLongPress={(event) => hold(index, event.nativeEvent.pageX)}
                >
                  <CodeLine
                    label={String(index + 1)}
                    tokens={tokens}
                    numberWidth={numberWidth}
                    pin={pin}
                    background={
                      selection?.whole && index >= selection.from.line && index <= selection.to.line
                        ? colors.activeLine
                        : undefined
                    }
                    marked={markedOn(index)}
                  />
                </Pressable>
              )}
            />
          ) : message ? (
            <Text style={styles.message}>{message}</Text>
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.sub} />
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  message: {
    marginTop: 60,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  loading: { marginTop: 60 },
});

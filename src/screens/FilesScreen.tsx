import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileRow } from '../components/FileRow';
import { HeaderButton } from '../components/HeaderButton';
import { NewFileIcon, SearchIcon } from '../components/Icons';
import { NameSheet } from '../components/NameSheet';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import type { Draft } from '../drafts';
import {
  type FileNode,
  folderName,
  newPathProblem,
  type RepoFile,
  visibleFiles,
  withAdded,
} from '../files';
import { fetchFiles, type FileList, GitHubError } from '../github';
import type { Project } from '../projects';
import { colors, gutter, inputFont } from '../theme';
import { useBack } from './useBack';

type Props = {
  token: string;
  project: Project;
  drafts: Draft[];
  version: number; // 커밋하면 커져서 목록을 다시 불러온다
  onOpen: (file: RepoFile, commit: string) => void;
  onCreate: (path: string, commit: string) => void;
  onChanges: () => void;
  onBack: () => void;
  onExpired: () => void;
};

export function FilesScreen({
  token,
  project,
  drafts,
  version,
  onOpen,
  onCreate,
  onChanges,
  onBack,
  onExpired,
}: Props) {
  const insets = useSafeAreaInsets();
  const [list, setList] = useState<FileList | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const recent = useRef(''); // 마지막으로 펼친 폴더. 새 파일의 위치로 먼저 적어 둔다
  const active = useRef(true);

  const load = useCallback(async () => {
    try {
      const next = await fetchFiles(token, project);
      if (!active.current) return;
      setList(next);
      setFailed(false);
    } catch (error) {
      if (!active.current) return;
      if (error instanceof GitHubError && error.status === 401) onExpired();
      else setFailed(true);
    }
  }, [token, project, onExpired]);

  useEffect(() => {
    active.current = true;
    load();
    return () => {
      active.current = false;
    };
  }, [load, version]);

  useBack(onBack);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const press = useCallback(
    (file: FileNode) => {
      if (!file.folder) {
        if (list) onOpen(file, list.commit);
        return;
      }
      recent.current = open.has(file.path) ? folderName(file.path) : file.path;
      setOpen((current) => {
        const next = new Set(current);
        if (!next.delete(file.path)) next.add(file.path);
        return next;
      });
    },
    [list, open, onOpen],
  );

  const searching = query.trim() !== '';
  const files = useMemo(() => {
    const added = drafts.filter((draft) => !draft.sha).map((draft) => draft.path);
    return list && withAdded(list.files, added);
  }, [list, drafts]);
  const rows = useMemo(() => visibleFiles(files ?? [], open, query), [files, open, query]);
  const changed = useMemo(() => {
    const paths = new Map<string, 'changed' | 'added'>();
    for (const draft of drafts) {
      for (let path = draft.path; path; path = folderName(path)) {
        paths.set(path, draft.sha ? 'changed' : 'added');
      }
    }
    return paths;
  }, [drafts]);

  const create = async (path: string) => {
    if (!list || !files) return;
    const problem = newPathProblem(files, path);
    if (problem) {
      Alert.alert(...problem);
      return;
    }
    setCreating(false);
    setQuery('');
    setOpen((current) => {
      const next = new Set(current);
      for (let at = folderName(path); at; at = folderName(at)) next.add(at);
      return next;
    });
    onCreate(path, list.commit);
  };

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title={project.name} subtitle={project.branch} onBack={onBack}>
        {!!list?.commit && (
          <HeaderButton label="새 파일" onPress={() => setCreating(true)}>
            <NewFileIcon />
          </HeaderButton>
        )}
        {drafts.length > 0 && <HeaderButton label={`변경 ${drafts.length}`} onPress={onChanges} />}
      </WorkHeader>
      <View style={styles.search}>
        <SearchIcon />
        <TextInput
          style={[styles.searchInput, { fontFamily: inputFont(query) }]}
          value={query}
          onChangeText={setQuery}
          placeholder="파일 검색"
          placeholderTextColor={colors.placeholder}
          accessibilityLabel="파일 검색"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>
      <FlatList
        style={styles.list}
        contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
        data={failed && !files ? [] : rows}
        keyExtractor={(file) => file.path}
        getItemLayout={(_, index) => ({ length: 38, offset: 38 * index, index })}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.sub} />
        }
        ListEmptyComponent={
          files ? (
            <Text style={styles.message}>{searching ? '검색 결과가 없어요' : '아직 파일이 없어요'}</Text>
          ) : failed ? (
            <Text style={styles.message}>파일을 불러오지 못했어요</Text>
          ) : (
            <ActivityIndicator style={styles.loading} color={colors.sub} />
          )
        }
        renderItem={({ item }) => (
          <FileRow
            file={item}
            open={searching || open.has(item.path)}
            mark={changed.get(item.path)}
            onPress={press}
          />
        )}
      />
      {creating && (
        <NameSheet
          title="새 파일"
          label="파일 이름"
          placeholder="app.ts"
          submitLabel="만들기"
          initialName={recent.current && `${recent.current}/`}
          maxLength={500}
          onSubmit={create}
          onClose={() => setCreating(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  search: {
    marginTop: 16,
    marginHorizontal: gutter,
    height: 44,
    paddingLeft: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    backgroundColor: colors.field,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    outlineStyle: 'solid',
    outlineWidth: 0,
    height: 44,
    paddingVertical: 0,
    paddingRight: 12,
    fontSize: 16,
    color: colors.text,
  },
  list: { flex: 1, marginTop: 12 },
  message: {
    marginTop: 44,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  loading: { marginTop: 44 },
});

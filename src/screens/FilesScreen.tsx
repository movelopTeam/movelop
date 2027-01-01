import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  RefreshControl,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FileRow } from '../components/FileRow';
import { SearchIcon } from '../components/Icons';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import { type FileNode, type RepoFile, visibleFiles } from '../files';
import { fetchFiles, GitHubError } from '../github';
import type { Project } from '../projects';
import { colors, gutter, inputFont } from '../theme';

type Props = {
  token: string;
  project: Project;
  onOpen: (file: RepoFile) => void;
  onBack: () => void;
  onExpired: () => void;
};

export function FilesScreen({ token, project, onOpen, onBack, onExpired }: Props) {
  const insets = useSafeAreaInsets();
  const [files, setFiles] = useState<RepoFile[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<string>>(new Set());
  const active = useRef(true);

  const load = useCallback(async () => {
    try {
      const next = await fetchFiles(token, project);
      if (!active.current) return;
      setFiles(next);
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
  }, [load]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const press = useCallback(
    (file: FileNode) => {
      if (!file.folder) {
        onOpen(file);
        return;
      }
      setOpen((current) => {
        const next = new Set(current);
        if (!next.delete(file.path)) next.add(file.path);
        return next;
      });
    },
    [onOpen],
  );

  const searching = query.trim() !== '';
  const rows = useMemo(() => visibleFiles(files ?? [], open, query), [files, open, query]);

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title={project.name} subtitle={project.branch} onBack={onBack} />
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
          <FileRow file={item} open={searching || open.has(item.path)} onPress={press} />
        )}
      />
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

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  type HostInstance,
  Image,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { ChevronDownIcon, PlusIcon, SearchIcon } from '../components/Icons';
import { Logo } from '../components/Logo';
import { Menu } from '../components/Menu';
import { ProjectRow } from '../components/ProjectRow';
import { ProjectSheet } from '../components/ProjectSheet';
import {
  createProject,
  fetchProjects,
  fetchUser,
  GitHubError,
  renameProject,
  type User,
} from '../github';
import {
  groupProjects,
  loadCache,
  loadPins,
  saveCache,
  savePins,
  type Project,
  type Sort,
} from '../projects';
import { Text } from '../components/Text';
import { colors, gutter, inputFont } from '../theme';

const sortLabels: Record<Sort, string> = { recent: '최근 수정순', name: '이름순' };

type Props = {
  token: string;
  onOpen: (project: Project) => void;
  onLogout: () => void;
};

export function MainScreen({ token, onOpen, onLogout }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [user, setUser] = useState<User | null>(null);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [pins, setPins] = useState<string[]>([]);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [sortMenuY, setSortMenuY] = useState<number | null>(null);
  const [profileMenuY, setProfileMenuY] = useState<number | null>(null);
  const [menu, setMenu] = useState<{ project: Project; y: number } | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);
  const sortButton = useRef<HostInstance>(null);
  const avatar = useRef<HostInstance>(null);
  const active = useRef(true);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const showError = useCallback(
    (error: unknown, title: string) => {
      const status = error instanceof GitHubError ? error.status : 0;
      if (status === 401) {
        Alert.alert('다시 로그인해 주세요', 'GitHub 연결이 끊어졌어요.');
        onLogout();
      } else if (status === 422) {
        Alert.alert(title, '이미 있는 이름이에요.');
      } else {
        Alert.alert(title, '잠시 후 다시 시도해 주세요.');
      }
    },
    [onLogout],
  );

  const load = useCallback(async () => {
    try {
      const nextUser = await fetchUser(token);
      const nextProjects = await fetchProjects(token, nextUser.login);
      if (!active.current) return; // 불러오는 중에 로그아웃한 경우
      setUser(nextUser);
      setProjects(nextProjects);
      setFailed(false);
      saveCache({ user: nextUser, projects: nextProjects });
    } catch (error) {
      if (!active.current) return;
      setFailed(true);
      showError(error, '목록을 불러오지 못했어요');
    }
  }, [token, showError]);

  useEffect(() => {
    const start = async () => {
      const [cache, savedPins] = await Promise.all([loadCache(), loadPins()]);
      setPins(savedPins);
      if (cache) {
        setUser(cache.user);
        setProjects(cache.projects);
      }
      await load();
    };
    start();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const update = (next: Project[]) => {
    if (!user) return;
    setProjects(next);
    saveCache({ user, projects: next });
  };

  const togglePin = (id: string) => {
    const next = pins.includes(id) ? pins.filter((pin) => pin !== id) : [...pins, id];
    setPins(next);
    savePins(next);
  };

  const create = async (name: string) => {
    if (!user) return;
    try {
      const project = await createProject(token, user.login, name);
      update([project, ...(projects ?? [])]);
      setCreating(false);
    } catch (error) {
      showError(error, '프로젝트를 만들지 못했어요');
    }
  };

  const rename = async (project: Project, name: string) => {
    if (!user) return;
    try {
      const renamed = await renameProject(token, user.login, project, name);
      update((projects ?? []).map((p) => (p.id === project.id ? renamed : p)));
      setRenaming(null);
    } catch (error) {
      showError(error, '이름을 바꾸지 못했어요');
    }
  };

  const empty = projects?.length === 0;

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <View style={styles.header}>
        <Logo />
        <Pressable
          ref={avatar}
          accessibilityRole="button"
          accessibilityLabel="프로필 메뉴"
          hitSlop={8}
          onPress={() => avatar.current?.measureInWindow((_x, y) => setProfileMenuY(y))}
        >
          <Image source={user ? { uri: user.avatarUrl } : undefined} style={styles.avatar} />
        </Pressable>
      </View>

      {empty ? (
        <>
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>아직 프로젝트가 없어요</Text>
            <Text style={styles.emptyText}>새 프로젝트를 만들어 시작하세요.</Text>
          </View>
          <View style={{ paddingBottom: insets.bottom + 32 }}>
            <Button
              label="새 프로젝트"
              width={width - gutter * 2}
              icon={<PlusIcon />}
              onPress={() => setCreating(true)}
            />
          </View>
        </>
      ) : (
        <>
          <View style={styles.tools}>
            <View style={styles.search}>
              <SearchIcon />
              <TextInput
                style={[styles.searchInput, { fontFamily: inputFont(query) }]}
                value={query}
                onChangeText={setQuery}
                placeholder="프로젝트 검색"
                placeholderTextColor={colors.placeholder}
                accessibilityLabel="프로젝트 검색"
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
              />
            </View>
            <Pressable
              ref={sortButton}
              accessibilityRole="button"
              accessibilityLabel={`정렬, ${sortLabels[sort]}`}
              style={styles.sort}
              onPress={() => sortButton.current?.measureInWindow((_x, y) => setSortMenuY(y))}
            >
              <Text style={styles.sortLabel}>{sortLabels[sort]}</Text>
              <ChevronDownIcon />
            </Pressable>
          </View>
          <SectionList
            style={styles.list}
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            sections={projects ? groupProjects(projects, pins, query, sort) : []}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.sub} />
            }
            keyExtractor={(p) => p.id}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={
              projects ? (
                <Text style={styles.noResults}>검색 결과가 없어요</Text>
              ) : failed ? (
                <Text style={styles.noResults}>목록을 불러오지 못했어요</Text>
              ) : (
                <ActivityIndicator style={styles.loading} color={colors.sub} />
              )
            }
            renderSectionHeader={({ section }) => (
              <Text style={styles.section}>{section.title}</Text>
            )}
            renderItem={({ item, index, section }) => (
              <ProjectRow
                project={item}
                divider={index < section.data.length - 1}
                onOpen={() => onOpen(item)}
                onMore={(y) => setMenu({ project: item, y })}
              />
            )}
          />
        </>
      )}

      {menu && (
        <Menu
          y={menu.y}
          offset={17}
          width={218}
          onClose={() => setMenu(null)}
          items={[
            ...(menu.project.canRename
              ? [{ label: '이름 변경', onPress: () => setRenaming(menu.project) }]
              : []),
            {
              label: pins.includes(menu.project.id) ? '고정 해제' : '상단에 고정',
              onPress: () => togglePin(menu.project.id),
            },
          ]}
        />
      )}
      {sortMenuY !== null && (
        <Menu
          y={sortMenuY}
          offset={50}
          width={162}
          onClose={() => setSortMenuY(null)}
          items={(['recent', 'name'] as const).map((value) => ({
            label: sortLabels[value],
            selected: value === sort,
            onPress: () => setSort(value),
          }))}
        />
      )}
      {profileMenuY !== null && (
        <Menu
          y={profileMenuY}
          offset={42}
          width={162}
          onClose={() => setProfileMenuY(null)}
          items={[{ label: '로그아웃', onPress: onLogout }]}
        />
      )}
      {creating && (
        <ProjectSheet
          title="새 프로젝트"
          submitLabel="만들기"
          onSubmit={create}
          onClose={() => setCreating(false)}
        />
      )}
      {renaming && (
        <ProjectSheet
          title="이름 변경"
          submitLabel="저장"
          initialName={renaming.fullName.split('/')[1]}
          onSubmit={(name) => rename(renaming, name)}
          onClose={() => setRenaming(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: gutter, backgroundColor: '#FFFFFF' },
  header: {
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#000000' },
  tools: { marginTop: 16, height: 44, flexDirection: 'row', gap: 8 },
  search: {
    flex: 1,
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
  sort: {
    width: 120,
    paddingLeft: 14,
    paddingRight: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 12,
    backgroundColor: colors.field,
  },
  sortLabel: { fontSize: 15, fontWeight: '500', color: colors.text },
  list: { flex: 1, marginTop: 4 },
  section: {
    marginTop: 20,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.sub,
  },
  noResults: {
    marginTop: 44,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  loading: { marginTop: 44 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  emptyTitle: {
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    color: colors.text,
  },
  emptyText: { fontSize: 16, lineHeight: 22, color: colors.sub },
});

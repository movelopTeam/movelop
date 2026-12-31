import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  type HostInstance,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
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
import { groupProjects, loadProjects, saveProjects, type Project, type Sort } from '../projects';
import { colors, font, gutter } from '../theme';

const sortLabels: Record<Sort, string> = { recent: '최근 수정순', name: '이름순' };

export function MainScreen() {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [projects, setProjects] = useState<Project[] | null>(null);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [sortMenuY, setSortMenuY] = useState<number | null>(null);
  const sortButton = useRef<HostInstance>(null);
  const [menu, setMenu] = useState<{ project: Project; y: number } | null>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    loadProjects().then(setProjects);
  }, []);

  const update = (next: Project[]) => {
    setProjects(next);
    saveProjects(next).catch(() => Alert.alert('저장하지 못했어요'));
  };

  const edit = (id: string, change: Partial<Project>) =>
    update((projects ?? []).map((p) => (p.id === id ? { ...p, ...change } : p)));

  const create = (name: string) => {
    const now = Date.now();
    update([...(projects ?? []), { id: String(now), name, updatedAt: now, pinned: false }]);
    setCreating(false);
  };

  const confirmDelete = (project: Project) =>
    Alert.alert(`${project.name} 삭제`, '삭제하면 되돌릴 수 없어요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () => update((projects ?? []).filter((p) => p.id !== project.id)),
      },
    ]);

  const empty = projects?.length === 0;

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <View style={styles.header}>
        <Logo />
        <View style={styles.avatar} />
      </View>
      <Text style={styles.title}>프로젝트</Text>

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
                style={styles.searchInput}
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
            sections={projects ? groupProjects(projects, query, sort) : []}
            keyExtractor={(p) => p.id}
            stickySectionHeadersEnabled={false}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            renderSectionHeader={({ section }) => (
              <Text style={styles.section}>{section.title}</Text>
            )}
            renderItem={({ item, index, section }) => (
              <ProjectRow
                project={item}
                divider={index < section.data.length - 1}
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
            { label: '이름 변경', onPress: () => setRenaming(menu.project) },
            {
              label: menu.project.pinned ? '고정 해제' : '상단에 고정',
              onPress: () => edit(menu.project.id, { pinned: !menu.project.pinned }),
            },
            {
              label: '삭제',
              color: colors.danger,
              onPress: () => confirmDelete(menu.project),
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
          initialName={renaming.name}
          onSubmit={(name) => {
            edit(renaming.id, { name });
            setRenaming(null);
          }}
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
  title: {
    marginTop: 16,
    fontFamily: font,
    fontSize: 34,
    lineHeight: 43,
    fontWeight: '700',
    letterSpacing: -1,
    color: colors.text,
  },
  tools: { marginTop: 15, height: 44, flexDirection: 'row', gap: 8 },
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
    height: 44,
    paddingVertical: 0,
    paddingRight: 12,
    fontFamily: font,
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
  sortLabel: { fontFamily: font, fontSize: 15, fontWeight: '500', color: colors.text },
  list: { flex: 1, marginTop: 4 },
  section: {
    marginTop: 20,
    fontFamily: font,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.sub,
  },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  emptyTitle: {
    fontFamily: font,
    fontSize: 20,
    lineHeight: 25,
    fontWeight: '700',
    color: colors.text,
  },
  emptyText: { fontFamily: font, fontSize: 16, lineHeight: 22, color: colors.sub },
});

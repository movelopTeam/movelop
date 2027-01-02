import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { ChangeRow } from '../components/ChangeRow';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import type { Draft } from '../drafts';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

type Props = {
  branch: string;
  drafts: Draft[];
  onOpen: (path: string) => void;
  onCommit?: () => void; // GitHub 레포가 없으면 커밋할 수 없다
  onBack: () => void;
};

export function ChangesScreen({ branch, drafts, onOpen, onCommit, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  useBack(onBack);

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title="변경 사항" subtitle={branch} onBack={onBack} />
      <FlatList
        style={styles.list}
        data={drafts}
        keyExtractor={(draft) => draft.path}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={<Text style={styles.message}>변경 사항이 없어요</Text>}
        renderItem={({ item, index }) => (
          <ChangeRow
            draft={item}
            divider={index < drafts.length - 1}
            onPress={() => onOpen(item.path)}
          />
        )}
      />
      {onCommit && drafts.length > 0 && (
        <View style={[styles.action, { paddingBottom: insets.bottom + 32 }]}>
          <Button label="커밋" width={width - gutter * 2} onPress={onCommit} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  list: { flex: 1, marginTop: 8, paddingHorizontal: gutter },
  message: {
    marginTop: 68,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  action: { paddingTop: 12, paddingHorizontal: gutter },
});

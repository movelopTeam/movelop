import { useMemo } from 'react';
import { Pressable, StyleSheet, Text as NativeText, View } from 'react-native';
import { countChanges } from '../diff';
import type { Draft } from '../drafts';
import { fileName, folderName } from '../files';
import { codeFont, colors } from '../theme';
import { Text } from './Text';

type Props = { draft: Draft; divider: boolean; onPress: () => void };

export function ChangeRow({ draft, divider, onPress }: Props) {
  const { added, removed } = useMemo(
    () => (draft.base64 ? { added: 0, removed: 0 } : countChanges(draft.base, draft.text)),
    [draft.base, draft.text, draft.base64],
  );
  const folder = folderName(draft.path);

  return (
    <Pressable
      accessibilityRole="button"
      style={[styles.row, divider && styles.divider]}
      onPress={onPress}
    >
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {fileName(draft.path)}
        </Text>
        {!!folder && (
          <Text style={styles.folder} numberOfLines={1}>
            {folder}
          </Text>
        )}
      </View>
      {!draft.base64 && (
        <>
          <NativeText style={[styles.count, { color: colors.added }]}>+{added}</NativeText>
          <NativeText style={[styles.count, { color: colors.danger }]}>−{removed}</NativeText>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { height: 70, flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  text: { flex: 1, gap: 3 },
  name: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    color: colors.text,
  },
  folder: { fontSize: 14, lineHeight: 20, color: colors.sub },
  count: { fontFamily: codeFont, fontSize: 14, lineHeight: 20 },
});

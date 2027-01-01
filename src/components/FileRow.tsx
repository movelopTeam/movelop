import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { FileNode } from '../files';
import { colors, gutter } from '../theme';
import { FileIcon } from './FileIcon';
import { FolderIcon, TreeChevronIcon } from './Icons';
import { Text } from './Text';

const INDENT = 24;

type Props = { file: FileNode; open: boolean; onPress: (file: FileNode) => void };

export const FileRow = memo(function FileRow({ file, open, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={file.folder ? `${file.name} 폴더` : file.name}
      accessibilityState={file.folder ? { expanded: open } : undefined}
      style={[styles.row, { paddingLeft: gutter + file.depth * INDENT }]}
      onPress={() => onPress(file)}
    >
      {Array.from({ length: file.depth }, (_, level) => (
        <View key={level} style={[styles.guide, { left: gutter + 8 + level * INDENT }]} />
      ))}
      <View style={styles.chevron}>{file.folder && <TreeChevronIcon open={open} />}</View>
      <View style={styles.icon}>{file.folder ? <FolderIcon /> : <FileIcon name={file.name} />}</View>
      <Text style={[styles.name, file.folder && styles.folder]} numberOfLines={1}>
        {file.name}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { height: 38, paddingRight: gutter, flexDirection: 'row', alignItems: 'center', gap: 8 },
  guide: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.guide },
  chevron: { width: 16 },
  icon: { width: 28, alignItems: 'center' },
  name: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.text },
  folder: { fontWeight: '600' },
});

import { useRef } from 'react';
import { type HostInstance, Pressable, StyleSheet, View } from 'react-native';
import { formatTime, type Project } from '../projects';
import { colors } from '../theme';
import { Text } from './Text';
import { MoreIcon } from './Icons';

type Props = {
  project: Project;
  divider: boolean;
  onOpen: () => void;
  onMore: (y: number) => void;
};

export function ProjectRow({ project, divider, onOpen, onMore }: Props) {
  const more = useRef<HostInstance>(null);

  return (
    <View style={[styles.row, divider && styles.divider]}>
      <Pressable accessibilityRole="button" style={styles.text} onPress={onOpen}>
        <Text style={styles.name} numberOfLines={1}>
          {project.name}
        </Text>
        <Text style={styles.time}>{formatTime(project.updatedAt)}</Text>
      </Pressable>
      <Pressable
        ref={more}
        accessibilityRole="button"
        accessibilityLabel={`${project.name} 메뉴`}
        hitSlop={12}
        onPress={() => more.current?.measureInWindow((_x, y) => onMore(y))}
      >
        <MoreIcon />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { height: 70, flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  text: { flex: 1, height: 70, justifyContent: 'center', gap: 3 },
  name: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    color: colors.text,
  },
  time: { fontSize: 14, lineHeight: 20, color: colors.sub },
});

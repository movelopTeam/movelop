import { useRef } from 'react';
import { type HostInstance, Pressable, StyleSheet, Text, View } from 'react-native';
import { formatTime, type Project } from '../projects';
import { colors, font } from '../theme';
import { MoreIcon } from './Icons';

type Props = {
  project: Project;
  divider: boolean;
  onMore: (y: number) => void;
};

export function ProjectRow({ project, divider, onMore }: Props) {
  const more = useRef<HostInstance>(null);

  return (
    <View style={[styles.row, divider && styles.divider]}>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {project.name}
        </Text>
        <Text style={styles.time}>{formatTime(project.updatedAt)}</Text>
      </View>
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
  text: { flex: 1, gap: 3 },
  name: {
    fontFamily: font,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    color: colors.text,
  },
  time: { fontFamily: font, fontSize: 14, lineHeight: 20, color: colors.sub },
});

import * as WebBrowser from 'expo-web-browser';
import { useRef } from 'react';
import { type HostInstance, Pressable, StyleSheet, View } from 'react-native';
import { formatTime, type Project } from '../projects';
import { colors } from '../theme';
import { Text } from './Text';
import { GitHubIcon, MoreIcon } from './Icons';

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
      <View style={styles.text}>
        {/* 로고와 나란히 두어야 화면 읽기에서도 둘을 따로 누를 수 있다 */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${project.name}, ${formatTime(project.updatedAt)}`}
          style={StyleSheet.absoluteFill}
          onPress={onOpen}
        />
        <View pointerEvents="box-none" style={styles.title}>
          <View pointerEvents="none" style={styles.nameBox}>
            <Text style={styles.name} numberOfLines={1}>
              {project.name}
            </Text>
          </View>
          {!project.local && (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${project.name} GitHub 페이지`}
              style={styles.github}
              onPress={() =>
                WebBrowser.openBrowserAsync(`https://github.com/${project.fullName}`).catch(() => {})
              }
            >
              <GitHubIcon />
            </Pressable>
          )}
        </View>
        <View pointerEvents="none">
          <Text style={styles.time}>{formatTime(project.updatedAt)}</Text>
        </View>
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
  text: { flex: 1, height: 70, justifyContent: 'center', gap: 3 },
  // 로고를 누르는 곳은 44 x 44. 줄 높이는 22로 보이게 위아래를 겹친다
  title: { height: 44, marginVertical: -11, flexDirection: 'row', alignItems: 'center' },
  nameBox: { flexShrink: 1 },
  github: { width: 44, height: 44, marginLeft: -8, alignItems: 'center', justifyContent: 'center' },
  name: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    color: colors.text,
  },
  time: { fontSize: 14, lineHeight: 20, color: colors.sub },
});

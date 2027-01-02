import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, gutter } from '../theme';
import { BackIcon } from './Icons';
import { Text } from './Text';

type Props = {
  title: string;
  subtitle: string;
  note?: string; // 부제목 뒤에 붙는 말. 부제목이 길어도 잘리지 않는다
  onBack: () => void;
  children?: ReactNode;
};

export function WorkHeader({ title, subtitle, note, onBack, children }: Props) {
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        hitSlop={{ top: 20, bottom: 20, left: gutter, right: 12 }}
        onPress={onBack}
      >
        <BackIcon />
      </Pressable>
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        {!!subtitle && (
          <View style={styles.line}>
            <Text style={[styles.subtitle, styles.name]} numberOfLines={1}>
              {subtitle}
            </Text>
            {!!note && <Text style={styles.subtitle}>{` · ${note}`}</Text>}
          </View>
        )}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 60,
    marginHorizontal: gutter,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  text: { flex: 1, gap: 1 },
  title: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '600',
    letterSpacing: -0.36,
    color: colors.text,
  },
  line: { flexDirection: 'row' },
  name: { flexShrink: 1 },
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.sub },
});

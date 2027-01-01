import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, gutter } from '../theme';
import { BackIcon } from './Icons';
import { Text } from './Text';

type Props = { title: string; subtitle: string; onBack: () => void; children?: ReactNode };

export function WorkHeader({ title, subtitle, onBack, children }: Props) {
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
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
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
  subtitle: { fontSize: 14, lineHeight: 20, color: colors.sub },
});

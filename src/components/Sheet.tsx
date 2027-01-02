import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gutter } from '../theme';
import { Text } from './Text';

export function Sheet({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const insets = useSafeAreaInsets();

  return (
    <Modal
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={-(insets.bottom + 16)}
        style={styles.dim}
      >
        <Pressable
          style={[styles.outside, { minHeight: insets.top + 16 }]}
          accessibilityLabel="닫기" onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 32 }]}>{children}</View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export const SheetTitle = ({ children }: { children: ReactNode }) => (
  <Text style={styles.title}>{children}</Text>
);

export const SheetLabel = ({ children }: { children: ReactNode }) => (
  <Text style={styles.label}>{children}</Text>
);

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(8, 14, 45, 0.4)' },
  outside: { flex: 1 },
  sheet: {
    flexShrink: 1,
    paddingTop: 28,
    paddingHorizontal: gutter,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.48,
    color: colors.text,
  },
  label: {
    marginTop: 22,
    marginBottom: 8,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
});

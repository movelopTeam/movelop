import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, font, gutter } from '../theme';
import { Button } from './Button';

type Props = {
  title: string;
  submitLabel: string;
  initialName?: string;
  onSubmit: (name: string) => void;
  onClose: () => void;
};

export function ProjectSheet({ title, submitLabel, initialName = '', onSubmit, onClose }: Props) {
  const [name, setName] = useState(initialName);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const trimmed = name.trim();
  const half = (width - gutter * 2 - 8) / 2;

  const submit = () => {
    if (trimmed) onSubmit(trimmed);
  };

  return (
    <Modal
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={-(insets.bottom + 16)}
        style={styles.dim}
      >
        <Pressable style={styles.outside} accessibilityLabel="닫기" onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 32 }]}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.label}>프로젝트 이름</Text>
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            onSubmitEditing={submit}
            placeholder="my-app"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="프로젝트 이름"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            maxLength={40}
            returnKeyType="done"
          />
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              style={[styles.cancel, { width: half }]}
              onPress={onClose}
            >
              <Text style={styles.cancelLabel}>취소</Text>
            </Pressable>
            <Button label={submitLabel} width={half} disabled={!trimmed} onPress={submit} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  dim: { flex: 1, backgroundColor: 'rgba(8, 14, 45, 0.4)' },
  outside: { flex: 1 },
  sheet: {
    paddingTop: 28,
    paddingHorizontal: gutter,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: '#FFFFFF',
  },
  title: {
    fontFamily: font,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '700',
    letterSpacing: -0.48,
    color: colors.text,
  },
  label: {
    marginTop: 22,
    marginBottom: 8,
    fontFamily: font,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: colors.text,
  },
  input: {
    height: 52,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: colors.navy,
    borderRadius: 12,
    fontFamily: font,
    fontSize: 17,
    color: colors.text,
  },
  actions: { marginTop: 28, flexDirection: 'row', gap: 8 },
  cancel: {
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.field,
  },
  cancelLabel: { fontFamily: font, fontSize: 16, fontWeight: '500', color: colors.text },
});

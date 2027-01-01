import { useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, gutter, inputFont } from '../theme';
import { Text } from './Text';
import { Button } from './Button';

type Props = {
  title: string;
  submitLabel: string;
  initialName?: string;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

export function ProjectSheet({ title, submitLabel, initialName = '', onSubmit, onClose }: Props) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const trimmed = name.trim();
  const half = (width - gutter * 2 - 8) / 2;

  const submit = async () => {
    if (!trimmed || busy) return;
    if (!/^[\w.-]+$/.test(trimmed)) {
      Alert.alert('쓸 수 없는 이름이에요', '영문, 숫자, -, _, . 만 쓸 수 있어요.');
      return;
    }
    setBusy(true);
    await onSubmit(trimmed);
    setBusy(false);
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
            style={[styles.input, { fontFamily: inputFont(name || initialName || 'a') }]}
            value={name}
            onChangeText={setName}
            onSubmitEditing={submit}
            placeholder="my-app"
            placeholderTextColor={colors.placeholder}
            accessibilityLabel="프로젝트 이름"
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            maxLength={100}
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
            <Button label={submitLabel} width={half} disabled={!trimmed || busy} onPress={submit} />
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
  input: {
    height: 52,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: colors.navy,
    outlineStyle: 'solid',
    outlineWidth: 0,
    borderRadius: 12,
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
  cancelLabel: { fontSize: 16, fontWeight: '500', color: colors.text },
});

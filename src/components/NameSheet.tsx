import { useState } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { colors, gutter, inputFont } from '../theme';
import { Button, SecondaryButton } from './Button';
import { Sheet, SheetLabel, SheetTitle } from './Sheet';

type Props = {
  title: string;
  label: string;
  placeholder: string;
  submitLabel: string;
  initialName?: string;
  maxLength: number;
  onSubmit: (name: string) => Promise<void>;
  onClose: () => void;
};

export function NameSheet({
  title,
  label,
  placeholder,
  submitLabel,
  initialName = '',
  maxLength,
  onSubmit,
  onClose,
}: Props) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const { width } = useWindowDimensions();
  const trimmed = name.trim();
  const half = (width - gutter * 2 - 8) / 2;

  const submit = async () => {
    if (!trimmed || busy) return;
    setBusy(true);
    await onSubmit(trimmed);
    setBusy(false);
  };

  return (
    <Sheet onClose={onClose}>
      <SheetTitle>{title}</SheetTitle>
      <SheetLabel>{label}</SheetLabel>
      <TextInput
        style={[styles.input, { fontFamily: inputFont(name || initialName || 'a') }]}
        value={name}
        onChangeText={setName}
        onSubmitEditing={submit}
        placeholder={placeholder}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel={label}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        maxLength={maxLength}
        returnKeyType="done"
      />
      <View style={styles.actions}>
        <SecondaryButton label="취소" width={half} onPress={onClose} />
        <Button label={submitLabel} width={half} disabled={!trimmed || busy} onPress={submit} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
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
});

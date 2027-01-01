import { useState } from 'react';
import { StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { colors, gutter, inputFont } from '../theme';
import { Button, SecondaryButton } from './Button';
import { SheetLabel, SheetTitle } from './Sheet';
import { Text } from './Text';

type Props = {
  branch: string;
  message: string;
  busy: boolean;
  onMessage: (message: string) => void;
  onSubmit: () => void;
  onClose: () => void;
};

export function CommitSheet({ branch, message, busy, onMessage, onSubmit, onClose }: Props) {
  const { width } = useWindowDimensions();
  const half = (width - gutter * 2 - 8) / 2;
  const [focused, setFocused] = useState(false);

  return (
    <>
      <SheetTitle>커밋</SheetTitle>
      <View style={styles.branch}>
        <Text style={styles.branchLabel}>브랜치</Text>
        <Text style={styles.branchName} numberOfLines={1}>
          {branch}
        </Text>
      </View>
      <SheetLabel>커밋 메시지</SheetLabel>
      <TextInput
        style={[
          styles.input,
          { borderColor: focused ? colors.navy : colors.line },
          { fontFamily: inputFont(message || 'a') },
        ]}
        multiline
        value={message}
        onChangeText={onMessage}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        editable={!busy}
        autoFocus
        accessibilityLabel="커밋 메시지"
        autoCapitalize="none"
        autoCorrect={false}
        textAlignVertical="top"
      />
      <View style={styles.actions}>
        <SecondaryButton label="취소" width={half} disabled={busy} onPress={onClose} />
        <Button
          label="커밋·푸시"
          width={half}
          disabled={!message.trim() || busy}
          onPress={onSubmit}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  branch: { marginTop: 22, flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  branchLabel: { fontSize: 14, lineHeight: 20, fontWeight: '500', color: colors.text },
  branchName: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: colors.sub },
  input: {
    height: 96,
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    outlineStyle: 'solid',
    outlineWidth: 0,
    borderRadius: 12,
    fontSize: 16,
    lineHeight: 22,
    color: colors.text,
  },
  actions: { marginTop: 28, flexDirection: 'row', gap: 8 },
});

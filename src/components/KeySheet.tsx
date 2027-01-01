import { useState } from 'react';
import { Alert, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { AIError, checkKey } from '../ai/edit';
import { providerOf, type ProviderId } from '../ai/providers';
import { removeKey, saveKey } from '../ai/settings';
import { colors, gutter, inputFont } from '../theme';
import { Button, SecondaryButton } from './Button';
import { Sheet, SheetLabel, SheetTitle } from './Sheet';
import { Text } from './Text';

type Props = {
  id: ProviderId;
  connected: boolean;
  onSaved: () => void;
  onRemoved: () => void;
  onClose: () => void;
};

export function KeySheet({ id, connected, onSaved, onRemoved, onClose }: Props) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const { width } = useWindowDimensions();
  const { name, hint } = providerOf(id);
  const trimmed = key.trim();
  const half = (width - gutter * 2 - 8) / 2;

  const submit = async () => {
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await checkKey(id, trimmed);
      await saveKey(id, trimmed);
      onSaved();
    } catch (error) {
      if (error instanceof AIError && error.reason === 'key') {
        Alert.alert('쓸 수 없는 키예요', '키를 다시 확인해 주세요.');
      } else {
        Alert.alert('키를 확인하지 못했어요', '잠시 후 다시 시도해 주세요.');
      }
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert(`${name} 키를 삭제할까요?`, '이 휴대폰에서 키가 지워져요.', [
      { text: '취소', style: 'cancel' },
      {
        text: '삭제',
        style: 'destructive',
        onPress: () =>
          removeKey(id).then(onRemoved, () =>
            Alert.alert('키를 삭제하지 못했어요', '잠시 후 다시 시도해 주세요.'),
          ),
      },
    ]);

  return (
    <Sheet
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <SheetTitle>{`${name} 키 ${connected ? '바꾸기' : '추가'}`}</SheetTitle>
      <Text style={styles.text}>키는 이 휴대폰에만 저장돼요.</Text>
      <SheetLabel>API 키</SheetLabel>
      <TextInput
        style={[styles.input, { fontFamily: inputFont('a') }]}
        value={key}
        onChangeText={setKey}
        onSubmitEditing={submit}
        placeholder={hint}
        placeholderTextColor={colors.placeholder}
        accessibilityLabel="API 키"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        // 비밀번호 저장 창이 뜨지 않게 한다
        textContentType="oneTimeCode"
        secureTextEntry
        autoFocus
        returnKeyType="done"
      />
      <View style={styles.actions}>
        {connected ? (
          <SecondaryButton
            label="삭제"
            width={half}
            color={colors.danger}
            disabled={busy}
            onPress={remove}
          />
        ) : (
          <SecondaryButton label="취소" width={half} disabled={busy} onPress={onClose} />
        )}
        <Button label="저장" width={half} disabled={!trimmed || busy} onPress={submit} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { marginTop: 10, fontSize: 16, lineHeight: 24, color: colors.sub },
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

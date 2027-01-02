import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, gutter } from '../theme';
import { Button, SecondaryButton } from './Button';
import { Sheet, SheetTitle } from './Sheet';
import { Text } from './Text';

type Props = { branch: string; busy: boolean; onCreate: () => void; onClose: () => void };

export function TerminalSheet({ branch, busy, onCreate, onClose }: Props) {
  const width = (useWindowDimensions().width - gutter * 2 - 8) / 2;
  const close = () => {
    if (!busy) onClose();
  };

  return (
    <Sheet onClose={close}>
      <SheetTitle>터미널을 만들까요?</SheetTitle>
      <Text style={styles.text}>
        {`로그인한 GitHub 계정의\nCodespaces 사용 시간을 써요.\n${branch}에 설정 커밋을 하나 올려요.`}
      </Text>
      <View style={styles.actions}>
        <SecondaryButton label="취소" width={width} disabled={busy} onPress={close} />
        <Button label="만들기" width={width} disabled={busy} onPress={onCreate} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { marginTop: 10, fontSize: 16, lineHeight: 24, color: colors.sub },
  actions: { marginTop: 28, flexDirection: 'row', gap: 8 },
});

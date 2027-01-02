import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, gutter } from '../theme';
import { Button, SecondaryButton } from './Button';
import { FileBoxes } from './FileBoxes';
import { Sheet, SheetLabel, SheetTitle } from './Sheet';
import { Text } from './Text';

type Props = {
  title: string;
  text: string;
  label: string;
  paths: string[];
  submitLabel: string;
  busy: boolean;
  onSubmit: () => void;
  onLater: () => void;
};

// PC 작업을 이어받을지 묻는 창과 겹친 파일을 알리는 창
export function HandoffSheet({ title, text, label, paths, submitLabel, busy, onSubmit, onLater }: Props) {
  const { width } = useWindowDimensions();
  const half = (width - gutter * 2 - 8) / 2;

  return (
    <Sheet onClose={onLater}>
      <SheetTitle>{title}</SheetTitle>
      <Text style={styles.text}>{text}</Text>
      <SheetLabel>{label}</SheetLabel>
      <FileBoxes paths={paths} />
      <View style={styles.actions}>
        <SecondaryButton label="나중에" width={half} disabled={busy} onPress={onLater} />
        <Button label={submitLabel} width={half} disabled={busy} onPress={onSubmit} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  text: { marginTop: 10, fontSize: 16, lineHeight: 24, color: colors.sub },
  actions: { marginTop: 28, flexDirection: 'row', gap: 8 },
});

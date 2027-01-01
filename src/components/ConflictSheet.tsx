import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { Result } from '../commit';
import { fileName, folderName } from '../files';
import { colors, gutter } from '../theme';
import { Button, SecondaryButton } from './Button';
import { SheetLabel, SheetTitle } from './Sheet';
import { Text } from './Text';

type Props = {
  branch: string;
  result: Result;
  busy: boolean;
  onChoose: () => void;
  onNewBranch: () => void;
};

export function ConflictSheet({ branch, result, busy, onChoose, onNewBranch }: Props) {
  const { width } = useWindowDimensions();
  const subject = branch === 'main' ? 'main이' : `${branch} 브랜치가`;
  const commits = result.newCommits > 0 ? `새 커밋 ${result.newCommits}개가` : '새 커밋이';

  return (
    <>
      <SheetTitle>{`그 사이 ${subject} 바뀌었어요`}</SheetTitle>
      <Text style={styles.text}>
        {`${branch}에 올라온 ${commits} 같은 곳을 고쳤어요.\n내가 고친 내용은 그대로 있어요.`}
      </Text>
      <SheetLabel>겹친 파일</SheetLabel>
      <View style={styles.files}>
        {result.clashes.slice(0, 4).map(({ draft: { path } }) => (
          <View key={path} style={styles.file}>
            <Text style={styles.name} numberOfLines={1}>
              {fileName(path)}
            </Text>
            <Text style={styles.folder} numberOfLines={1}>
              {folderName(path)}
            </Text>
          </View>
        ))}
        {result.clashes.length > 4 && (
          <Text style={styles.folder}>{`외 ${result.clashes.length - 4}개`}</Text>
        )}
      </View>
      <View style={styles.actions}>
        <Button
          label="직접 고르기"
          width={width - gutter * 2}
          disabled={busy}
          onPress={onChoose}
        />
        <SecondaryButton
          label="새 브랜치로 푸시"
          width={width - gutter * 2}
          disabled={busy}
          onPress={onNewBranch}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  text: { marginTop: 10, fontSize: 16, lineHeight: 24, color: colors.sub },
  files: { gap: 8 },
  file: {
    height: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    borderRadius: 12,
    backgroundColor: colors.field,
  },
  name: { flexShrink: 1, fontSize: 16, lineHeight: 22, fontWeight: '600', color: colors.text },
  folder: { flexShrink: 1, fontSize: 14, lineHeight: 20, color: colors.sub },
  actions: { marginTop: 28, gap: 8 },
});

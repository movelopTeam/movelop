import { StyleSheet, View } from 'react-native';
import { fileName, folderName } from '../files';
import { colors } from '../theme';
import { Text } from './Text';

const SHOWN = 4;

// 창 안에서 보여주는 파일 목록. 많으면 앞의 네 개만 보여준다
export const FileBoxes = ({ paths }: { paths: string[] }) => (
  <View style={styles.files}>
    {paths.slice(0, SHOWN).map((path) => (
      <View key={path} style={styles.file}>
        <Text style={styles.name} numberOfLines={1}>
          {fileName(path)}
        </Text>
        <Text style={styles.folder} numberOfLines={1}>
          {folderName(path)}
        </Text>
      </View>
    ))}
    {paths.length > SHOWN && <Text style={styles.folder}>{`외 ${paths.length - SHOWN}개`}</Text>}
  </View>
);

const styles = StyleSheet.create({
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
});

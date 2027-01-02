import { ScrollView, StyleSheet, Text as NativeText, View } from 'react-native';
import { codeFont, colors } from '../theme';
import { KoreanRuns } from './KoreanRuns';
import { Text } from './Text';

// ``` 사이는 코드, 나머지는 글이다. 시키지 않은 꾸밈 기호가 오면 뺀다
function partsOf(answer: string) {
  return answer
    .split('```')
    .map((part, index) =>
      index % 2
        ? { code: true, text: part.replace(/^[^\n]*\n/, '').trimEnd() }
        : { code: false, text: part.replace(/\*\*|`/g, '').replace(/^#+ /gm, '').trim() },
    )
    .filter(({ text }) => text);
}

export const AiAnswer = ({ text }: { text: string }) =>
  partsOf(text).map((part, index) =>
    part.code ? (
      <View key={index} style={styles.block}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <NativeText selectable style={styles.code}>
            <KoreanRuns text={part.text} size={14} />
          </NativeText>
        </ScrollView>
      </View>
    ) : (
      <Text key={index} selectable style={styles.text}>
        {part.text}
      </Text>
    ),
  );

const styles = StyleSheet.create({
  text: { marginTop: 18, fontSize: 16, lineHeight: 24, color: colors.text },
  block: {
    marginTop: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: colors.field,
  },
  code: { fontFamily: codeFont, fontSize: 14, lineHeight: 22, color: colors.text },
});

import { memo, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  FlatList,
  StyleSheet,
  Text as NativeText,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../components/Text';
import { WorkHeader } from '../components/WorkHeader';
import { fileName, folderName, type RepoFile } from '../files';
import { fetchCode, GitHubError } from '../github';
import { highlight, type Token } from '../highlight';
import type { Project } from '../projects';
import { codeFont, colors } from '../theme';

const LINE = 24;
const MAX_SIZE = 1_000_000;
const MAX_WIDTH = 5000; // 한 줄이 아주 긴 파일은 여기서 …로 자른다
const IMAGE = /\.(png|jpe?g|gif|webp|ico|icns|bmp|heic)$/i;

type Props = {
  token: string;
  project: Project;
  file: RepoFile;
  onBack: () => void;
  onExpired: () => void;
};

type LineProps = {
  number: number;
  tokens: Token[];
  numberWidth: number;
  pin: Animated.AnimatedInterpolation<number>;
};

const Line = memo(function Line({ number, tokens, numberWidth, pin }: LineProps) {
  return (
    <View style={styles.line}>
      <NativeText style={[styles.code, { left: numberWidth + 7 }]} numberOfLines={1}>
        {tokens.map((token, index) => (
          <NativeText
            key={index}
            style={{ color: token.color, fontWeight: token.bold ? '700' : '400' }}
          >
            {token.text}
          </NativeText>
        ))}
      </NativeText>
      <Animated.View
        style={[styles.number, { width: numberWidth, transform: [{ translateX: pin }] }]}
      >
        <NativeText style={styles.numberText}>{number}</NativeText>
      </Animated.View>
    </View>
  );
});

// 한글 같은 넓은 글자는 두 칸으로 센다
function columns(tokens: Token[]) {
  let count = 0;
  for (const { text } of tokens) {
    for (const char of text) count += char.charCodeAt(0) > 0x10ff ? 2 : 1;
  }
  return count;
}

export function CodeScreen({ token, project, file, onBack, onExpired }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [lines, setLines] = useState<Token[][] | null>(null);
  const [message, setMessage] = useState('');
  const scrollX = useRef(new Animated.Value(0)).current;
  // 옆으로 밀어도 줄 번호는 제자리에 둔다
  const pin = useRef(
    scrollX.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolateLeft: 'clamp' }),
  ).current;

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (IMAGE.test(file.path)) return setMessage('코드 파일이 아니라서 열 수 없어요');
      if (file.size > MAX_SIZE) return setMessage('파일이 너무 커서 열 수 없어요');
      try {
        const source = await fetchCode(token, project, file);
        if (!active) return;
        if (source.includes('\0')) setMessage('코드 파일이 아니라서 열 수 없어요');
        else setLines(highlight(file.path, source));
      } catch (error) {
        if (!active) return;
        if (error instanceof GitHubError && error.status === 401) onExpired();
        else setMessage('파일을 불러오지 못했어요');
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [token, project, file, onExpired]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => back.remove();
  }, [onBack]);

  const numberWidth = Math.max(37, String(lines?.length ?? 0).length * 7 + 15);
  const longest = lines?.reduce((max, line) => Math.max(max, columns(line)), 0) ?? 0;
  const contentWidth = Math.max(width, Math.min(numberWidth + 7 + longest * 8.5 + 16, MAX_WIDTH));

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title={fileName(file.path)} subtitle={folderName(file.path)} onBack={onBack} />
      {lines ? (
        <Animated.ScrollView
          horizontal
          style={styles.scroll}
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
            useNativeDriver: true,
          })}
        >
          <FlatList
            style={{ width: contentWidth }}
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            data={lines}
            keyExtractor={(_, index) => String(index)}
            getItemLayout={(_, index) => ({ length: LINE, offset: LINE * index, index })}
            initialNumToRender={40}
            showsVerticalScrollIndicator={false}
            renderItem={({ item, index }) => (
              <Line number={index + 1} tokens={item} numberWidth={numberWidth} pin={pin} />
            )}
          />
        </Animated.ScrollView>
      ) : message ? (
        <Text style={styles.message}>{message}</Text>
      ) : (
        <ActivityIndicator style={styles.loading} color={colors.sub} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  scroll: { flex: 1, marginTop: 16 },
  line: { height: LINE, borderBottomWidth: 1, borderBottomColor: colors.codeLine },
  code: {
    position: 'absolute',
    top: 0,
    right: 0,
    fontFamily: codeFont,
    fontSize: 14,
    lineHeight: LINE,
    color: colors.text,
  },
  number: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    paddingRight: 7,
    backgroundColor: colors.lineNumberField,
  },
  numberText: {
    fontFamily: codeFont,
    fontSize: 11,
    lineHeight: LINE,
    textAlign: 'right',
    color: colors.lineNumber,
  },
  message: {
    marginTop: 60,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  loading: { marginTop: 60 },
});

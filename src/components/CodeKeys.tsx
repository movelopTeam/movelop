import type { ComponentType } from 'react';
import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { codeFont, colors, keyboardColors } from '../theme';
import {
  AiIcon,
  IndentIcon,
  KeyboardHideIcon,
  LeftIcon,
  OutdentIcon,
  PasteIcon,
  RedoIcon,
  RightIcon,
  UndoIcon,
} from './Icons';

export type Tool =
  | 'undo'
  | 'redo'
  | 'outdent'
  | 'indent'
  | 'left'
  | 'right'
  | 'paste'
  | 'ai'
  | 'hide';

const tools: { tool: Tool; label: string; Icon: ComponentType<{ color?: string }> }[] = [
  { tool: 'undo', label: '실행 취소', Icon: UndoIcon },
  { tool: 'redo', label: '다시 실행', Icon: RedoIcon },
  { tool: 'outdent', label: '내어쓰기', Icon: OutdentIcon },
  { tool: 'indent', label: '들여쓰기', Icon: IndentIcon },
  { tool: 'left', label: '왼쪽으로', Icon: LeftIcon },
  { tool: 'right', label: '오른쪽으로', Icon: RightIcon },
  { tool: 'paste', label: '붙여넣기', Icon: PasteIcon },
  { tool: 'ai', label: 'AI에게 요청', Icon: AiIcon },
  { tool: 'hide', label: '키보드 닫기', Icon: KeyboardHideIcon },
];

const symbols = ['{}()[]<>=;', '\'"`.,:/|&!'];

type Props = { onTool: (tool: Tool) => void; onSymbol: (symbol: string) => void };

// 키보드 바로 위에 붙는 코드 입력 줄
export function CodeKeys({ onTool, onSymbol }: Props) {
  const dark = useColorScheme() === 'dark';
  const color = keyboardColors[dark ? 'dark' : 'light'];

  return (
    <View style={[styles.keys, { backgroundColor: color.field, borderColor: color.line }]}>
      {Platform.OS === 'ios' && <View style={[styles.corners, { backgroundColor: color.field }]} />}
      <View style={styles.tools}>
        {tools.map(({ tool, label, Icon }) => (
          <Pressable
            key={tool}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={styles.tool}
            onPress={() => onTool(tool)}
          >
            <Icon color={tool === 'ai' && !dark ? colors.navy : color.text} />
          </Pressable>
        ))}
      </View>
      {symbols.map((row) => (
        <View key={row} style={styles.symbols}>
          {[...row].map((symbol) => (
            <Pressable
              key={symbol}
              accessibilityRole="keyboardkey"
              style={[styles.symbol, { backgroundColor: color.key }]}
              onPress={() => onSymbol(symbol)}
            >
              <Text style={[styles.symbolText, { color: color.text }]} allowFontScaling={false}>
                {symbol}
              </Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  keys: {
    paddingTop: 6,
    paddingHorizontal: 8,
    paddingBottom: 6,
    gap: 6,
    borderTopWidth: 1,
    // 안드로이드는 키보드마다 색이 달라서 선으로 나눈다
    borderBottomWidth: Platform.OS === 'android' ? 1 : 0,
  },
  // 아이폰 키보드의 둥근 모서리 옆으로 흰 바탕이 보이지 않게 채운다
  corners: { position: 'absolute', top: '100%', left: 0, right: 0, height: 40 },
  tools: { height: 38, flexDirection: 'row', justifyContent: 'space-between' },
  tool: { width: 40, height: 38, alignItems: 'center', justifyContent: 'center' },
  symbols: { height: 40, flexDirection: 'row', gap: 5 },
  symbol: {
    flex: 1,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  symbolText: { fontFamily: codeFont, fontSize: 17, lineHeight: 22 },
});

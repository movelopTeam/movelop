import { Platform, Pressable, StyleSheet, Text, useColorScheme, View } from 'react-native';
import type { Mods } from '../terminal/typing';
import { codeFont, colors, font, keyboardColors } from '../theme';
import { KeyboardHideIcon, PasteIcon } from './Icons';

export type Special = 'esc' | 'tab' | 'left' | 'up' | 'down' | 'right';

const specials: { key: Special | keyof Mods; text: string; label: string }[] = [
  { key: 'esc', text: 'Esc', label: 'Esc' },
  { key: 'tab', text: 'Tab', label: 'Tab' },
  { key: 'ctrl', text: 'Ctrl', label: 'Ctrl' },
  { key: 'alt', text: 'Alt', label: 'Alt' },
  { key: 'left', text: '←', label: '왼쪽으로' },
  { key: 'up', text: '↑', label: '위로' },
  { key: 'down', text: '↓', label: '아래로' },
  { key: 'right', text: '→', label: '오른쪽으로' },
];
const symbols = [...'/-|~&$*_'];

type Props = {
  mods: Mods;
  onMod: (mod: keyof Mods) => void;
  onSpecial: (key: Special) => void;
  onSymbol: (symbol: string) => void;
  onPaste: () => void;
  onHide: () => void;
};

// 키보드 바로 위에 붙는 터미널 입력 줄
export function TerminalKeys({ mods, onMod, onSpecial, onSymbol, onPaste, onHide }: Props) {
  const color = keyboardColors[useColorScheme() === 'dark' ? 'dark' : 'light'];

  return (
    <View style={[styles.keys, { backgroundColor: color.field, borderColor: color.line }]}>
      {Platform.OS === 'ios' && <View style={[styles.corners, { backgroundColor: color.field }]} />}
      <View style={styles.row}>
        {specials.map(({ key, text, label }) => {
          const mod = key === 'ctrl' || key === 'alt';
          const on = mod && mods[key];
          return (
            <Pressable
              key={key}
              accessibilityRole="keyboardkey"
              accessibilityLabel={label}
              accessibilityState={mod ? { selected: on } : undefined}
              style={[styles.key, { backgroundColor: on ? colors.navy : color.key }]}
              onPress={() => (mod ? onMod(key) : onSpecial(key as Special))}
            >
              <Text
                style={[
                  text.length > 1 ? styles.word : styles.symbol,
                  { color: on ? '#FFFFFF' : color.text },
                ]}
                allowFontScaling={false}
              >
                {text}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.row}>
        {symbols.map((symbol) => (
          <Pressable
            key={symbol}
            accessibilityRole="keyboardkey"
            style={[styles.key, { backgroundColor: color.key }]}
            onPress={() => onSymbol(symbol)}
          >
            <Text style={[styles.symbol, { color: color.text }]} allowFontScaling={false}>
              {symbol}
            </Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="붙여넣기"
          style={styles.key}
          onPress={onPaste}
        >
          <PasteIcon color={color.text} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="키보드 닫기"
          style={styles.key}
          onPress={onHide}
        >
          <KeyboardHideIcon color={color.text} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  keys: {
    padding: 6,
    paddingHorizontal: 8,
    gap: 6,
    borderTopWidth: 1,
    borderBottomWidth: Platform.OS === 'android' ? 1 : 0,
  },
  corners: { position: 'absolute', top: '100%', left: 0, right: 0, height: 40 },
  row: { height: 40, flexDirection: 'row', gap: 5 },
  key: { flex: 1, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  word: { fontFamily: font, fontSize: 14, lineHeight: 20 },
  symbol: { fontFamily: codeFont, fontSize: 17, lineHeight: 22 },
});

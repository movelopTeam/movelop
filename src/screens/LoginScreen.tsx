import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { pollToken, requestDeviceCode, type DeviceCode } from '../github';
import { colors, font, gutter } from '../theme';

type Props = {
  onLogin: (token: string) => void;
  onCancel: () => void;
};

export function LoginScreen({ onLogin, onCancel }: Props) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState<DeviceCode | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const login = async () => {
      while (!signal.aborted) {
        const next = await requestDeviceCode();
        if (signal.aborted) return;
        setCode(next);

        const result = await pollToken(next, signal);
        if (result.type === 'expired') continue;
        if (result.type === 'stopped') return;

        if (Platform.OS === 'ios') WebBrowser.dismissBrowser();
        if (result.type === 'token') onLogin(result.token);
        else onCancel();
        return;
      }
    };

    login().catch(() => {
      if (signal.aborted) return;
      Alert.alert('GitHub에 연결하지 못했어요', '잠시 후 다시 시도해 주세요.');
      onCancel();
    });
    return () => controller.abort();
  }, [onLogin, onCancel]);

  const open = async () => {
    if (!code) return;
    await Clipboard.setStringAsync(code.userCode);
    await WebBrowser.openBrowserAsync(code.url);
  };

  return (
    <View
      style={[styles.screen, { paddingTop: insets.top + 102, paddingBottom: insets.bottom + 32 }]}
    >
      <Text style={styles.title}>{'코드를\n입력하세요.'}</Text>
      <Text style={styles.guide}>GitHub가 열리면 이 코드를 붙여넣으세요.</Text>
      <View style={styles.code}>
        <Text style={styles.codeText} selectable>
          {code?.userCode}
        </Text>
      </View>
      <View style={styles.space} />
      <Button
        label="코드 복사하고 GitHub 열기"
        width={width - gutter * 2}
        disabled={!code}
        onPress={open}
      />
      <Pressable
        accessibilityRole="button"
        hitSlop={8}
        style={[styles.cancel, { bottom: Math.max(insets.bottom - 6, 4) }]}
        onPress={onCancel}
      >
        <Text style={styles.cancelLabel}>취소</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: gutter, backgroundColor: '#FFFFFF' },
  title: {
    marginLeft: 17,
    fontFamily: font,
    fontSize: 40,
    lineHeight: 49,
    fontWeight: '700',
    color: '#000000',
  },
  guide: {
    marginTop: 14,
    marginLeft: 17,
    fontFamily: font,
    fontSize: 16,
    lineHeight: 22,
    color: colors.sub,
  },
  code: {
    marginTop: 94,
    height: 96,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.field,
  },
  codeText: {
    fontFamily: font,
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '600',
    letterSpacing: 2,
    color: colors.text,
  },
  space: { flex: 1 },
  cancel: { position: 'absolute', alignSelf: 'center' },
  cancelLabel: {
    fontFamily: font,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: colors.sub,
  },
});

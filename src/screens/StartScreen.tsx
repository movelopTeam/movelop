import { Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { font, gutter } from '../theme';

export function StartScreen({ onStart }: { onStart: () => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[styles.screen, { paddingTop: insets.top + 102, paddingBottom: insets.bottom + 32 }]}
    >
      <Text style={styles.title}>{'언제나.\n어디서나.\n개발해보세요.'}</Text>
      <Image source={require('../../assets/cube.png')} style={styles.cube} resizeMode="contain" />
      <View style={styles.space} />
      <Button
        label="Github로 시작하기"
        width={width - gutter * 2}
        icon={<Image source={require('../../assets/github.png')} style={styles.github} />}
        onPress={onStart}
      />
      <Text style={[styles.terms, { bottom: insets.bottom + 5 }]}>
        이 버튼을 누르면 <Text style={styles.link}>이용약관</Text>과{' '}
        <Text style={styles.link}>개인정보 처리방침</Text>에 동의하게됩니다
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', backgroundColor: '#FFFFFF' },
  title: {
    alignSelf: 'flex-start',
    marginLeft: 48,
    fontFamily: font,
    fontSize: 40,
    lineHeight: 49,
    fontWeight: '700',
    color: '#000000',
  },
  cube: { alignSelf: 'flex-end', width: 301, height: 310, marginTop: 8, flexShrink: 1 },
  space: { flex: 1 },
  github: { width: 20, height: 20 },
  terms: {
    position: 'absolute',
    fontFamily: font,
    fontSize: 11,
    lineHeight: 15,
    color: '#343434',
  },
  link: { fontWeight: '500', textDecorationLine: 'underline' },
});

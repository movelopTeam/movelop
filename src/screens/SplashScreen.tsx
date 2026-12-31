import { useEffect } from 'react';
import { Image, StyleSheet, useColorScheme, View } from 'react-native';

export function SplashScreen({ onDone }: { onDone: () => void }) {
  const dark = useColorScheme() === 'dark';

  useEffect(() => {
    const timer = setTimeout(onDone, 1200);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <View style={[styles.screen, dark && styles.dark]}>
      <Image
        source={
          dark ? require('../../assets/splash-dark.png') : require('../../assets/splash-light.png')
        }
        style={styles.logo}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  dark: { backgroundColor: '#141414' },
  logo: { width: 69, height: 69 },
});

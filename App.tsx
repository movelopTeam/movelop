import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MainScreen } from './src/screens/MainScreen';
import { SplashScreen } from './src/screens/SplashScreen';
import { StartScreen } from './src/screens/StartScreen';

type Screen = 'splash' | 'start' | 'main';

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash');
  const showStart = useCallback(() => setScreen('start'), []);

  return (
    <SafeAreaProvider>
      <StatusBar style={screen === 'splash' ? 'auto' : 'dark'} />
      {screen === 'splash' && <SplashScreen onDone={showStart} />}
      {/* TODO: GitHub OAuth 연결 */}
      {screen === 'start' && <StartScreen onStart={() => setScreen('main')} />}
      {screen === 'main' && <MainScreen />}
    </SafeAreaProvider>
  );
}

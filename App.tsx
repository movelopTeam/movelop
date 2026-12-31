import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { clearCache } from './src/projects';
import { LoginScreen } from './src/screens/LoginScreen';
import { MainScreen } from './src/screens/MainScreen';
import { SplashScreen } from './src/screens/SplashScreen';
import { StartScreen } from './src/screens/StartScreen';
import { clearToken, loadToken, saveToken } from './src/session';

type Screen = 'splash' | 'start' | 'login' | 'main';

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash');
  const [token, setToken] = useState('');

  const leaveSplash = useCallback(async () => {
    const saved = await loadToken().catch(() => null);
    if (saved) setToken(saved);
    setScreen(saved ? 'main' : 'start');
  }, []);

  const login = useCallback((next: string) => {
    saveToken(next).catch(() => {});
    setToken(next);
    setScreen('main');
  }, []);

  const logout = useCallback(() => {
    clearToken().catch(() => {});
    clearCache();
    setToken('');
    setScreen('start');
  }, []);

  const showStart = useCallback(() => setScreen('start'), []);

  return (
    <SafeAreaProvider>
      <StatusBar style={screen === 'splash' ? 'auto' : 'dark'} />
      {screen === 'splash' && <SplashScreen onDone={leaveSplash} />}
      {screen === 'start' && <StartScreen onStart={() => setScreen('login')} />}
      {screen === 'login' && <LoginScreen onLogin={login} onCancel={showStart} />}
      {screen === 'main' && <MainScreen token={token} onLogout={logout} />}
    </SafeAreaProvider>
  );
}

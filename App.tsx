import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { clearAI, clearSession } from './src/ai/settings';
import { clearCodespaces, wakeCodespace } from './src/codespaces';
import { clearLocal } from './src/handoff/local';
import { clearBackupSession } from './src/handoff/server';
import { clearMedia } from './src/media';
import { clearCache, type Project } from './src/projects';
import { AiSettingsScreen } from './src/screens/AiSettingsScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MainScreen } from './src/screens/MainScreen';
import { SplashScreen } from './src/screens/SplashScreen';
import { StartScreen } from './src/screens/StartScreen';
import { WorkScreen } from './src/screens/WorkScreen';
import { clearToken, loadToken, saveToken } from './src/session';
type Screen = 'splash' | 'start' | 'login' | 'main';

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash');
  const [token, setToken] = useState('');
  const [project, setProject] = useState<Project | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [fontsLoaded, fontsFailed] = useFonts({
    'Pretendard-Regular': require('./assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
  });
  const visible = fontsLoaded || fontsFailed ? screen : 'splash';

  const leaveSplash = useCallback(async () => {
    const saved = await loadToken().catch(() => null);
    if (saved) {
      setToken(saved);
      wakeCodespace(saved).catch(() => {});
    }
    setScreen(saved ? 'main' : 'start');
  }, []);

  const login = useCallback((next: string) => {
    saveToken(next).catch(() => {});
    setToken(next);
    setScreen('main');
  }, []);

  const leave = useCallback(() => {
    clearToken().catch(() => {});
    clearCache();
    clearCodespaces();
    clearMedia();
    clearBackupSession();
    clearLocal();
    setToken('');
    setProject(null);
    setAiOpen(false);
    setScreen('start');
  }, []);

  const logout = useCallback(() => {
    clearAI();
    leave();
  }, [leave]);

  const expire = useCallback(() => {
    Alert.alert('다시 로그인해 주세요', 'GitHub 연결이 끊어졌어요.');
    clearSession();
    leave();
  }, [leave]);

  const openAi = useCallback(() => setAiOpen(true), []);

  const closeProject = useCallback(() => setProject(null), []);

  // 이미 로그인한 채로 권한만 더 받으러 왔으면 취소했을 때 그대로 돌아간다
  const cancelLogin = useCallback(() => setScreen(token ? 'main' : 'start'), [token]);

  const loginAgain = useCallback(() => {
    setProject(null);
    setScreen('login');
  }, []);

  return (
    <SafeAreaProvider>
      <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
        <StatusBar style={visible === 'splash' ? 'auto' : 'dark'} />
        {visible === 'splash' && <SplashScreen onDone={leaveSplash} />}
        {visible === 'start' && <StartScreen onStart={() => setScreen('login')} />}
        {visible === 'login' && <LoginScreen onLogin={login} onCancel={cancelLogin} />}
        {visible === 'main' && (
          <MainScreen
            token={token}
            onOpen={setProject}
            onAiSettings={openAi}
            onLogout={logout}
            onExpired={expire}
          />
        )}
        {/* 돌아왔을 때 스크롤이 그대로 있도록 앞 화면 위에 겹친다 */}
        {project && (
          <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
            <WorkScreen
              key={project.id}
              token={token}
              project={project}
              onAiSettings={openAi}
              onBack={closeProject}
              onExpired={expire}
              onLogin={loginAgain}
            />
          </View>
        )}
        {aiOpen && (
          <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
            <AiSettingsScreen onBack={() => setAiOpen(false)} />
          </View>
        )}
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}

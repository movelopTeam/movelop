import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { RepoFile } from './src/files';
import { clearCache, type Project } from './src/projects';
import { CodeScreen } from './src/screens/CodeScreen';
import { FilesScreen } from './src/screens/FilesScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MainScreen } from './src/screens/MainScreen';
import { SplashScreen } from './src/screens/SplashScreen';
import { StartScreen } from './src/screens/StartScreen';
import { clearToken, loadToken, saveToken } from './src/session';

type Screen = 'splash' | 'start' | 'login' | 'main';

export default function App() {
  const [screen, setScreen] = useState<Screen>('splash');
  const [token, setToken] = useState('');
  const [project, setProject] = useState<Project | null>(null);
  const [file, setFile] = useState<RepoFile | null>(null);
  const [fontsLoaded, fontsFailed] = useFonts({
    'Pretendard-Regular': require('./assets/fonts/Pretendard-Regular.otf'),
    'Pretendard-Medium': require('./assets/fonts/Pretendard-Medium.otf'),
    'Pretendard-SemiBold': require('./assets/fonts/Pretendard-SemiBold.otf'),
    'Pretendard-Bold': require('./assets/fonts/Pretendard-Bold.otf'),
  });
  const visible = fontsLoaded || fontsFailed ? screen : 'splash';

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
    setProject(null);
    setFile(null);
    setScreen('start');
  }, []);

  const expire = useCallback(() => {
    Alert.alert('다시 로그인해 주세요', 'GitHub 연결이 끊어졌어요.');
    logout();
  }, [logout]);

  const closeProject = useCallback(() => setProject(null), []);
  const closeFile = useCallback(() => setFile(null), []);

  const showStart = useCallback(() => setScreen('start'), []);

  return (
    <SafeAreaProvider>
      <StatusBar style={visible === 'splash' ? 'auto' : 'dark'} />
      {visible === 'splash' && <SplashScreen onDone={leaveSplash} />}
      {visible === 'start' && <StartScreen onStart={() => setScreen('login')} />}
      {visible === 'login' && <LoginScreen onLogin={login} onCancel={showStart} />}
      {visible === 'main' && (
        <MainScreen token={token} onOpen={setProject} onLogout={logout} />
      )}
      {/* 돌아왔을 때 스크롤과 펼친 폴더가 그대로 있도록 앞 화면 위에 겹친다 */}
      {project && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal={!file}>
          <FilesScreen
            token={token}
            project={project}
            onOpen={setFile}
            onBack={closeProject}
            onExpired={expire}
          />
        </View>
      )}
      {project && file && (
        <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
          <CodeScreen
            token={token}
            project={project}
            file={file}
            onBack={closeFile}
            onExpired={expire}
          />
        </View>
      )}
    </SafeAreaProvider>
  );
}

import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AudioPlayer } from '../components/AudioPlayer';
import { HeaderButton } from '../components/HeaderButton';
import { Text } from '../components/Text';
import { VideoPlayer } from '../components/VideoPlayer';
import { WorkHeader } from '../components/WorkHeader';
import type { Draft } from '../drafts';
import { fileName, folderName, type RepoFile } from '../files';
import { fetchHead, GitHubError } from '../github';
import { downloadMedia, LfsError, type MediaKind, saveDraftMedia } from '../media';
import type { Project } from '../projects';
import { colors, gutter } from '../theme';
import { useBack } from './useBack';

type Props = {
  token: string;
  project: Project;
  file: RepoFile;
  kind: MediaKind;
  draft?: Draft;
  changes: number;
  onCode: () => void;
  onChanges: () => void;
  onBack: () => void;
  onExpired: () => void;
};

// 이미지, 오디오, 영상 파일을 보여준다
export function MediaScreen({
  token,
  project,
  file,
  kind,
  draft,
  changes,
  onCode,
  onChanges,
  onBack,
  onExpired,
}: Props) {
  const insets = useSafeAreaInsets();
  const [uri, setUri] = useState('');
  const [message, setMessage] = useState('');
  const [limit, setLimit] = useState<{ maxWidth: number; maxHeight: number }>();

  useBack(onBack);

  useEffect(() => {
    const stop = new AbortController();
    const load = async () => {
      setMessage('');
      try {
        const saved =
          draft ? saveDraftMedia(draft) : await downloadMedia(token, project, file, stop.signal);
        if (!stop.signal.aborted) setUri(saved);
      } catch (error) {
        if (stop.signal.aborted) return;
        if (error instanceof LfsError) return setMessage('Git LFS로 올린 파일이라 열 수 없어요');
        setMessage('파일을 불러오지 못했어요');
        if (project.local) return;
        // 내려받기 오류에는 상태 코드가 없어서 로그인이 풀렸는지 따로 확인한다
        fetchHead(token, project).catch((reason) => {
          if (stop.signal.aborted) return;
          if (reason instanceof GitHubError && reason.status === 401) onExpired();
        });
      }
    };
    load();
    return () => stop.abort();
  }, [token, project, file, draft, onExpired]);

  const fail = useCallback(
    () =>
      setMessage(
        kind === 'audio' || kind === 'video'
          ? '이 휴대폰에서 재생할 수 없는 형식이에요'
          : '이 휴대폰에서 볼 수 없는 이미지예요',
      ),
    [kind],
  );

  return (
    <View style={[styles.screen, { paddingTop: Math.max(insets.top - 6, 8) }]}>
      <WorkHeader title={fileName(file.path)} subtitle={folderName(file.path)} onBack={onBack}>
        {kind === 'svg' && <HeaderButton label="코드" onPress={onCode} />}
        {changes > 0 && <HeaderButton label={`변경 ${changes}`} onPress={onChanges} />}
      </WorkHeader>
      <View style={[styles.content, { paddingBottom: insets.bottom }]}>
        {message ? (
          <Text style={styles.message}>{message}</Text>
        ) : !uri ? (
          <ActivityIndicator style={styles.loading} color={colors.sub} />
        ) : kind === 'audio' ? (
          <AudioPlayer uri={uri} onError={fail} />
        ) : kind === 'video' ? (
          <VideoPlayer uri={uri} onError={fail} />
        ) : (
          <View style={styles.frame}>
            <Image
              accessibilityLabel={fileName(file.path)}
              source={uri}
              // 작은 사진은 늘리면 흐려져서 원래 크기까지만 키우고, SVG는 화면에 맞춰 키운다
              style={[styles.image, kind === 'image' && limit]}
              contentFit="contain"
              cachePolicy="none"
              onLoad={({ source }) => setLimit({ maxWidth: source.width, maxHeight: source.height })}
              onError={fail}
            />
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  content: { flex: 1, marginTop: 16 },
  frame: { flex: 1, marginHorizontal: gutter, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  message: {
    marginTop: 44,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
    color: colors.sub,
  },
  loading: { marginTop: 44 },
});

import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect } from 'react';
import { StyleSheet } from 'react-native';

export function VideoPlayer({ uri, onError }: { uri: string; onError: () => void }) {
  const player = useVideoPlayer(uri);

  useEffect(() => {
    if (player.status === 'error') onError();
    const listener = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') onError();
    });
    return () => listener.remove();
  }, [player, onError]);

  return <VideoView player={player} style={styles.video} contentFit="contain" nativeControls />;
}

const styles = StyleSheet.create({ video: { flex: 1, backgroundColor: '#000000' } });

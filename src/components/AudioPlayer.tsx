import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, Pressable, StyleSheet, View } from 'react-native';
import { colors, gutter } from '../theme';
import { PauseIcon, PlayIcon } from './Icons';
import { Text } from './Text';

const KNOB = 14;

const clock = (seconds: number) => {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

export function AudioPlayer({ uri, onError }: { uri: string; onError: () => void }) {
  const player = useAudioPlayer(uri, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  const [dragged, setDragged] = useState<number | null>(null); // 끄는 동안의 위치(0~1)
  const bar = useRef({ width: 1, left: 0 });

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
  }, []);

  useEffect(() => {
    if (status.error) onError();
  }, [status.error, onError]);

  const length = Number.isFinite(status.duration) ? status.duration : 0;
  const played = length > 0 ? Math.min(status.currentTime / length, 1) : 0;
  const at = dragged ?? played;

  const toggle = async () => {
    if (status.playing) return player.pause();
    if (length > 0 && status.currentTime >= length - 0.1) await player.seekTo(0);
    player.play();
  };

  const ratio = (event: GestureResponderEvent) =>
    Math.min(Math.max((event.nativeEvent.pageX - bar.current.left) / bar.current.width, 0), 1);

  const drop = async (to: number) => {
    await player.seekTo(to * length).catch(() => {});
    setDragged(null);
  };

  const skip = (seconds: number) =>
    player.seekTo(Math.min(Math.max(status.currentTime + seconds, 0), length)).catch(() => {});

  return (
    <View style={styles.player}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? '멈춤' : '재생'}
        disabled={!status.isLoaded}
        onPress={toggle}
      >
        <LinearGradient
          colors={colors.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.button}
        >
          {status.playing ? <PauseIcon /> : <PlayIcon />}
        </LinearGradient>
      </Pressable>
      <View style={styles.progress}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="재생 위치"
          accessibilityValue={{ text: `${clock(at * length)} / ${clock(length)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) =>
            skip(nativeEvent.actionName === 'increment' ? 10 : -10)
          }
          style={styles.touch}
          onLayout={({ nativeEvent }) => {
            bar.current = { width: nativeEvent.layout.width, left: gutter };
          }}
          onStartShouldSetResponder={() => length > 0}
          onResponderTerminationRequest={() => false}
          onResponderGrant={(event) => setDragged(ratio(event))}
          onResponderMove={(event) => setDragged(ratio(event))}
          onResponderRelease={(event) => drop(ratio(event))}
          onResponderTerminate={() => setDragged(null)}
        >
          <View style={styles.bar}>
            <View style={[styles.played, { width: `${at * 100}%` }]} />
          </View>
          <View style={[styles.knob, { left: `${at * 100}%` }]} />
        </View>
        <View style={styles.times}>
          <Text style={styles.time}>{clock(at * length)}</Text>
          <Text style={styles.time}>{clock(length)}</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  player: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 28 },
  button: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progress: { alignSelf: 'stretch', marginHorizontal: gutter },
  touch: { height: 44, justifyContent: 'center' },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.line },
  played: { height: 4, backgroundColor: colors.navy },
  knob: {
    position: 'absolute',
    width: KNOB,
    height: KNOB,
    marginLeft: -KNOB / 2,
    borderRadius: KNOB / 2,
    backgroundColor: colors.navy,
  },
  times: { marginTop: -4, flexDirection: 'row', justifyContent: 'space-between' },
  time: { fontSize: 14, lineHeight: 20, color: colors.sub },
});

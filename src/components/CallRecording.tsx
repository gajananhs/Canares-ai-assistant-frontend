import React, { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Text } from './Text';
import { Button } from './ui';
import { ApiError } from '../api/client';
import { calls as callsApi } from '../api/endpoints';
import { colors, radius, spacing, type } from '../theme';

/** Only one recording plays at a time: starting one pauses whichever was playing. */
let pauseCurrent: (() => void) | null = null;

export function claimPlayback(pause: () => void) {
  if (pauseCurrent !== pause) pauseCurrent?.();
  pauseCurrent = pause;
}

const clock = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

function NativePlayer({ url }: { url: string }) {
  const player = useAudioPlayer(url, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);
  const [width, setWidth] = useState(0);

  const pause = useCallback(() => {
    try {
      player.pause();
    } catch {
      // The player is already released once its card has gone.
    }
  }, [player]);

  const start = useCallback(() => {
    claimPlayback(pause);
    player.play();
  }, [player, pause]);

  useEffect(() => {
    start();
    return () => {
      if (pauseCurrent === pause) pauseCurrent = null;
    };
  }, [start, pause]);

  // Leaving the screen stops the sound.
  useFocusEffect(useCallback(() => pause, [pause]));

  async function toggle() {
    if (status.playing) return pause();
    if (status.duration && status.currentTime >= status.duration - 0.25) await player.seekTo(0);
    start();
  }

  const progress = status.duration ? Math.min(1, status.currentTime / status.duration) : 0;

  return (
    <View style={styles.player}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pause recording' : 'Play recording'}
        onPress={() => void toggle()}
        hitSlop={8}
        style={styles.toggle}
      >
        {status.playing ? (
          <View style={styles.pauseIcon}>
            <View style={styles.pauseBar} />
            <View style={styles.pauseBar} />
          </View>
        ) : (
          <View style={styles.playIcon} />
        )}
      </Pressable>
      <Pressable
        accessibilityLabel="Seek in recording"
        style={styles.seek}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          if (width && status.duration) void player.seekTo((e.nativeEvent.locationX / width) * status.duration);
        }}
      >
        <View pointerEvents="none" style={styles.track}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
      </Pressable>
      <Text style={styles.time}>
        {status.isLoaded ? `${clock(status.currentTime)} / ${clock(status.duration)}` : 'Loading…'}
      </Text>
    </View>
  );
}

/** Plays one call's recording inside the app, on web and on Android. */
export function CallRecording({ callId }: { callId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function play() {
    setError(null);
    setLoading(true);
    try {
      const link = await callsApi.recordingLink(callId);
      setUrl(link.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not play the recording.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={{ gap: spacing.xs, alignItems: 'flex-start', alignSelf: 'stretch' }}>
      {url ? (
        Platform.OS === 'web' ? (
          React.createElement('audio', { src: url, controls: true, autoPlay: true, style: { width: '100%' } })
        ) : (
          <NativePlayer url={url} />
        )
      ) : (
        <Button title={loading ? 'Loading…' : 'Play recording'} variant="ghost" size="small" onPress={() => void play()} disabled={loading} />
      )}
      {error ? <Text style={{ ...type.body, color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  player: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: spacing.sm },
  toggle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceAlt,
  },
  playIcon: {
    marginLeft: 3,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 11,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: colors.text,
  },
  pauseIcon: { flexDirection: 'row', gap: 4 },
  pauseBar: { width: 4, height: 14, backgroundColor: colors.text },
  seek: { flex: 1, height: 32, justifyContent: 'center' },
  track: { height: 4, borderRadius: radius.sm, backgroundColor: colors.borderSoft, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.text },
  time: { ...type.body, fontSize: 12, color: colors.textMuted },
});

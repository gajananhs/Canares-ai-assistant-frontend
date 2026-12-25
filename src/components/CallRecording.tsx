import React, { useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Text } from './Text';
import { Button } from './ui';
import { ApiError } from '../api/client';
import { calls as callsApi } from '../api/endpoints';
import { colors, spacing, type } from '../theme';

/** Plays one call's recording: in the page on web, in the phone's own player on Android. */
export function CallRecording({ callId }: { callId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function play() {
    setError(null);
    setLoading(true);
    try {
      const link = await callsApi.recordingLink(callId);
      if (Platform.OS === 'web') setUrl(link.url);
      else await Linking.openURL(link.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not play the recording.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <View style={{ gap: spacing.xs, alignItems: 'flex-start', alignSelf: 'stretch' }}>
      {url ? (
        React.createElement('audio', { src: url, controls: true, autoPlay: true, style: { width: '100%' } })
      ) : (
        <Button title={loading ? 'Loading…' : 'Play recording'} variant="ghost" size="small" onPress={() => void play()} disabled={loading} />
      )}
      {error ? <Text style={{ ...type.body, color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

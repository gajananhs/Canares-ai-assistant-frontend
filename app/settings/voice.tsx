import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { Body, Card } from '../../src/components/ui';
import { SettingsSubpageHeader, SettingsToggle } from '../../src/components/SettingsCommon';
import { SpeechIcon } from '../../src/components/SettingsIcons';
import { storage, userScopedKey } from '../../src/lib/storage';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing } from '../../src/theme';

/** Same key the Assistant tab and the notification reader use (see
 *  app/(tabs)/index.tsx and NotificationAlerts.tsx): '1' means on. */
const VOICE_KEY_BASE = 'canaresai.voiceReplies';

/**
 * "Voice replies": whether the assistant reads its answers (and incoming
 * alerts) aloud. The choice is kept on this device, per signed-in account.
 * The Assistant tab re-reads it each time it comes back into view, so a
 * change made here applies to the very next reply.
 */
export default function VoiceSettings() {
  const { user } = useAuth();
  const contentWidth = useContentWidth();
  const key = userScopedKey(VOICE_KEY_BASE, user?.id ?? null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void storage.get(key).then((saved) => {
      if (!cancelled) setOn(saved === '1');
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  function change(next: boolean) {
    setOn(next);
    void storage.set(key, next ? '1' : '0');
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Stack.Screen options={{ title: 'Voice', headerShown: false }} />
      <SettingsSubpageHeader title="Voice" />
      <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Card>
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>
            Reads the assistant's replies and new alerts aloud. When you ask by voice, it listens again after
            answering, so you can keep talking.
          </Body>
        </View>
        <SettingsToggle icon={<SpeechIcon size={20} />} label="Voice replies" value={on} onValueChange={change} isLast />
      </Card>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
});

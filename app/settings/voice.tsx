import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useAuth } from '../../src/auth/AuthContext';
import { Body } from '../../src/components/ui';
import { SpeechIcon } from '../../src/components/SettingsIcons';
import { storage, userScopedKey } from '../../src/lib/storage';
import { SettingsCard, SettingsPage, SettingsToggle, StatusPill } from '../../src/components/SettingsCommon';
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
    <SettingsPage title="Voice" tinted>
      <SettingsCard>
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>
            Reads the assistant's replies and new alerts aloud. When you ask by voice, it listens again after
            answering, so you can keep talking.
          </Body>
        </View>
        <StatusPill text={on ? 'On' : 'Off'} tone={on ? 'good' : 'neutral'} />
        <SettingsToggle icon={<SpeechIcon size={20} />} label="Voice replies" value={on} onValueChange={change} isLast />
      </SettingsCard>
    </SettingsPage>
  );
}

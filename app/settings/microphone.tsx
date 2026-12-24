import React, { useCallback, useEffect, useState } from 'react';
import { AppState, ScrollView, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { Body, Button, Card, Pill } from '../../src/components/ui';
import { SettingsSubpageHeader } from '../../src/components/SettingsCommon';
import {
  checkPermission,
  needsSettings,
  openPermissionSettings,
  requestPermission,
  type PermissionCheckResult,
} from '../../src/lib/permissions';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing } from '../../src/theme';

/**
 * Mirrors the same reusable permission state (src/lib/permissions.ts) shown
 * on first-launch onboarding (app/permissions-onboarding.tsx), so the status
 * stays visible afterwards too — onboarding only ever runs once per install,
 * but a person can revoke mic access from Android Settings at any later
 * point, with no other in-app signal that voice input quietly stopped
 * working. Microphone is optional (typing always works), so this never
 * blocks anything — it's purely status plus a way to fix it.
 */
export default function MicrophoneSettings() {
  const contentWidth = useContentWidth();
  const [result, setResult] = useState<PermissionCheckResult | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(() => {
    void checkPermission('microphone').then(setResult);
  }, []);

  useEffect(() => {
    refresh();
    // Returning from "Open Settings" backgrounds and resumes the app with no
    // callback of its own — becoming active again is the only signal that
    // the person may have changed the OS permission.
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const granted = result?.status === 'granted';
  const blocked = result ? needsSettings(result) : false;
  const unsupported = result?.status === 'unsupported';

  async function handleRequest() {
    setBusy(true);
    setResult(await requestPermission('microphone'));
    setBusy(false);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <Stack.Screen options={{ title: 'Microphone', headerShown: false }} />
      <SettingsSubpageHeader title="Microphone" />
      <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Card>
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>Lets you speak to the assistant instead of typing. Typing always works without this.</Body>
        </View>
        {unsupported ? (
          <Body muted>Not available on this platform.</Body>
        ) : (
          <>
            <Pill
              text={granted ? 'Microphone access on' : blocked ? 'Microphone access off' : 'Not set up yet'}
              tone={granted ? 'good' : blocked ? 'bad' : 'neutral'}
            />
            {!granted ? (
              <View style={{ marginTop: spacing.sm }}>
                {blocked ? (
                  <Button title="Open Settings" variant="secondary" size="small" onPress={() => void openPermissionSettings()} />
                ) : (
                  <Button title="Allow microphone" onPress={handleRequest} loading={busy} />
                )}
              </View>
            ) : null}
          </>
        )}
      </Card>
    </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
});

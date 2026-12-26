import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, View } from 'react-native';
import { Body } from '../../src/components/ui';
import {
  checkPermission,
  needsSettings,
  openPermissionSettings,
  requestPermission,
  type PermissionCheckResult,
} from '../../src/lib/permissions';
import { SettingsCard, SettingsPage, StatusPill, WideButton } from '../../src/components/SettingsCommon';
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
    <SettingsPage title="Microphone">
      <SettingsCard>
        <FontAwesome5 name="microphone-alt" solid size={28} color={colors.blue500} />
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>Lets you speak to the assistant instead of typing. Typing always works without this.</Body>
        </View>
        {unsupported ? (
          <Body muted>Not available on this platform.</Body>
        ) : (
          <>
            <StatusPill
              text={granted ? 'Microphone access on' : blocked ? 'Microphone access off' : 'Not set up yet'}
              tone={granted ? 'good' : blocked ? 'bad' : 'neutral'}
            />
            {!granted ? (
              <View style={{ marginTop: spacing.sm }}>
                {blocked ? (
                  <WideButton outline title="Open Settings" onPress={() => void openPermissionSettings()} />
                ) : (
                  <WideButton title="Allow microphone" onPress={() => void handleRequest()} loading={busy} />
                )}
              </View>
            ) : null}
          </>
        )}
      </SettingsCard>
    </SettingsPage>
  );
}

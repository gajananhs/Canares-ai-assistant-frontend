import React, { useCallback, useEffect, useState } from 'react';
import { router } from 'expo-router';
import { AppState, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../src/components/Text';
import { Body, Button, Card, H1, H2, Pill } from '../src/components/ui';
import {
  checkPermission,
  needsSettings,
  openPermissionSettings,
  requestPermission,
  type PermissionCheckResult,
  type PermissionKind,
} from '../src/lib/permissions';
import type { User } from '../src/api/types';
import { needsPhoneVerification } from '../src/lib/phoneGate';
import { STORAGE_KEYS, storage } from '../src/lib/storage';
import { colors, spacing } from '../src/theme';

/** Set once this screen has been completed, so it only ever shows on the
 *  very first launch of a given install — not every time someone logs in,
 *  and not again after an update (only a fresh install clears it, the same
 *  as the permissions themselves). Not user-scoped: permission state lives
 *  on the device, not the account. */
const ONBOARDING_DONE_KEY = 'canaresai.permissionsOnboardingDone';

export async function hasCompletedPermissionsOnboarding(): Promise<boolean> {
  if (Platform.OS === 'web') return true; // nothing to onboard — browsers prompt inline, on first real use
  return (await storage.get(ONBOARDING_DONE_KEY)) === '1';
}

/** Where a just-signed-in user should land: this screen on their very first
 *  native launch, straight to the tabs every time after. login.tsx and
 *  register.tsx both route through this instead of hardcoding '/(tabs)',
 *  so neither one can accidentally skip onboarding on a fresh install. */
export async function routeAfterSignIn(): Promise<'/verify-phone' | '/permissions-onboarding' | '/(tabs)'> {
  // An account with no confirmed mobile number confirms one first (see
  // src/lib/phoneGate.ts). Read from the stored session rather than taken as
  // an argument: the callers have only just signed in, and React has not
  // handed them the new user yet.
  if (await needsPhoneVerification(await storedUser())) return '/verify-phone';
  return (await hasCompletedPermissionsOnboarding()) ? '/(tabs)' : '/permissions-onboarding';
}

async function storedUser(): Promise<User | null> {
  try {
    const raw = await storage.get(STORAGE_KEYS.user);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

/** What first launch asks about. 'callMonitoring' is left out on purpose: it
 *  is asked for only when someone switches "Missed & declined calls" on (see
 *  app/settings/call-cover.tsx), next to the explanation of what it is for. */
type OnboardingKind = Exclude<PermissionKind, 'callMonitoring'>;

interface PermissionItem {
  kind: OnboardingKind;
  glyph: string;
  title: string;
  why: string;
  /** Essential permissions gate the primary Continue button; optional ones
   *  never do — voice input is a convenience, typing always works. Treating
   *  a permission as a hard requirement to even open the app is both bad
   *  UX and against Play Store policy, so even "essential" here only
   *  blocks the main button — a smaller link still lets the person move on
   *  without it (see Continue below). */
  essential: boolean;
}

const ITEMS: PermissionItem[] = [
  {
    kind: 'notifications',
    glyph: '🔔',
    title: 'Notifications',
    why: 'Reminders, calendar events, and incoming WhatsApp messages reach you as a phone notification — even when the app is closed.',
    essential: true,
  },
  {
    kind: 'microphone',
    glyph: '🎙️',
    title: 'Microphone',
    why: 'Speak to the assistant instead of typing, and have its replies read back to you. Everything still works by typing if you skip this.',
    essential: false,
  },
  {
    kind: 'contacts',
    glyph: '👤',
    title: 'Contacts',
    why: 'Pick who to call straight from your phone’s address book on the Calls tab. You can still type a number by hand if you skip this.',
    essential: false,
  },
];

function statusPill(result: PermissionCheckResult | null) {
  if (!result) return <Pill text="Checking…" tone="neutral" />;
  if (result.status === 'granted') return <Pill text="Granted" tone="good" />;
  if (result.status === 'blocked') return <Pill text="Blocked" tone="bad" />;
  if (result.status === 'unsupported') return <Pill text="Not available" tone="neutral" />;
  return <Pill text="Not granted" tone="warn" />;
}

export default function PermissionsOnboarding() {
  const [results, setResults] = useState<Record<OnboardingKind, PermissionCheckResult | null>>({
    notifications: null,
    microphone: null,
    contacts: null,
  });
  const [busyKind, setBusyKind] = useState<OnboardingKind | null>(null);

  // On a real Android/iOS device this reads actual OS permission state —
  // nothing here is simulated. If the person already granted these (e.g.
  // re-installing), both start out "Granted" and Continue is live right away.
  const refresh = useCallback(() => {
    void Promise.all(ITEMS.map((item) => checkPermission(item.kind))).then((checked) => {
      setResults((prev) => {
        const next = { ...prev };
        ITEMS.forEach((item, i) => {
          next[item.kind] = checked[i];
        });
        return next;
      });
    });
  }, []);

  useEffect(() => {
    refresh();
    // Re-check when returning from Settings (Open Settings backgrounds the
    // app; there's no callback for "they changed it and came back", so the
    // app becoming active again is the signal to re-read real OS state).
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const finish = useCallback(() => {
    void storage.set(ONBOARDING_DONE_KEY, '1');
    router.replace('/(tabs)');
  }, []);

  async function handleRequest(kind: OnboardingKind) {
    setBusyKind(kind);
    // The actual Android/iOS system permission dialog appears here — this
    // calls Notifications.requestPermissionsAsync() / expo-speech-recognition's
    // requestPermissionsAsync() under the hood (see src/lib/permissions.ts),
    // never a screen this app draws itself.
    const result = await requestPermission(kind);
    setResults((prev) => ({ ...prev, [kind]: result }));
    setBusyKind(null);
  }

  const essentialPending = ITEMS.filter((item) => item.essential).some(
    (item) => results[item.kind]?.status !== 'granted'
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <H1>Before you start</H1>
      <Body muted>
        CanaresAI Assistant works best with a couple of permissions. You can change any of these
        later in Settings.
      </Body>

      <View style={styles.list}>
        {ITEMS.map((item) => {
          const result = results[item.kind];
          const blocked = result ? needsSettings(result) : false;
          const granted = result?.status === 'granted';
          const unsupported = result?.status === 'unsupported';
          return (
            <Card key={item.kind} style={styles.row}>
              <View style={styles.rowHeader}>
                <View style={styles.rowTitle}>
                  <Text style={styles.glyph}>{item.glyph}</Text>
                  <H2>{item.title}</H2>
                </View>
                {statusPill(result)}
              </View>
              <Body muted>{item.why}</Body>
              {!granted && !unsupported && (
                <View style={styles.rowAction}>
                  {blocked ? (
                    <Button
                      title="Open Settings"
                      variant="secondary"
                      size="small"
                      onPress={() => void openPermissionSettings()}
                    />
                  ) : (
                    <Button
                      title={`Allow ${item.title.toLowerCase()}`}
                      variant="secondary"
                      size="small"
                      loading={busyKind === item.kind}
                      onPress={() => void handleRequest(item.kind)}
                    />
                  )}
                </View>
              )}
            </Card>
          );
        })}
      </View>

      <View style={styles.footer}>
        <Button title="Continue" onPress={finish} disabled={essentialPending} />
        {essentialPending && (
          <Button title="Skip for now" variant="link" size="small" onPress={finish} />
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.xl, paddingTop: spacing.xxl, gap: spacing.lg, maxWidth: 480, alignSelf: 'center', width: '100%' },
  list: { gap: spacing.md },
  row: { gap: spacing.sm },
  rowHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  rowTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  glyph: { fontSize: 20 },
  rowAction: { flexDirection: 'row' },
  footer: { marginTop: spacing.lg, alignItems: 'stretch', gap: spacing.sm },
});

import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { API_BASE_URL, APP_WEB_URL, ApiError } from '../../src/api/client';
import { Link } from 'expo-router';
import {
  calendar as calendarApi,
  notifications as notificationsApi,
  subscriptions,
  whatsappEmbeddedSignup,
  whatsappLink,
} from '../../src/api/endpoints';
import type { CalendarConnectionsResponse, WhatsappLink, WhatsappTenantAccount } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import { connectGoogleCalendar } from '../../src/auth/useGoogleCalendarConnect';
import { Body, Button, Card, ErrorNote, H2, IconTile, Loading, Pill } from '../../src/components/ui';
import { hasLocallyRegisteredPushToken, registerForPushNotifications } from '../../src/lib/pushNotifications';
import {
  checkPermission,
  needsSettings,
  openPermissionSettings,
  requestPermission,
  type PermissionCheckResult,
} from '../../src/lib/permissions';
import { registerForWebPush } from '../../src/lib/webPush';
import { storage, STORAGE_KEYS, userScopedKey } from '../../src/lib/storage';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, spacing, type, edge } from '../../src/theme';

export default function Settings() {
  const { user, signOut, busy } = useAuth();
  const router = useRouter();
  const contentWidth = useContentWidth();

  const data = useApi(
    async () => {
      const [planRes, prefsRes, linkRes] = await Promise.allSettled([
        subscriptions.current(),
        notificationsApi.preferences(),
        whatsappLink.get(),
      ]);
      return {
        plan: planRes.status === 'fulfilled' ? planRes.value : null,
        prefs: prefsRes.status === 'fulfilled' ? prefsRes.value : null,
        waLink: linkRes.status === 'fulfilled' ? linkRes.value : null,
      };
    },
    []
  );

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/login');
  }

  if (data.loading) return <Loading />;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
    >
      <ErrorNote message={data.error} />

      <Card>
        <H2>Account</H2>
        <Row label="Name" value={user?.name ?? '—'} />
        <Row label="Email" value={user?.email ?? '—'} />
        <Row label="Role" value={user?.role ?? '—'} />
        <Row label="Timezone" value={user?.timezone ?? '—'} />
        <View style={styles.emailVerifyRow}>
          <Pill
            text={user?.emailVerified ? 'Email verified' : 'Email not verified'}
            tone={user?.emailVerified ? 'good' : 'warn'}
          />
          {!user?.emailVerified && user?.email ? (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/(auth)/verify-email', params: { email: user.email } })
              }
              hitSlop={8}
            >
              <Text style={styles.verifyNowLink}>Verify now</Text>
            </Pressable>
          ) : null}
        </View>
      </Card>

      <Card>
        <H2>Subscription</H2>
        {data.data?.plan ? (
          <>
            <Row label="Plan" value={data.data.plan.plan?.name ?? data.data.plan.subscription.planId} />
            <Row label="Status" value={data.data.plan.subscription.status} />
            {data.data.plan.subscription.currentPeriodEnd ? (
              <Row
                label="Renews"
                value={new Date(data.data.plan.subscription.currentPeriodEnd).toLocaleDateString()}
              />
            ) : null}
          </>
        ) : (
          <Body muted>Subscription details unavailable.</Body>
        )}
        <View style={{ marginTop: spacing.md }}>
          <Link href="/billing" asChild>
            <Pressable accessibilityRole="button" style={styles.linkButton}>
              <Text style={styles.linkButtonText}>Manage plan & billing</Text>
            </Pressable>
          </Link>
        </View>
      </Card>

      <NotificationsCard
        prefs={(data.data?.prefs as NotificationPreferences | null) ?? null}
        onPrefsChanged={(prefs) =>
          data.setData(data.data ? { ...data.data, prefs: prefs as Record<string, unknown> } : data.data)
        }
      />

      <VoiceRepliesCard userId={user?.id ?? null} />

      <MicrophoneCard />

      <GoogleCalendarCard />

      <Card>
        <H2>Connection</H2>
        <Row label="API" value={API_BASE_URL} />
        <Row label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
      </Card>

      <WhatsappAgentCard
        link={data.data?.waLink ?? null}
        onChanged={(link) => data.setData(data.data ? { ...data.data, waLink: link } : data.data)}
      />

      <WhatsappBusinessCard />

      <View style={styles.signOutRow}>
        <Button title="Sign out" variant="linkDanger" onPress={handleSignOut} loading={busy} />
      </View>
      <View style={{ height: spacing.xl }} />
    </ScrollView>
  );
}

const PUSH_STATUS_TEXT: Record<string, string> = {
  web: 'Not available in a browser — install the mobile app for push notifications.',
  simulator: 'Push notifications only work on a real device, not a simulator.',
  permission_denied: 'Notification permission is needed — tap again to allow it.',
  permission_blocked: 'Notification permission is off for this app.',
  no_project_id: "This build isn't linked to an Expo project yet (run `eas init`), so push can't be set up yet.",
  error: 'Could not register this device just now. Try again in a moment.',
};

const WEB_PUSH_STATUS_TEXT: Record<string, string> = {
  unsupported: "This browser doesn't support push notifications.",
  permission_denied: 'Notification permission was denied. Allow it in your browser settings, then try again.',
  not_configured: 'Push is not set up on the server yet.',
  error: 'Could not subscribe this browser just now. Try again in a moment.',
};

interface NotificationPreferences {
  pushEnabled?: boolean;
  reminderEnabled?: boolean;
  calendarEnabled?: boolean;
  callEnabled?: boolean;
  soundEnabled?: boolean;
  vibrationEnabled?: boolean;
  quietHoursStart?: string | null;
  quietHoursEnd?: string | null;
  morningBriefingEnabled?: boolean;
  morningBriefingTime?: string;
}

/** "22:00" / "07:30" — empty is valid (clears quiet hours). */
function isValidClockTime(value: string): boolean {
  if (!value) return true;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function formatDeliveryTime(iso: string | null | undefined): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return '';
  }
}

/**
 * WhatsApp messages, reminders and events already notify in-app; this is
 * what turns those into an actual phone notification (and, with voice
 * replies on in the Assistant tab, a spoken alert) even when the app isn't
 * open. See src/lib/pushNotifications.ts for why it can fail on native too.
 *
 * Four different claims are shown here, never collapsed into one badge —
 * each can be true while the others are false:
 *  1. OS permission granted — Android/the browser will let a notification
 *     show at all.
 *  2. Device token registered — this device actually told the backend its
 *     push address.
 *  3. Backend delivery configured — the account is opted in AND the
 *     backend has at least one such address on file for it.
 *  4. Last dispatch result — what really happened the last time a push was
 *     attempted; "Send test notification" generates a fresh one on demand.
 */
function NotificationsCard({
  prefs,
  onPrefsChanged,
}: {
  prefs: NotificationPreferences | null;
  onPrefsChanged: (prefs: NotificationPreferences) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [statusBlocked, setStatusBlocked] = useState(false);

  const [permission, setPermission] = useState<PermissionCheckResult | null>(null);
  const [localTokenPresent, setLocalTokenPresent] = useState(false);
  const [pushStatus, setPushStatus] = useState<{
    pushEnabledPreference: boolean;
    deviceTokenCount: number;
    lastPushDelivery: { status: string; createdAt: string; deliveredAt: string | null } | null;
  } | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [prefError, setPrefError] = useState<string | null>(null);
  const [quietStart, setQuietStart] = useState(prefs?.quietHoursStart ?? '');
  const [quietEnd, setQuietEnd] = useState(prefs?.quietHoursEnd ?? '');
  const [quietBusy, setQuietBusy] = useState(false);
  const [briefingTime, setBriefingTime] = useState(prefs?.morningBriefingTime ?? '07:00');
  const [briefingTimeBusy, setBriefingTimeBusy] = useState(false);

  const refreshStatuses = useCallback(() => {
    void checkPermission('notifications').then(setPermission);
    if (Platform.OS !== 'web') void hasLocallyRegisteredPushToken().then(setLocalTokenPresent);
    void notificationsApi.pushStatus().then(setPushStatus).catch(() => undefined);
  }, []);

  useEffect(() => {
    refreshStatuses();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshStatuses();
    });
    return () => subscription.remove();
  }, [refreshStatuses]);

  useEffect(() => {
    setQuietStart(prefs?.quietHoursStart ?? '');
    setQuietEnd(prefs?.quietHoursEnd ?? '');
  }, [prefs?.quietHoursStart, prefs?.quietHoursEnd]);

  useEffect(() => {
    setBriefingTime(prefs?.morningBriefingTime ?? '07:00');
  }, [prefs?.morningBriefingTime]);

  async function handleEnable() {
    setBusy(true);
    setStatus(null);
    setStatusBlocked(false);
    try {
      if (Platform.OS === 'web') {
        const result = await registerForWebPush();
        setStatus(
          result.subscribed
            ? 'Push notifications are on for this browser. Note: a closed or background tab only shows a visual alert — it cannot be read aloud. Keep the tab open for voice.'
            : WEB_PUSH_STATUS_TEXT[result.reason ?? 'error']
        );
        return;
      }
      const result = await registerForPushNotifications();
      const baseText = result.token
        ? 'Push notifications are on for this device.'
        : PUSH_STATUS_TEXT[result.reason ?? 'error'];
      // Temporary diagnostic: when registration fails with no more specific
      // reason, show the actual thrown error message alongside the generic
      // text instead of hiding it — this is the only way to see what's
      // really failing on a release build, since those strip console output
      // but this travels through normal UI state. Safe to remove once push
      // registration is confirmed working end to end.
      setStatus(result.reason === 'error' && result.detail ? `${baseText}\n(${result.detail})` : baseText);
      setStatusBlocked(result.reason === 'permission_blocked');
    } finally {
      setBusy(false);
      refreshStatuses();
    }
  }

  async function handleSendTest() {
    setTestBusy(true);
    setTestResult(null);
    try {
      await notificationsApi.sendTestPush();
      setTestResult('Sent. Check your notification shade in a few seconds, then refresh below.');
    } catch (err) {
      setTestResult(err instanceof ApiError ? err.message : 'Could not send a test notification.');
    } finally {
      setTestBusy(false);
      // The delivery worker runs asynchronously — give it a moment before
      // re-reading status, rather than showing the previous attempt's result.
      setTimeout(refreshStatuses, 2500);
    }
  }

  async function handleToggle(key: keyof NotificationPreferences, value: boolean) {
    setPrefError(null);
    const prev = prefs ?? {};
    onPrefsChanged({ ...prev, [key]: value }); // optimistic
    try {
      const updated = await notificationsApi.updatePreferences({ [key]: value });
      onPrefsChanged(updated as NotificationPreferences);
    } catch (err) {
      onPrefsChanged(prev); // roll back
      setPrefError(err instanceof ApiError ? err.message : 'Could not save that preference.');
    }
  }

  async function handleSaveQuietHours() {
    setPrefError(null);
    if (!isValidClockTime(quietStart) || !isValidClockTime(quietEnd)) {
      setPrefError('Use 24-hour HH:mm, e.g. 22:00 and 07:00.');
      return;
    }
    setQuietBusy(true);
    try {
      const updated = await notificationsApi.updatePreferences({
        quietHoursStart: quietStart || null,
        quietHoursEnd: quietEnd || null,
      });
      onPrefsChanged(updated as NotificationPreferences);
    } catch (err) {
      setPrefError(err instanceof ApiError ? err.message : 'Could not save quiet hours.');
    } finally {
      setQuietBusy(false);
    }
  }

  async function handleSaveBriefingTime() {
    setPrefError(null);
    if (!isValidClockTime(briefingTime) || !briefingTime) {
      setPrefError('Use 24-hour HH:mm, e.g. 07:00.');
      return;
    }
    setBriefingTimeBusy(true);
    try {
      const updated = await notificationsApi.updatePreferences({ morningBriefingTime: briefingTime });
      onPrefsChanged(updated as NotificationPreferences);
    } catch (err) {
      setPrefError(err instanceof ApiError ? err.message : 'Could not save the briefing time.');
    } finally {
      setBriefingTimeBusy(false);
    }
  }

  const permissionGranted = permission?.status === 'granted';
  const permissionBlocked = permission ? needsSettings(permission) : false;
  const configured = Boolean(pushStatus?.pushEnabledPreference && pushStatus?.deviceTokenCount);
  const lastDelivery = pushStatus?.lastPushDelivery ?? null;

  return (
    <Card>
      <H2>Notifications</H2>
      <View style={{ marginBottom: spacing.sm }}>
        <Body muted>
          New WhatsApp messages, due reminders and upcoming events can alert you here. Turn on "Voice replies"
          under Voice below to have them read aloud too.
        </Body>
      </View>

      <View style={{ gap: spacing.xs }}>
        <StatusLine
          label="OS permission"
          tone={permissionGranted ? 'good' : permissionBlocked ? 'bad' : 'warn'}
          text={permissionGranted ? 'Granted' : permissionBlocked ? 'Blocked' : 'Not granted yet'}
        />
        {Platform.OS !== 'web' ? (
          <StatusLine
            label="Device registration"
            tone={localTokenPresent ? 'good' : 'warn'}
            text={localTokenPresent ? 'Registered' : 'Not registered yet'}
          />
        ) : null}
        <StatusLine
          label="Backend delivery"
          tone={configured ? 'good' : 'warn'}
          text={
            configured
              ? `Configured — ${pushStatus?.deviceTokenCount} device(s) on file`
              : pushStatus?.pushEnabledPreference
                ? 'Opted in, but no device is on file yet'
                : 'Not opted in yet'
          }
        />
        <StatusLine
          label="Last dispatch"
          tone={lastDelivery?.status === 'delivered' ? 'good' : lastDelivery?.status === 'failed' ? 'bad' : 'warn'}
          text={
            lastDelivery
              ? `${lastDelivery.status === 'delivered' ? 'Delivered' : lastDelivery.status === 'failed' ? 'Failed' : 'Queued'} ${formatDeliveryTime(lastDelivery.deliveredAt ?? lastDelivery.createdAt)}`
              : 'No push has been attempted yet'
          }
        />
      </View>

      <View style={{ marginTop: spacing.sm, flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <Button title="Enable push notifications" onPress={handleEnable} loading={busy} size="small" />
        <Button title="Send test notification" variant="secondary" onPress={handleSendTest} loading={testBusy} size="small" />
        {permissionBlocked || statusBlocked ? (
          <Button title="Open Android App Settings" variant="secondary" size="small" onPress={() => void openPermissionSettings()} />
        ) : null}
      </View>
      {status ? (
        <View style={{ marginTop: spacing.sm }}>
          <Body muted>{status}</Body>
        </View>
      ) : null}
      {testResult ? (
        <View style={{ marginTop: spacing.xs }}>
          <Body muted>{testResult}</Body>
        </View>
      ) : null}

      <View style={styles.divider} />

      <SettingsToggle
        icon="⏰"
        label="Reminder notifications"
        value={prefs?.reminderEnabled !== false}
        onValueChange={(v) => handleToggle('reminderEnabled', v)}
      />
      <SettingsToggle
        icon="📅"
        label="Calendar event notifications"
        value={prefs?.calendarEnabled !== false}
        onValueChange={(v) => handleToggle('calendarEnabled', v)}
      />
      <SettingsToggle
        icon="📞"
        label="Call notifications"
        value={prefs?.callEnabled !== false}
        onValueChange={(v) => handleToggle('callEnabled', v)}
      />
      <SettingsToggle
        icon="🔊"
        label="Sound"
        value={prefs?.soundEnabled !== false}
        onValueChange={(v) => handleToggle('soundEnabled', v)}
      />
      <SettingsToggle
        icon="📳"
        label="Vibration"
        value={prefs?.vibrationEnabled !== false}
        onValueChange={(v) => handleToggle('vibrationEnabled', v)}
      />
      <Body muted>
        Sound only applies to an alert shown while the app is open. Android fixes each notification category's own
        sound and vibration once it's created — to change those for background alerts, use "Open Android App
        Settings" above, then this app's notification categories.
      </Body>

      <View style={styles.divider} />

      <Text style={styles.rowLabel}>Quiet hours (push only — in-app and email still arrive)</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.xs }}>
        <TextInput
          value={quietStart}
          onChangeText={setQuietStart}
          placeholder="22:00"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { flex: 1 }]}
        />
        <Text style={styles.rowLabel}>to</Text>
        <TextInput
          value={quietEnd}
          onChangeText={setQuietEnd}
          placeholder="07:00"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { flex: 1 }]}
        />
      </View>
      <View style={{ marginTop: spacing.sm, alignItems: 'flex-start' }}>
        <Button title="Save quiet hours" variant="secondary" size="small" onPress={handleSaveQuietHours} loading={quietBusy} />
      </View>

      <View style={styles.divider} />

      <SettingsToggle
        icon="☀️"
        label="Morning briefing"
        value={prefs?.morningBriefingEnabled === true}
        onValueChange={(v) => handleToggle('morningBriefingEnabled', v)}
      />
      <Body muted>A daily digest of today's events, reminders and due tasks, sent once at the time below.</Body>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginTop: spacing.xs }}>
        <TextInput
          value={briefingTime}
          onChangeText={setBriefingTime}
          placeholder="07:00"
          placeholderTextColor={colors.textMuted}
          style={[styles.input, { flex: 1 }]}
        />
        <Button title="Save time" variant="secondary" size="small" onPress={handleSaveBriefingTime} loading={briefingTimeBusy} />
      </View>

      <ErrorNote message={prefError} />
    </Card>
  );
}

/** Same key the Assistant tab and the notification reader use (see
 *  app/(tabs)/index.tsx and NotificationAlerts.tsx): '1' means on. */
const VOICE_KEY_BASE = 'canaresai.voiceReplies';

/**
 * "Voice replies": whether the assistant reads its answers (and incoming
 * alerts) aloud. This used to be a small text toggle under the chat box;
 * it lives here now so the chat screen is only the conversation. The choice
 * is kept on this device, per signed-in account. The Assistant tab re-reads
 * it each time it comes back into view, so a change made here applies to
 * the very next reply.
 */
function VoiceRepliesCard({ userId }: { userId: string | null }) {
  const key = userScopedKey(VOICE_KEY_BASE, userId);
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
    <Card>
      <H2>Voice</H2>
      <View style={{ marginBottom: spacing.sm }}>
        <Body muted>
          Reads the assistant's replies and new alerts aloud. When you ask by voice, it listens again after
          answering, so you can keep talking.
        </Body>
      </View>
      <SettingsToggle icon="🗣" label="Voice replies" value={on} onValueChange={change} />
    </Card>
  );
}

/**
 * Presentational wrapper around the real Switch used by every toggle row on
 * this screen — adds the icon tile and themed track color, nothing else.
 * value/onValueChange are passed straight through unchanged, so every
 * toggle's actual behaviour (optimistic update, rollback on error, the
 * backend call it fires) is exactly what it was before.
 */
function SettingsToggle({
  icon,
  label,
  value,
  onValueChange,
}: {
  icon: string;
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <View style={styles.toggleRowLeft}>
        <IconTile icon={icon} />
        <Text style={styles.rowLabel}>{label}</Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: colors.border, true: colors.blue500 }} />
    </View>
  );
}

function StatusLine({
  label,
  tone,
  text,
}: {
  label: string;
  tone: 'good' | 'bad' | 'warn';
  text: string;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
      <Text style={[styles.rowLabel, { minWidth: 140 }]}>{label}</Text>
      <Pill text={text} tone={tone} />
    </View>
  );
}

/**
 * Mirrors the same reusable permission state (src/lib/permissions.ts) shown
 * on first-launch onboarding (app/permissions-onboarding.tsx), so the status
 * stays visible afterwards too — onboarding only ever runs once per install,
 * but a person can revoke mic access from Android Settings at any later
 * point, with no other in-app signal that voice input quietly stopped
 * working. Microphone is optional (typing always works), so this never
 * blocks anything — it's purely status plus a way to fix it.
 */
function MicrophoneCard() {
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

  if (result?.status === 'unsupported') return null;

  const granted = result?.status === 'granted';
  const blocked = result ? needsSettings(result) : false;

  async function handleRequest() {
    setBusy(true);
    setResult(await requestPermission('microphone'));
    setBusy(false);
  }

  return (
    <Card>
      <H2>Microphone</H2>
      <View style={{ marginBottom: spacing.sm }}>
        <Body muted>Lets you speak to the assistant instead of typing. Typing always works without this.</Body>
      </View>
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
    </Card>
  );
}

/**
 * Google Calendar: connect the account, see when it last synced, and sync on
 * demand. This used to be a status line and button at the top of the
 * Reminders tab; it lives here so that tab is only the list. The card loads
 * its own status, and re-checks when the app comes back to the front, since
 * connecting sends the person out to Google's consent screen and back.
 */
function GoogleCalendarCard() {
  const [info, setInfo] = useState<CalendarConnectionsResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(() => {
    calendarApi
      .connections()
      .then((res) => {
        setInfo(res);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const list = info?.connections ?? [];
  const connection = list.find((c) => c.provider === 'google' && c.status === 'active') ?? null;
  // Which flag gates "connect" depends on which flow this platform actually
  // uses (see useGoogleCalendarConnect): native goes through
  // GOOGLE_SIGNIN_WEB_CLIENT_*, web through the separate GOOGLE_OAUTH_*
  // client.
  const configured = Platform.OS === 'web' ? !!info?.googleOAuthConfigured : !!info?.googleSigninConfigured;

  /**
   * On native, goes straight through the device's own Google account picker
   * (see useGoogleCalendarConnect) and is done by the time this returns — no
   * waiting on the person to come back from a browser. On web, there's no
   * native picker to use, so it still opens Google's own consent page in a
   * browser tab, same as before.
   */
  async function connect() {
    setNote(null);
    setBusy(true);
    try {
      const { note, connection } = await connectGoogleCalendar();
      setNote(note);
      if (connection) refresh();
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not start the Google connection.');
    } finally {
      setBusy(false);
    }
  }

  /** Queues a pull from Google; the job runs on the backend. */
  async function sync() {
    setNote(null);
    setBusy(true);
    try {
      await calendarApi.sync();
      setNote('Sync started. Your events will show in Reminders shortly.');
      // The pull runs in the background; look again once it has had a moment.
      setTimeout(refresh, 4000);
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <H2>Google Calendar</H2>
      <View style={{ marginBottom: spacing.sm }}>
        <Body muted>Shows your Google Calendar events alongside your reminders.</Body>
      </View>
      {!info ? (
        <Body muted>{loadFailed ? 'Could not check the calendar connection.' : 'Checking…'}</Body>
      ) : !configured ? (
        <Pill text="Not set up on the backend" tone="warn" />
      ) : (
        <>
          <Pill text={connection ? 'Connected' : 'Not connected'} tone={connection ? 'good' : 'neutral'} />
          {connection ? (
            <View style={{ marginTop: spacing.sm }}>
              {connection.accountEmail ? <Row label="Account" value={connection.accountEmail} /> : null}
              <Row
                label="Last synced"
                value={connection.lastSyncedAt ? new Date(connection.lastSyncedAt).toLocaleString() : 'Not synced yet'}
              />
            </View>
          ) : null}
          <View style={{ marginTop: spacing.sm }}>
            {connection ? (
              <Button title="Sync now" variant="secondary" size="small" onPress={sync} loading={busy} />
            ) : (
              <Button title="Connect Google Calendar" onPress={connect} loading={busy} />
            )}
          </View>
          {note ? (
            <View style={{ marginTop: spacing.sm }}>
              <Body muted>{note}</Body>
            </View>
          ) : null}
        </>
      )}
    </Card>
  );
}

/**
 * Task 7: links this account to one WhatsApp number as an agent channel —
 * separate from the shared customer-support WhatsApp inbox (that's its own
 * tab). Verification itself only ever happens by replying to a code over
 * WhatsApp, so this card can only request a code and show status, never
 * complete the link itself — see backend AGENT.md, "WhatsApp as an agent
 * channel".
 */
function WhatsappAgentCard({
  link,
  onChanged,
}: {
  link: WhatsappLink | null;
  onChanged: (link: WhatsappLink | null) => void;
}) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function handleRequest() {
    setError(null);
    setBusy(true);
    try {
      const result = await whatsappLink.request(phone.trim());
      setSentTo(result.pendingPhone);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send a code. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlink() {
    setError(null);
    setBusy(true);
    try {
      onChanged(await whatsappLink.unlink());
      setSentTo(null);
      setPhone('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not unlink this number.');
    } finally {
      setBusy(false);
    }
  }

  async function handleToggle(key: 'notifyOnRunCompleted' | 'notifyOnApprovalRequired', value: boolean) {
    setError(null);
    try {
      onChanged(await whatsappLink.updateNotifications({ [key]: value }));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not update that preference.');
    }
  }

  const isVerified = Boolean(link?.phone);

  return (
    <Card>
      <H2>Agent on WhatsApp</H2>
      <Body muted>
        Message Canares AI directly on WhatsApp — same assistant, same memory and documents as
        here in the app.
      </Body>

      <View style={{ marginTop: spacing.sm }}>
        <Pill
          text={isVerified ? 'Connected' : link?.status === 'pending' ? 'Code sent — reply on WhatsApp' : 'Not connected'}
          tone={isVerified ? 'good' : link?.status === 'pending' ? 'warn' : 'neutral'}
        />
      </View>

      {isVerified && link?.phone ? (
        <>
          <Row label="Number" value={`+${link.phone}`} />
          <SettingsToggle
            icon="✅"
            label="Notify me when a task finishes"
            value={link.notifyOnRunCompleted}
            onValueChange={(v) => handleToggle('notifyOnRunCompleted', v)}
          />
          <SettingsToggle
            icon="🛎"
            label="Ask me for approval before it acts"
            value={link.notifyOnApprovalRequired}
            onValueChange={(v) => handleToggle('notifyOnApprovalRequired', v)}
          />
          <View style={{ marginTop: spacing.md, alignItems: 'flex-end' }}>
            <Button title="Unlink this number" variant="linkDanger" onPress={handleUnlink} loading={busy} />
          </View>
        </>
      ) : (
        <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
          {sentTo ? (
            <Body muted>
              We sent a 6-digit code to +{sentTo} on WhatsApp. Reply with that code, from that
              number, to finish connecting — this screen will update once it's confirmed.
            </Body>
          ) : (
            <>
              <Text style={styles.rowLabel}>WhatsApp number (with country code)</Text>
              <TextInput
                value={phone}
                onChangeText={setPhone}
                placeholder="e.g. 919448066046"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                style={styles.input}
              />
            </>
          )}
          <Button
            title={sentTo ? 'Resend code' : 'Send verification code'}
            onPress={handleRequest}
            loading={busy}
            disabled={!sentTo && phone.trim().length < 8}
          />
        </View>
      )}

      <ErrorNote message={error} />
    </Card>
  );
}

/**
 * Meta Embedded Signup entry point: links a customer's *own* WhatsApp
 * number into CanaresAI (multi-tenant SaaS onboarding) — distinct from
 * WhatsappAgentCard above, which links this account's own personal number
 * as an agent channel. The signup flow itself needs the Facebook JS SDK,
 * which only runs on a real web page (see app/whatsapp-connect.tsx), so
 * this card just opens that page with the current access token in the URL
 * fragment and refreshes the connected-accounts list when the app comes
 * back to the front.
 */
function WhatsappBusinessCard() {
  const [accounts, setAccounts] = useState<WhatsappTenantAccount[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [opening, setOpening] = useState(false);

  const refresh = useCallback(() => {
    whatsappEmbeddedSignup
      .accounts()
      .then((list) => {
        setAccounts(list);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  async function connect() {
    setOpening(true);
    try {
      const token = await storage.get(STORAGE_KEYS.accessToken);
      const url = `${APP_WEB_URL}/whatsapp-connect${token ? `#token=${encodeURIComponent(token)}` : ''}`;
      await Linking.openURL(url);
    } finally {
      setOpening(false);
    }
  }

  return (
    <Card>
      <H2>WhatsApp for your customers</H2>
      <View style={{ marginBottom: spacing.sm }}>
        <Body muted>
          Let a customer business connect their own WhatsApp number to CanaresAI, so they message
          through their own number rather than yours.
        </Body>
      </View>
      {accounts === null ? (
        <Body muted>{loadFailed ? 'Could not check connected numbers.' : 'Checking…'}</Body>
      ) : (
        <>
          {accounts.length === 0 ? (
            <Pill text="No customer numbers connected yet" tone="neutral" />
          ) : (
            accounts.map((acc) => (
              <View key={acc.phoneNumberId} style={styles.row}>
                <Text style={styles.rowLabel}>
                  {acc.verifiedName || acc.displayPhoneNumber || acc.phoneNumberId}
                </Text>
                <Pill
                  text={acc.status === 'active' ? 'Active' : acc.status === 'pending' ? 'Pending' : 'Disabled'}
                  tone={acc.status === 'active' ? 'good' : acc.status === 'pending' ? 'neutral' : 'bad'}
                />
              </View>
            ))
          )}
          <View style={{ marginTop: spacing.sm }}>
            <Button title="Connect a customer's WhatsApp number" onPress={connect} loading={opening} />
          </View>
        </>
      )}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue} numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  divider: { height: 1, backgroundColor: colors.borderSoft, marginVertical: spacing.md },
  row: {
    borderBottomWidth: 1, borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
  },
  signOutRow: { alignItems: 'flex-end' },
  emailVerifyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.sm },
  verifyNowLink: { ...type.small, fontWeight: '600', color: colors.blue500 },
  linkButton: {
    ...edge,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  linkButtonText: { ...type.h3, color: colors.text },
  rowLabel: { ...type.small, color: colors.textMuted },
  rowValue: { ...type.small, color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
  },
  toggleRowLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  input: {
    ...edge,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    color: colors.text,
    ...type.body,
  },
});

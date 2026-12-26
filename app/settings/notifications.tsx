import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import { Stack } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { notifications as notificationsApi } from '../../src/api/endpoints';
import { Body, Button, Card, ErrorNote, Loading, PhoneIcon } from '../../src/components/ui';
import { SettingsToggle, StatusLine } from '../../src/components/SettingsCommon';
import { AlarmIcon, BellIcon, CalendarIcon, SunIcon, VibrateIcon, VolumeIcon } from '../../src/components/SettingsIcons';
import { hasLocallyRegisteredPushToken, registerForPushNotifications } from '../../src/lib/pushNotifications';
import {
  checkPermission,
  needsSettings,
  openPermissionSettings,
  requestPermission,
  type PermissionCheckResult,
} from '../../src/lib/permissions';
import { registerForWebPush } from '../../src/lib/webPush';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, spacing, type } from '../../src/theme';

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
  whatsappEnabled?: boolean;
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
export default function NotificationsSettings() {
  const contentWidth = useContentWidth();
  const data = useApi(() => notificationsApi.preferences(), []);
  const prefs = (data.data as NotificationPreferences | null) ?? null;

  function setPrefs(next: NotificationPreferences) {
    data.setData(next as Record<string, unknown>);
  }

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

  /**
   * The toggle's own "on" position. Turning it on walks through OS
   * permission + device registration same as before; turning it off never
   * touches the OS permission (an app can't revoke that for itself — see
   * the "OS permission" status line above, which is deliberately separate)
   * and instead just flips the server-side pushEnabled preference, which
   * the backend already honors as the single switch gating every push send.
   */
  async function handlePushToggle(value: boolean) {
    if (!value) {
      await handleToggle('pushEnabled', false);
      return;
    }
    setBusy(true);
    setStatus(null);
    setStatusBlocked(false);
    try {
      let succeeded = false;
      if (Platform.OS === 'web') {
        const result = await registerForWebPush();
        succeeded = result.subscribed;
        setStatus(
          result.subscribed
            ? 'Push notifications are on for this browser. Note: a closed or background tab only shows a visual alert — it cannot be read aloud. Keep the tab open for voice.'
            : WEB_PUSH_STATUS_TEXT[result.reason ?? 'error']
        );
      } else {
        const result = await registerForPushNotifications();
        succeeded = Boolean(result.token);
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
      }
      // Registering a token already turns pushEnabled on server-side (see
      // backend notifications.service.js), but this screen's own prefs
      // state was fetched before that happened — flip it here too so the
      // switch reflects "on" immediately rather than waiting on a reload.
      if (succeeded) await handleToggle('pushEnabled', true);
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
    setPrefs({ ...prev, [key]: value }); // optimistic
    try {
      const updated = await notificationsApi.updatePreferences({ [key]: value });
      setPrefs(updated as NotificationPreferences);
    } catch (err) {
      setPrefs(prev); // roll back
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
      setPrefs(updated as NotificationPreferences);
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
      setPrefs(updated as NotificationPreferences);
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

  if (data.loading) return <Loading />;

  return (
    <ScrollView style={styles.root} contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}>
      <Stack.Screen options={{ title: 'Notifications' }} />
      <ErrorNote message={data.error} />
      <Card>
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>
            New WhatsApp messages, due reminders and upcoming events can alert you here. Turn on "Voice replies"
            under Voice to have them read aloud too.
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

        <View style={{ marginTop: spacing.sm }}>
          <SettingsToggle
            icon={<BellIcon size={20} />}
            label="Enable push notifications"
            value={prefs?.pushEnabled === true}
            onValueChange={(v) => void handlePushToggle(v)}
            disabled={busy}
            isLast
          />
        </View>
        <View style={{ marginTop: spacing.xs, flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
          <Button title="Send test notification" variant="secondary" onPress={handleSendTest} loading={testBusy} size="small" />
          {permissionBlocked || statusBlocked ? (
            <Button title="Open Android App Settings" variant="secondary" size="small" onPress={() => void openPermissionSettings()} />
          ) : null}
        </View>
        {busy ? (
          <View style={{ marginTop: spacing.sm }}>
            <Body muted>Setting that up…</Body>
          </View>
        ) : null}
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
          icon={<AlarmIcon size={20} />}
          label="Reminder notifications"
          value={prefs?.reminderEnabled !== false}
          onValueChange={(v) => handleToggle('reminderEnabled', v)}
        />
        <SettingsToggle
          icon={<CalendarIcon size={20} />}
          label="Calendar event notifications"
          value={prefs?.calendarEnabled !== false}
          onValueChange={(v) => handleToggle('calendarEnabled', v)}
        />
        <SettingsToggle
          icon={<PhoneIcon size={18} color={colors.text} filled={false} />}
          label="Call notifications"
          value={prefs?.callEnabled !== false}
          onValueChange={(v) => handleToggle('callEnabled', v)}
        />
        <SettingsToggle
          icon={<BellIcon size={20} />}
          label="WhatsApp reminders, bills and events"
          value={prefs?.whatsappEnabled !== false}
          onValueChange={(v) => handleToggle('whatsappEnabled', v)}
        />
        <SettingsToggle
          icon={<VolumeIcon size={20} />}
          label="Sound"
          value={prefs?.soundEnabled !== false}
          onValueChange={(v) => handleToggle('soundEnabled', v)}
        />
        <SettingsToggle
          icon={<VibrateIcon size={20} />}
          label="Vibration"
          value={prefs?.vibrationEnabled !== false}
          onValueChange={(v) => handleToggle('vibrationEnabled', v)}
          isLast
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
          icon={<SunIcon size={20} />}
          label="Morning briefing"
          value={prefs?.morningBriefingEnabled === true}
          onValueChange={(v) => handleToggle('morningBriefingEnabled', v)}
          isLast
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  divider: { height: 1, backgroundColor: colors.borderSoft, marginVertical: spacing.md },
  rowLabel: { ...type.small, color: colors.textMuted },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surfaceRaised,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    color: colors.text,
    ...type.body,
  },
});

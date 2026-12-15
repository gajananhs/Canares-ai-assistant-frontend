import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { API_BASE_URL, ApiError } from '../../src/api/client';
import { Link } from 'expo-router';
import { notifications as notificationsApi, subscriptions, whatsappLink } from '../../src/api/endpoints';
import type { WhatsappLink } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import { Body, Button, Card, ErrorNote, H2, Loading, Pill } from '../../src/components/ui';
import { registerForPushNotifications } from '../../src/lib/pushNotifications';
import {
  checkPermission,
  needsSettings,
  openPermissionSettings,
  requestPermission,
  type PermissionCheckResult,
} from '../../src/lib/permissions';
import { registerForWebPush } from '../../src/lib/webPush';
import { useApi } from '../../src/lib/useApi';
import { colors, radius, spacing, type, edge } from '../../src/theme';

export default function Settings() {
  const { user, signOut, busy } = useAuth();
  const router = useRouter();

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
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
    >
      <ErrorNote message={data.error} />

      <Card>
        <H2>Account</H2>
        <Row label="Name" value={user?.name ?? '—'} />
        <Row label="Email" value={user?.email ?? '—'} />
        <Row label="Role" value={user?.role ?? '—'} />
        <Row label="Timezone" value={user?.timezone ?? '—'} />
        <View style={{ marginTop: spacing.sm }}>
          <Pill
            text={user?.emailVerified ? 'Email verified' : 'Email not verified'}
            tone={user?.emailVerified ? 'good' : 'warn'}
          />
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

      <NotificationsCard pushEnabled={Boolean((data.data?.prefs as { pushEnabled?: boolean })?.pushEnabled)} />

      <MicrophoneCard />

      <Card>
        <H2>Connection</H2>
        <Row label="API" value={API_BASE_URL} />
        <Row label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
      </Card>

      <WhatsappAgentCard
        link={data.data?.waLink ?? null}
        onChanged={(link) => data.setData(data.data ? { ...data.data, waLink: link } : data.data)}
      />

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

/**
 * WhatsApp messages, reminders and events already notify in-app; this is
 * what turns those into an actual phone notification (and, with voice
 * replies on in the Assistant tab, a spoken alert) even when the app isn't
 * open. See src/lib/pushNotifications.ts for why it can fail on native too.
 */
function NotificationsCard({ pushEnabled }: { pushEnabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [statusBlocked, setStatusBlocked] = useState(false);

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
      setStatus(result.token ? 'Push notifications are on for this device.' : PUSH_STATUS_TEXT[result.reason ?? 'error']);
      setStatusBlocked(result.reason === 'permission_blocked');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <H2>Notifications</H2>
      <View style={{ marginBottom: spacing.sm }}>
        <Body muted>
          New WhatsApp messages, due reminders and upcoming events can alert you here. Turn on "Voice replies" in the
          Assistant tab to have them read aloud too.
        </Body>
      </View>
      <Pill text={pushEnabled ? 'Push on for this account' : 'Push not set up yet'} tone={pushEnabled ? 'good' : 'neutral'} />
      <View style={{ marginTop: spacing.sm }}>
        <Button title="Enable push notifications" onPress={handleEnable} loading={busy} />
      </View>
      {status ? (
        <View style={{ marginTop: spacing.sm, gap: spacing.xs }}>
          <Body muted>{status}</Body>
          {statusBlocked ? (
            <Button title="Open Settings" variant="secondary" size="small" onPress={() => void openPermissionSettings()} />
          ) : null}
        </View>
      ) : null}
    </Card>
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
          <View style={styles.toggleRow}>
            <Text style={styles.rowLabel}>Notify me when a task finishes</Text>
            <Switch
              value={link.notifyOnRunCompleted}
              onValueChange={(v) => handleToggle('notifyOnRunCompleted', v)}
              trackColor={{ true: colors.blue400 }}
            />
          </View>
          <View style={styles.toggleRow}>
            <Text style={styles.rowLabel}>Ask me for approval before it acts</Text>
            <Switch
              value={link.notifyOnApprovalRequired}
              onValueChange={(v) => handleToggle('notifyOnApprovalRequired', v)}
              trackColor={{ true: colors.blue400 }}
            />
          </View>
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
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: {
    borderBottomWidth: 1, borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
  },
  signOutRow: { alignItems: 'flex-end' },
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

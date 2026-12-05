import React from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Constants from 'expo-constants';
import { API_BASE_URL } from '../../src/api/client';
import { Link } from 'expo-router';
import { notifications as notificationsApi, subscriptions } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { Body, Button, Card, ErrorNote, H2, Loading, Pill } from '../../src/components/ui';
import { useApi } from '../../src/lib/useApi';
import { colors, radius, spacing, type } from '../../src/theme';

export default function Settings() {
  const { user, signOut, busy } = useAuth();
  const router = useRouter();

  const data = useApi(
    async () => {
      const [planRes, prefsRes] = await Promise.allSettled([
        subscriptions.current(),
        notificationsApi.preferences(),
      ]);
      return {
        plan: planRes.status === 'fulfilled' ? planRes.value : null,
        prefs: prefsRes.status === 'fulfilled' ? prefsRes.value : null,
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

      <Card>
        <H2>Connection</H2>
        <Row label="API" value={API_BASE_URL} />
        <Row label="App version" value={Constants.expoConfig?.version ?? '0.1.0'} />
      </Card>

      <View style={styles.signOutRow}>
        <Button title="Sign out" variant="linkDanger" onPress={handleSignOut} loading={busy} />
      </View>
      <View style={{ height: spacing.xl }} />
    </ScrollView>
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
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  signOutRow: { alignItems: 'flex-end' },
  linkButton: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  linkButtonText: { ...type.h3, color: colors.text },
  rowLabel: { ...type.small, color: colors.textMuted },
  rowValue: { ...type.small, color: colors.text, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
});

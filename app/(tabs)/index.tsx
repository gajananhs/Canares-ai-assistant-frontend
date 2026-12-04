import React from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { API_BASE_URL } from '../../src/api/client';
import { health, reminders as remindersApi, subscriptions } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { Body, Button, Card, ErrorNote, H2, Loading, Pill } from '../../src/components/ui';
import { useApi } from '../../src/lib/useApi';
import { colors, spacing, type } from '../../src/theme';

export default function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();

  const status = useApi(
    async () => {
      // One pass over the modules the dashboard surfaces. Any single failure
      // degrades that tile instead of blanking the screen.
      const [healthRes, remindersRes, planRes] = await Promise.allSettled([
        health.check(),
        remindersApi.list(),
        subscriptions.current(),
      ]);
      return {
        health: healthRes.status === 'fulfilled' ? healthRes.value : null,
        reminders: remindersRes.status === 'fulfilled' ? remindersRes.value : null,
        plan: planRes.status === 'fulfilled' ? planRes.value : null,
      };
    },
    []
  );

  if (status.loading) return <Loading label="Connecting to CanaresAI…" />;

  const reminderList = Array.isArray(status.data?.reminders) ? status.data.reminders : [];
  const upcoming = reminderList.filter((r) => r.status === 'scheduled');
  const deps = status.data?.health?.dependencies;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={status.refreshing} onRefresh={() => status.reload({ silent: true })} />
      }
    >
      <View style={styles.hero}>
        <Text style={styles.heroLabel}>Good to see you</Text>
        <Text style={styles.heroName}>{user?.name ?? 'there'}</Text>
        <Text style={styles.heroSub}>{user?.email}</Text>
        {user && !user.emailVerified ? <Pill text="Email not verified" tone="warn" /> : null}
      </View>

      <ErrorNote message={status.error} />

      <Card>
        <H2>Backend</H2>
        {status.data?.health ? (
          <>
            <View style={styles.row}>
              <Pill text={`Status: ${status.data.health.status}`} tone="good" />
              <Pill text={status.data.health.runtime} />
            </View>
            <View style={styles.statGrid}>
              <Stat label="MongoDB" value={deps?.mongodb ?? '—'} />
              <Stat label="Redis" value={deps?.redis ?? '—'} />
              <Stat label="Gemini" value={deps?.geminiConfigured ? 'configured' : 'not set'} />
              <Stat label="Storage" value={deps?.s3Configured ? 'S3' : 'local'} />
            </View>
          </>
        ) : (
          <Body muted>Backend unreachable at {API_BASE_URL}. Pull down to retry.</Body>
        )}
      </Card>

      <Card>
        <H2>Upcoming reminders</H2>
        {upcoming.length === 0 ? (
          <Body muted>Nothing scheduled.</Body>
        ) : (
          upcoming.slice(0, 4).map((r, i) => (
            <View key={r.id ?? r._id ?? String(i)} style={styles.listRow}>
              <Text style={styles.listTitle}>{r.title}</Text>
              <Text style={styles.listMeta}>{new Date(r.scheduledAtUtc).toLocaleString()}</Text>
            </View>
          ))
        )}
        <View style={{ marginTop: spacing.md }}>
          <Button title="Open reminders" variant="secondary" onPress={() => router.push('/(tabs)/reminders')} />
        </View>
      </Card>

      <Card>
        <H2>Plan</H2>
        <Body muted>
          {status.data?.plan ? `${status.data.plan.planId} · ${status.data.plan.status}` : 'Plan unavailable.'}
        </Body>
      </Card>
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  hero: { marginBottom: spacing.lg, gap: spacing.xs },
  heroLabel: { ...type.label, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  heroName: { ...type.h1, color: colors.text },
  heroSub: { ...type.small, color: colors.textMuted, marginBottom: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginBottom: spacing.md },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  stat: { minWidth: 120, gap: 2 },
  statLabel: { ...type.label, color: colors.textMuted },
  statValue: { ...type.body, color: colors.text, fontWeight: '600' },
  listRow: {
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  listTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  listMeta: { ...type.small, color: colors.textMuted },
});

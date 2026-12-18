import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useRouter } from 'expo-router';
import { calls as callsApi, documents as documentsApi, reminders as remindersApi } from '../api/endpoints';
import type { Call, DocumentItem, Reminder } from '../api/types';
import { Body, Card, DocumentsIcon, H2, IconTile, RemindersIcon, StatStrip } from './ui';
import { useApi } from '../lib/useApi';
import { colors, radius, spacing, type } from '../theme';

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Relative-enough for a glance card: "in 20 min", "tomorrow", a short date. */
function untilLabel(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (diffMs <= 0) return 'now';
  const mins = Math.round(diffMs / 60000);
  if (mins < 60) return `in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} hr${hours === 1 ? '' : 's'}`;
  const days = Math.round(hours / 24);
  if (days === 1) return 'tomorrow';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/**
 * A glance at today, shown only on the empty-conversation state (see
 * app/(tabs)/index.tsx) so it never competes with the thread itself once a
 * conversation is underway. Reads the same list endpoints Reminders/Calls/
 * Documents already call (reminders.list, calls.list, documents.list) —
 * nothing new on the backend, just a presentational roll-up of counts that
 * already exist, same Promise.allSettled pattern Settings uses.
 */
export function DashboardSummary() {
  const router = useRouter();
  const data = useApi<{ reminders: Reminder[]; calls: Call[]; documents: DocumentItem[] }>(async () => {
    const [remindersRes, callsRes, documentsRes] = await Promise.allSettled([
      remindersApi.list(),
      callsApi.list(),
      documentsApi.list(),
    ]);
    return {
      reminders: remindersRes.status === 'fulfilled' ? remindersRes.value : [],
      calls: callsRes.status === 'fulfilled' ? callsRes.value : [],
      documents: documentsRes.status === 'fulfilled' ? documentsRes.value : [],
    };
  }, []);

  if (data.loading || !data.data) return null;

  const todayStart = startOfToday();
  const upcoming = data.data.reminders
    .filter((r) => r.status === 'scheduled' && new Date(r.scheduledAtUtc).getTime() > Date.now())
    .sort((a, b) => new Date(a.scheduledAtUtc).getTime() - new Date(b.scheduledAtUtc).getTime());
  const callsToday = data.data.calls.filter((c) => c.createdAt && new Date(c.createdAt).getTime() >= todayStart);
  const needsReview = data.data.documents.filter((d) => d.status === 'failed').length;

  // Nothing due, nothing recent, nothing to flag — the intro text under this
  // already says the assistant is ready, so an empty strip would just be
  // three zeroes; skip it rather than show that.
  if (upcoming.length === 0 && callsToday.length === 0 && data.data.documents.length === 0) return null;

  return (
    <Card style={styles.card}>
      <H2>Today</H2>
      <StatStrip
        stats={[
          { value: upcoming.length, label: 'Reminders' },
          { value: callsToday.length, label: 'Calls today' },
          { value: data.data.documents.length, label: 'Documents' },
        ]}
      />
      {upcoming[0] ? (
        <Pressable
          onPress={() => router.push('/(tabs)/reminders')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.nextRow, pressed && styles.nextRowPressed]}
        >
          <IconTile icon={<RemindersIcon size={17} color={colors.text} />} />
          <View style={styles.nextMain}>
            <Text style={styles.nextTitle} numberOfLines={1}>
              {upcoming[0].title}
            </Text>
            <Body muted>Next up, {untilLabel(upcoming[0].scheduledAtUtc)}</Body>
          </View>
        </Pressable>
      ) : null}
      {needsReview > 0 ? (
        <Pressable
          onPress={() => router.push('/(tabs)/documents')}
          accessibilityRole="button"
          style={({ pressed }) => [styles.nextRow, pressed && styles.nextRowPressed]}
        >
          <IconTile icon={<DocumentsIcon size={17} color={colors.danger} />} tone="bad" />
          <View style={styles.nextMain}>
            <Text style={styles.nextTitle}>
              {needsReview} document{needsReview === 1 ? '' : 's'} need{needsReview === 1 ? 's' : ''} review
            </Text>
            <Body muted>Processing failed — open Documents to retry</Body>
          </View>
        </Pressable>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: spacing.md },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
  },
  nextRowPressed: { backgroundColor: colors.surfaceRaised },
  nextMain: { flex: 1 },
  nextTitle: { ...type.body, color: colors.text, fontWeight: '600' },
});

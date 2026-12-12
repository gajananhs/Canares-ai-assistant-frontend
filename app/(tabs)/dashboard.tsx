import React from 'react';
import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  ArrowUpRight,
  Calendar,
  CheckCircle2,
  FileUp,
  MessageSquareText,
  Phone,
  Plus,
  Timer,
  XCircle,
} from 'lucide-react-native';
import { calendar, calls as callsApi, health, reminders as remindersApi, subscriptions, whatsapp } from '../../src/api/endpoints';
import { entityId, type Call, type CalendarEvent, type Reminder } from '../../src/api/types';
import { Body, Card, Empty, ErrorNote, H2, Loading, Pill } from '../../src/components/ui';
import { useApi } from '../../src/lib/useApi';
import { useAuth } from '../../src/auth/AuthContext';
import { colors, radius, spacing, type } from '../../src/theme';

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatWhen(iso: string | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
        ' · ' +
        d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function QuickAction({ icon, label, onPress }: { icon: React.ReactNode; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed, hovered }: any) => [styles.quickAction, (pressed || hovered) && styles.quickActionHover]}
    >
      <View style={styles.quickActionIcon}>{icon}</View>
      <Text style={styles.quickActionLabel}>{label}</Text>
    </Pressable>
  );
}

export default function Dashboard() {
  const { user } = useAuth();

  const data = useApi(async () => {
    const [remindersRes, callsRes, eventsRes, healthRes, whatsappRes, subRes] = await Promise.allSettled([
      remindersApi.list(),
      callsApi.list(),
      calendar.events(),
      health.check(),
      whatsapp.status(),
      subscriptions.current(),
    ]);
    return {
      reminders: remindersRes.status === 'fulfilled' ? remindersRes.value : [],
      calls: callsRes.status === 'fulfilled' ? callsRes.value : [],
      events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
      healthy: healthRes.status === 'fulfilled' ? healthRes.value.status === 'ok' || healthRes.value.status === 'healthy' : null,
      whatsappConfigured: whatsappRes.status === 'fulfilled' ? whatsappRes.value.configured : null,
      subscription: subRes.status === 'fulfilled' ? subRes.value : null,
    };
  }, []);

  if (data.loading) return <Loading label="Loading your dashboard…" />;

  const reminders: Reminder[] = (data.data?.reminders ?? [])
    .filter((r) => r.status === 'scheduled')
    .sort((a, b) => new Date(a.scheduledAtUtc).getTime() - new Date(b.scheduledAtUtc).getTime())
    .slice(0, 5);

  const calls: Call[] = [...(data.data?.calls ?? [])]
    .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
    .slice(0, 5);

  const events: CalendarEvent[] = [...(data.data?.events ?? [])]
    .filter((e) => new Date(e.startAt).getTime() >= Date.now() - 86_400_000)
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime())
    .slice(0, 5);

  const usage = data.data?.subscription?.usage;
  const limit = data.data?.subscription?.plan?.limits?.maxAiTokensPerMonth ?? 0;
  const used = usage?.aiTokensUsed ?? 0;
  const usagePct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
    >
      <ErrorNote message={data.error} />

      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>
            {greeting()}
            {user?.name ? `, ${user.name.split(' ')[0]}` : ''}
          </Text>
          <Text style={styles.dateText}>
            {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </Text>
        </View>
        <View style={styles.statusRow}>
          {data.data?.healthy === true ? (
            <Pill text="Backend online" tone="good" />
          ) : data.data?.healthy === false ? (
            <Pill text="Backend issue" tone="bad" />
          ) : null}
          {data.data?.whatsappConfigured ? <Pill text="WhatsApp connected" tone="accent" /> : null}
        </View>
      </View>

      <View style={styles.quickRow}>
        <QuickAction icon={<MessageSquareText color={colors.accent} size={18} />} label="Ask assistant" onPress={() => router.push('/(tabs)')} />
        <QuickAction icon={<Timer color={colors.accent} size={18} />} label="New reminder" onPress={() => router.push('/(tabs)/reminders')} />
        <QuickAction icon={<Calendar color={colors.accent} size={18} />} label="New event" onPress={() => router.push('/(tabs)/events')} />
        <QuickAction icon={<FileUp color={colors.accent} size={18} />} label="Upload document" onPress={() => router.push('/(tabs)/documents')} />
      </View>

      {limit > 0 ? (
        <Card>
          <View style={styles.usageHeader}>
            <H2>AI usage this period</H2>
            <Text style={styles.usageNumbers}>
              {used.toLocaleString()} / {limit.toLocaleString()} tokens
            </Text>
          </View>
          <View style={styles.meterTrack}>
            <View style={[styles.meterFill, { width: `${usagePct}%` }, usagePct >= 90 && styles.meterFillHot]} />
          </View>
          <Pressable onPress={() => router.push('/billing')} style={styles.upgradeLink}>
            <Text style={styles.upgradeLinkText}>View plan & billing</Text>
            <ArrowUpRight size={14} color={colors.accent} />
          </Pressable>
        </Card>
      ) : null}

      <View style={styles.columns}>
        <Card style={styles.column}>
          <View style={styles.cardHeaderRow}>
            <H2>Upcoming reminders</H2>
            <Pressable onPress={() => router.push('/(tabs)/reminders')}>
              <Text style={styles.viewAll}>View all</Text>
            </Pressable>
          </View>
          {reminders.length === 0 ? (
            <Empty title="Nothing scheduled" hint="Ask the assistant to set one." icon={<Timer size={20} color={colors.textMuted} />} />
          ) : (
            reminders.map((r, i) => (
              <View key={entityId(r) || String(i)} style={styles.row}>
                <View style={styles.rowIcon}>
                  <Timer size={16} color={colors.accent} />
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {r.title}
                  </Text>
                  <Text style={styles.rowMeta}>{formatWhen(r.scheduledAtUtc)}</Text>
                </View>
              </View>
            ))
          )}
        </Card>

        <Card style={styles.column}>
          <View style={styles.cardHeaderRow}>
            <H2>Recent calls</H2>
            <Pressable onPress={() => router.push('/(tabs)/calls')}>
              <Text style={styles.viewAll}>View all</Text>
            </Pressable>
          </View>
          {calls.length === 0 ? (
            <Empty title="No calls yet" icon={<Phone size={20} color={colors.textMuted} />} />
          ) : (
            calls.map((c, i) => (
              <View key={entityId(c) || String(i)} style={styles.row}>
                <View style={styles.rowIcon}>
                  <Phone size={16} color={colors.accent2} />
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {c.callerNumber}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {formatWhen(c.createdAt)} {c.summary ? `· ${c.summary}` : ''}
                  </Text>
                </View>
                {c.status === 'completed' ? (
                  <CheckCircle2 size={16} color={colors.success} />
                ) : c.status === 'failed' ? (
                  <XCircle size={16} color={colors.danger} />
                ) : null}
              </View>
            ))
          )}
        </Card>

        <Card style={styles.column}>
          <View style={styles.cardHeaderRow}>
            <H2>Upcoming events</H2>
            <Pressable onPress={() => router.push('/(tabs)/events')}>
              <Text style={styles.viewAll}>View all</Text>
            </Pressable>
          </View>
          {events.length === 0 ? (
            <Empty title="Nothing on the calendar" icon={<Calendar size={20} color={colors.textMuted} />} />
          ) : (
            events.map((e, i) => (
              <View key={entityId(e) || String(i)} style={styles.row}>
                <View style={styles.rowIcon}>
                  <Calendar size={16} color={colors.accent} />
                </View>
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    {e.title}
                  </Text>
                  <Text style={styles.rowMeta}>{formatWhen(e.startAt)}</Text>
                </View>
              </View>
            ))
          )}
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.xl, maxWidth: 1080, width: '100%', alignSelf: 'center', gap: spacing.lg },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: spacing.sm },
  greeting: { ...type.display, color: colors.text },
  dateText: { ...type.body, color: colors.textMuted, marginTop: 2 },
  statusRow: { flexDirection: 'row', gap: spacing.sm },
  quickRow: { flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' },
  quickAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    flexGrow: 1,
    minWidth: 180,
  },
  quickActionHover: { backgroundColor: colors.cardHover, borderColor: colors.borderStrong },
  quickActionIcon: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionLabel: { ...type.h3, color: colors.text },
  usageHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  usageNumbers: { ...type.small, color: colors.textMuted },
  meterTrack: { height: 8, borderRadius: radius.pill, backgroundColor: colors.cardRaised, overflow: 'hidden', marginTop: spacing.xs },
  meterFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  meterFillHot: { backgroundColor: colors.danger },
  upgradeLink: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.md, alignSelf: 'flex-start' },
  upgradeLinkText: { ...type.small, color: colors.accent, fontWeight: '600' },
  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  column: { flexGrow: 1, flexBasis: 320, marginBottom: 0 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  viewAll: { ...type.small, color: colors.accent, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  rowIcon: {
    width: 30,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.cardRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowMain: { flex: 1, gap: 1 },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowMeta: { ...type.small, color: colors.textMuted },
});

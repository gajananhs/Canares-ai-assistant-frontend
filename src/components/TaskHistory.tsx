/** Task history: search, filters, and past requests on a timeline grouped by day. */
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import type { AgentRun, AgentRunStatus } from '../api/types';
import { entityId } from '../api/types';
import { useContentWidth } from '../lib/useBreakpoint';
import {
  FILTERS,
  KINDS,
  clock,
  dayLabel,
  daysAgo,
  kindOf,
  matches,
  titleOf,
  type TaskFilter,
  type TaskKind,
} from '../lib/taskHistory';
import { colors, spacing } from '../theme';
import { Text, TextInput } from './Text';
import { Empty, ErrorNote } from './ui';

type IconName = React.ComponentProps<typeof Feather>['name'];

const ICONS: Record<TaskKind, IconName> = {
  whatsapp: 'message-circle',
  callReminder: 'clock',
  interview: 'phone',
  appointment: 'phone',
  call: 'phone',
  reminder: 'clock',
  note: 'file-text',
  task: 'check-square',
  event: 'calendar',
  document: 'folder',
  message: 'message-square',
  request: 'zap',
};

const STATUS: Record<AgentRunStatus, { label: string; icon: IconName; color: string; tint: string }> = {
  completed: { label: 'Completed', icon: 'check-circle', color: '#178A4C', tint: '#E8F7EF' },
  failed: { label: 'Failed', icon: 'alert-octagon', color: '#C62F4B', tint: '#FDECEF' },
  queued: { label: 'Queued', icon: 'clock', color: '#9A6200', tint: '#FFF4DE' },
  running: { label: 'Running', icon: 'loader', color: '#9A6200', tint: '#FFF4DE' },
  verifying: { label: 'Verifying', icon: 'loader', color: '#9A6200', tint: '#FFF4DE' },
  awaiting_approval: { label: 'Paused', icon: 'pause-circle', color: '#9A6200', tint: '#FFF4DE' },
  cancelled: { label: 'Cancelled', icon: 'x-circle', color: '#5B6478', tint: '#F1F3F7' },
  expired: { label: 'Expired', icon: 'x-circle', color: '#5B6478', tint: '#F1F3F7' },
};

const RANGES = [
  { label: 'Any time', days: null },
  { label: 'Today', days: 0 },
  { label: 'Last 7 days', days: 6 },
] as const;

const dateOf = (run: AgentRun) => new Date(run.createdAt ?? 0);

export function TaskHistory({
  runs,
  error,
  refreshing,
  onRefresh,
  openId,
  onToggle,
  onRetry,
  retryingId,
  renderDetails,
}: {
  runs: AgentRun[];
  error: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  openId: string | null;
  onToggle: (run: AgentRun) => void;
  onRetry: (run: AgentRun) => void;
  retryingId: string | null;
  renderDetails: (run: AgentRun) => React.ReactNode;
}) {
  const contentWidth = useContentWidth();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [days, setDays] = useState<number | null>(null);
  const [showRanges, setShowRanges] = useState(false);

  const needle = query.trim().toLowerCase();
  const shown = runs.filter(
    (run) =>
      matches(run, filter) &&
      (days === null || daysAgo(dateOf(run)) <= days) &&
      (!needle || `${titleOf(run)} ${run.goal}`.toLowerCase().includes(needle))
  );
  const sections: { title: string; data: AgentRun[] }[] = [];
  for (const run of shown) {
    const title = dayLabel(dateOf(run));
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(run);
    else sections.push({ title, data: [run] });
  }

  const column = { maxWidth: contentWidth, width: '100%' as const, alignSelf: 'center' as const };

  return (
    <View style={styles.root}>
      <View style={styles.top}>
        <View style={column}>
          <View style={styles.search}>
            <Feather name="search" size={20} color={colors.textMuted} />
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Search activities..."
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="Search activities"
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Filter by date"
              hitSlop={10}
              onPress={() => setShowRanges((v) => !v)}
            >
              <Feather name="sliders" size={19} color={days === null ? colors.textMuted : colors.text} />
            </Pressable>
          </View>
          {showRanges ? (
            <View style={styles.ranges}>
              {RANGES.map((range) => (
                <Chip
                  key={range.label}
                  label={range.label}
                  selected={days === range.days}
                  onPress={() => {
                    setDays(range.days);
                    setShowRanges(false);
                  }}
                />
              ))}
            </View>
          ) : null}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            {FILTERS.map((f) => (
              <Chip
                key={f.value}
                label={filter === f.value ? `${f.label} • ${shown.length}` : f.label}
                selected={filter === f.value}
                onPress={() => setFilter(f.value)}
              />
            ))}
          </ScrollView>
        </View>
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(run) => entityId(run)}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={[styles.list, column]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListHeaderComponent={<ErrorNote message={error} />}
        ListEmptyComponent={
          runs.length === 0 ? (
            <Empty title="No tasks yet" hint="Send the assistant a goal from the chat tab." />
          ) : (
            <Empty title="Nothing matches" hint="Try another filter or search." />
          )
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.day}>
            <Text style={styles.dayTitle}>{section.title}</Text>
            <Text style={styles.dayCount}>{section.data.length}</Text>
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const id = entityId(item);
          const failed = item.status === 'failed';
          const kind = kindOf(item.goal);
          const look = KINDS[kind];
          const status = STATUS[item.status] ?? STATUS.completed;
          const color = failed ? STATUS.failed.color : look.color;
          const open = openId === id;
          return (
            <View style={styles.row}>
              <View style={styles.rail}>
                <View style={[styles.node, { backgroundColor: failed ? STATUS.failed.tint : look.tint, borderColor: `${color}55` }]}>
                  {kind === 'whatsapp' && !failed ? (
                    <FontAwesome5 name="whatsapp" brand size={21} color={color} />
                  ) : (
                    <Feather name={failed ? 'alert-circle' : ICONS[kind]} size={20} color={color} />
                  )}
                </View>
                {index < section.data.length - 1 ? <View style={styles.line} /> : null}
              </View>

              <View style={styles.card}>
                <Pressable accessibilityRole="button" onPress={() => onToggle(item)}>
                  <View style={styles.cardHead}>
                    <View style={styles.titleWrap}>
                      <Text style={styles.title} numberOfLines={2}>
                        {titleOf(item)}
                      </Text>
                      {failed ? <View style={styles.redDot} /> : null}
                    </View>
                    <View style={[styles.pill, { backgroundColor: status.tint, borderColor: `${status.color}33` }]}>
                      <Feather name={status.icon} size={12} color={status.color} />
                      <Text style={[styles.pillText, { color: status.color }]}>{status.label}</Text>
                    </View>
                  </View>
                  <Text style={styles.goal} numberOfLines={open ? undefined : 2}>
                    {item.goal}
                  </Text>
                </Pressable>
                <View style={styles.cardFoot}>
                  <Text style={styles.time}>{clock(dateOf(item))}</Text>
                  {failed ? (
                    <Pressable
                      accessibilityRole="button"
                      style={styles.tag}
                      disabled={retryingId === id}
                      onPress={() => onRetry(item)}
                    >
                      <Feather name="refresh-cw" size={12} color={colors.text} />
                      <Text style={styles.tagText}>{retryingId === id ? 'Retrying…' : 'Tap to retry'}</Text>
                    </Pressable>
                  ) : (
                    <View style={styles.tag}>
                      <View style={[styles.dot, { backgroundColor: look.color }]} />
                      <Text style={styles.tagText}>{look.tag}</Text>
                    </View>
                  )}
                </View>
                {open ? renderDetails(item) : null}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipOn]}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const GROUND = '#F7F8FB';

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: GROUND },
  top: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 50,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
  },
  input: { flex: 1, fontSize: 15, color: colors.text, paddingVertical: 0 },
  ranges: { flexDirection: 'row', gap: 8, paddingTop: 10 },
  chips: { gap: 10, paddingVertical: 14 },
  chip: {
    height: 36,
    paddingHorizontal: 16,
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipOn: { borderColor: colors.text, borderWidth: 1.5 },
  chipText: { fontSize: 14, color: colors.text },
  chipTextOn: { fontWeight: '700' },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  day: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 18, paddingBottom: 12 },
  dayTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  dayCount: { fontSize: 13, color: colors.textMuted },
  row: { flexDirection: 'row', gap: 12 },
  rail: { width: 40, alignItems: 'center', paddingTop: 14 },
  node: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginTop: 4, marginBottom: -12 },
  card: {
    flex: 1,
    marginBottom: 14,
    padding: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    shadowColor: '#1C2333',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { flexShrink: 1, fontSize: 15, fontWeight: '700', color: colors.text },
  redDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#E5384F' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 7,
    borderWidth: 1,
  },
  pillText: { fontSize: 12, fontWeight: '600' },
  goal: { marginTop: 6, fontSize: 14, lineHeight: 20, color: colors.text },
  cardFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  time: { fontSize: 13, color: colors.textMuted },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 26,
    paddingHorizontal: 9,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: GROUND,
  },
  tagText: { fontSize: 12, color: colors.text },
  dot: { width: 7, height: 7, borderRadius: 4 },
});

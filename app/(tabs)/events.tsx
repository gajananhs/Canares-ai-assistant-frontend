import React, { useMemo, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ApiError } from '../../src/api/client';
import { calendar as calendarApi } from '../../src/api/endpoints';
import { entityId, type CalendarConnection, type CalendarEvent } from '../../src/api/types';
import { Body, Button, Card, Empty, ErrorNote, Field, H2, IconTile, Loading, Pill } from '../../src/components/ui';
import { dayKey, describeWhen, isAllDay } from '../../src/lib/datetime';
import { expandEventOccurrences } from '../../src/lib/recurrence';
import { parseLocalDateTime } from '../../src/lib/timeParse';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, spacing, type, edge } from '../../src/theme';

/** One occurrence of a calendar event, ready to render. */
interface Occurrence {
  id: string;
  at: Date;
  end: Date | null;
  allDay: boolean;
  repeat: boolean;
  event: CalendarEvent;
}

const UPCOMING_FORWARD_DAYS = 180;
const PAST_BACK_DAYS = 90;

export default function Events() {
  const contentWidth = useContentWidth();
  const data = useApi(
    async () => {
      const [eventsRes, connectionsRes] = await Promise.allSettled([
        calendarApi.events(),
        calendarApi.connections(),
      ]);
      return {
        events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
        eventsFailed: eventsRes.status === 'rejected',
        googleConfigured:
          connectionsRes.status === 'fulfilled' ? connectionsRes.value.googleOAuthConfigured : false,
        connections:
          connectionsRes.status === 'fulfilled' ? (connectionsRes.value.connections ?? []) : [],
      };
    },
    []
  );

  const [showPast, setShowPast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const connection: CalendarConnection | null = useMemo(() => {
    const list = data.data?.connections ?? [];
    return list.find((c) => c.provider === 'google' && c.status === 'active') ?? list[0] ?? null;
  }, [data.data?.connections]);

  const connected = connection?.status === 'active';

  /** Recurring masters expanded, cancelled rows dropped, sorted by start. */
  const occurrences: Occurrence[] = useMemo(() => {
    const now = Date.now();
    const windowStart = new Date(now - PAST_BACK_DAYS * 86_400_000);
    const windowEnd = new Date(now + UPCOMING_FORWARD_DAYS * 86_400_000);
    const out: Occurrence[] = [];

    for (const event of data.data?.events ?? []) {
      if (event.status === 'cancelled') continue;

      const start = new Date(event.startAt);
      if (Number.isNaN(start.getTime())) continue;

      const rawEnd = new Date(event.endAt);
      const end = Number.isNaN(rawEnd.getTime()) ? null : rawEnd;
      const durationMs = end && end > start ? end.getTime() - start.getTime() : null;
      const allDay = isAllDay(start, end);

      const exceptions = (event.exceptions ?? [])
        .map((iso) => new Date(iso))
        .filter((d) => !Number.isNaN(d.getTime()));

      expandEventOccurrences(start, event.recurrenceRule, windowStart, windowEnd, exceptions).forEach(
        (date, index) => {
          out.push({
            id: `${entityId(event)}:${date.getTime()}`,
            at: date,
            end: durationMs === null ? null : new Date(date.getTime() + durationMs),
            allDay,
            repeat: index > 0,
            event,
          });
        }
      );
    }

    return out.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [data.data?.events]);

  const { upcoming, past } = useMemo(() => {
    // An all-day event counts as current for the whole of its day.
    const cutoff = Date.now();
    const u: Occurrence[] = [];
    const p: Occurrence[] = [];
    for (const o of occurrences) {
      const endsAt = o.end?.getTime() ?? o.at.getTime();
      (endsAt >= cutoff ? u : p).push(o);
    }
    return { upcoming: u, past: p.reverse() };
  }, [occurrences]);

  const visible = showPast ? past : upcoming;

  async function connectGoogle() {
    setNote(null);
    setBusy(true);
    try {
      const { authUrl } = await calendarApi.googleConnect();
      await Linking.openURL(authUrl);
      setNote('Finish the Google consent screen, then pull down to refresh.');
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Could not start the Google connection.');
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setNote(null);
    setBusy(true);
    try {
      await calendarApi.sync();
      setNote('Sync queued. Pull down to refresh in a few seconds.');
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  async function updateEvent(event: CalendarEvent, patch: Partial<CalendarEvent>) {
    await calendarApi.updateEvent(entityId(event), patch);
    await data.reload({ silent: true });
  }

  async function removeEvent(event: CalendarEvent) {
    await calendarApi.deleteEvent(entityId(event));
    await data.reload({ silent: true });
  }

  if (data.loading) return <Loading label="Loading events…" />;

  let lastDay = '';

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}
      data={visible}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
      }
      ListHeaderComponent={
        <>
          <Card>
            <H2>Google Calendar</H2>
            {!data.data?.googleConfigured ? (
              <Body muted>
                Not available — the backend has no Google OAuth credentials set.
              </Body>
            ) : connected ? (
              <>
                <View style={styles.pillRow}>
                  <Pill text="Connected" tone="good" />
                  {connection?.accountEmail ? <Pill text={connection.accountEmail} /> : null}
                  <Pill text={`${occurrences.length} occurrences`} />
                </View>
                <Body muted>
                  {connection?.lastSyncedAt
                    ? `Last synced ${new Date(connection.lastSyncedAt).toLocaleString()}`
                    : 'Not synced yet.'}
                </Body>
                <View style={{ height: spacing.md }} />
                <Button title="Sync now" variant="secondary" onPress={syncNow} loading={busy} size="small" />
              </>
            ) : (
              <>
                <Body muted>Connect your Google account to see your calendar here.</Body>
                <View style={{ height: spacing.md }} />
                <Button title="Connect Google Calendar" onPress={connectGoogle} loading={busy} />
              </>
            )}
            {note ? <Text style={styles.note}>{note}</Text> : null}
            <ErrorNote
              message={
                data.error ?? (data.data?.eventsFailed ? 'Could not load calendar events.' : null)
              }
            />
          </Card>

          <View style={styles.toggleRow}>
            <Toggle label={`Upcoming (${upcoming.length})`} active={!showPast} onPress={() => setShowPast(false)} />
            <Toggle label={`Past (${past.length})`} active={showPast} onPress={() => setShowPast(true)} />
          </View>
        </>
      }
      ListEmptyComponent={
        connected ? (
          <Empty
            title={showPast ? 'No past events' : 'No upcoming events'}
            hint={
              showPast
                ? 'Events from the last 90 days appear here.'
                : 'Add an event in Google Calendar, then Sync now. Google Reminders and Tasks are a separate service and do not sync.'
            }
          />
        ) : (
          <Empty title="Nothing to show" hint="Connect Google Calendar above." />
        )
      }
      renderItem={({ item }) => {
        const heading = dayKey(item.at, item.allDay);
        const showHeading = heading !== lastDay;
        lastDay = heading;
        return (
          <>
            {showHeading ? <Text style={styles.dayHeading}>{heading}</Text> : null}
            <EventCard occurrence={item} onUpdate={updateEvent} onDelete={removeEvent} />
          </>
        );
      }}
    />
  );
}

function Toggle({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.toggle, active && styles.toggleActive]}
    >
      <Text style={[styles.toggleText, active && styles.toggleTextActive]}>{label}</Text>
    </Pressable>
  );
}

function EventCard({
  occurrence,
  onUpdate,
  onDelete,
}: {
  occurrence: Occurrence;
  onUpdate: (event: CalendarEvent, patch: Partial<CalendarEvent>) => Promise<void>;
  onDelete: (event: CalendarEvent) => Promise<void>;
}) {
  const { event, at, end, allDay, repeat } = occurrence;
  const conflicts = event.conflicts ?? [];

  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(event.title);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEdit() {
    setTitle(event.title);
    setWhen('');
    setError(null);
    setEditing(true);
  }

  async function save() {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Title cannot be empty.');
      return;
    }
    const patch: Partial<CalendarEvent> = {};
    if (trimmedTitle !== event.title) patch.title = trimmedTitle;
    if (when.trim()) {
      const parsed = parseLocalDateTime(when.trim());
      if (!parsed) {
        setError('Could not work out that time. Try something like "tomorrow at 3pm".');
        return;
      }
      // Reschedule keeps the event's own duration — only the start moves.
      const originalStart = new Date(event.startAt);
      const originalEnd = new Date(event.endAt);
      const durationMs =
        !Number.isNaN(originalStart.getTime()) && !Number.isNaN(originalEnd.getTime())
          ? originalEnd.getTime() - originalStart.getTime()
          : 60 * 60 * 1000;
      patch.startAt = parsed.date.toISOString();
      patch.endAt = new Date(parsed.date.getTime() + Math.max(durationMs, 0)).toISOString();
    }
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onUpdate(event, patch);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the change.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setError(null);
    setBusy(true);
    try {
      await onDelete(event);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the event.');
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <View style={styles.item}>
        <View style={styles.itemMain}>
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field
            label="Reschedule to (leave blank to keep the current time)"
            value={when}
            onChangeText={setWhen}
            placeholder="tomorrow at 3pm"
          />
          <Text style={styles.itemMeta}>Currently {describeWhen(at, end, allDay)}</Text>
          <ErrorNote message={error} />
          <View style={styles.editActions}>
            <Pressable onPress={() => setEditing(false)} style={styles.action} disabled={busy}>
              <Text style={styles.actionText}>Cancel</Text>
            </Pressable>
            <Button title="Save" onPress={save} loading={busy} size="small" />
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.item}>
      <IconTile icon="📅" tone={event.source === 'google' ? 'good' : 'warn'} />
      <View style={styles.itemMain}>
        <View style={styles.pillRow}>
          <Pill
            text={event.source === 'google' ? 'Google Calendar' : 'Local only'}
            tone={event.source === 'google' ? 'good' : 'warn'}
          />
          {allDay ? <Pill text="all day" /> : null}
          {repeat ? <Pill text="repeat" /> : null}
          {!repeat && conflicts.length > 0 ? (
            <Pill text={`${conflicts.length} clash${conflicts.length > 1 ? 'es' : ''}`} tone="warn" />
          ) : null}
        </View>

        <Text style={styles.itemTitle}>{event.title}</Text>
        <Text style={styles.itemMeta}>{describeWhen(at, end, allDay)}</Text>

        {event.source !== 'google' ? (
          <Text style={styles.localOnly}>
            Not on Google Calendar, so it will not appear on your other devices.
          </Text>
        ) : null}

        {event.description ? (
          <Text style={styles.itemBody} numberOfLines={3}>
            {event.description}
          </Text>
        ) : null}

        {!repeat && conflicts.length > 0 ? (
          <Text style={styles.conflict}>Overlaps: {conflicts.map((c) => c.title).join(', ')}</Text>
        ) : null}

        <ErrorNote message={error} />

        {/* Edit and Delete act on the stored event, not a single projected
            occurrence — same convention as the Reminders tab. */}
        {repeat ? null : (
          <View style={styles.itemActions}>
            <Pressable onPress={startEdit} style={styles.action}>
              <Text style={styles.actionText}>Edit</Text>
            </Pressable>
            <Pressable onPress={remove} style={styles.action} disabled={busy}>
              <Text style={[styles.actionText, styles.actionDanger]}>{busy ? 'Deleting…' : 'Delete'}</Text>
            </Pressable>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  note: { ...type.small, color: colors.blue500, marginTop: spacing.md },
  toggleRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  toggle: {
    ...edge,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  toggleActive: { backgroundColor: colors.blue100 },
  toggleText: { ...type.small, color: colors.textMuted, fontWeight: '600' },
  toggleTextActive: { color: colors.text },
  dayHeading: {
    ...type.label,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  item: {
    ...edge,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderLeftWidth: 3,
    borderLeftColor: colors.success,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  itemMain: { flex: 1, gap: spacing.xs },
  pillRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  itemTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  itemMeta: { ...type.small, color: colors.textMuted },
  itemBody: { ...type.small, color: colors.text },
  conflict: { ...type.small, color: colors.warningText },
  localOnly: { ...type.small, color: colors.warningText },
  itemActions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.xs },
  editActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  action: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  actionText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
});

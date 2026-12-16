import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Linking, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { ApiError } from '../../src/api/client';
import { calendar as calendarApi, reminders as remindersApi } from '../../src/api/endpoints';
import {
  entityId,
  type CalendarConnection,
  type CalendarEvent,
  type Reminder,
} from '../../src/api/types';
import { Body, Button, Card, Dialog, Empty, ErrorNote, Field, H2, IconTile, Loading, Pill } from '../../src/components/ui';
import { dayKey, describeWhen, isAllDay, timeLabel } from '../../src/lib/datetime';
import { expandEventOccurrences, expandSimpleRecurrence } from '../../src/lib/recurrence';
import { parseLocalDateTime } from '../../src/lib/timeParse';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

/**
 * One timeline from two sources: reminders the user sets (parsed by Gemini on
 * the backend) and events pulled from Google Calendar by the backend's sync job.
 */
type TimelineItem =
  | { kind: 'reminder'; id: string; at: Date; reminder: Reminder; repeat: boolean; allDay: false }
  | {
      kind: 'event';
      id: string;
      at: Date;
      end: Date | null;
      event: CalendarEvent;
      repeat: boolean;
      allDay: boolean;
    };

/** How far the projected timeline reaches. */
const WINDOW_BACK_DAYS = 1;
const WINDOW_FORWARD_DAYS = 120;

function notify(message: string) {
  if (Platform.OS === 'web') console.warn(message);
  else Alert.alert('Reminders', message);
}

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export default function Reminders() {
  const contentWidth = useContentWidth();
  const data = useApi(
    async () => {
      // Calendar is optional: if it isn't connected or configured, reminders
      // must still load. Hence allSettled rather than all.
      const [remindersRes, eventsRes, connectionsRes] = await Promise.allSettled([
        remindersApi.list(),
        calendarApi.events(),
        calendarApi.connections(),
      ]);
      return {
        reminders: remindersRes.status === 'fulfilled' ? remindersRes.value : [],
        events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
        googleConfigured:
          connectionsRes.status === 'fulfilled' ? connectionsRes.value.googleOAuthConfigured : false,
        connections:
          connectionsRes.status === 'fulfilled' ? (connectionsRes.value.connections ?? []) : [],
        calendarError: eventsRes.status === 'rejected' ? 'Calendar events unavailable.' : null,
      };
    },
    []
  );

  const [newOpen, setNewOpen] = useState(false);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);
  const tabBarHeight = useBottomTabBarHeight();

  const googleConnection: CalendarConnection | null = useMemo(() => {
    const list = data.data?.connections ?? [];
    return list.find((c) => c.provider === 'google' && c.status === 'active') ?? list[0] ?? null;
  }, [data.data?.connections]);

  /**
   * Reminders and calendar events interleaved, soonest first, with repeating
   * entries projected into their individual occurrences. The backend syncs
   * Google with singleEvents=false, so a weekly meeting arrives as one row
   * carrying an RRULE — expanding it here is what makes it show on every date.
   */
  const timeline: TimelineItem[] = useMemo(() => {
    const items: TimelineItem[] = [];
    const now = Date.now();
    const windowStart = new Date(now - WINDOW_BACK_DAYS * 86_400_000);
    const windowEnd = new Date(now + WINDOW_FORWARD_DAYS * 86_400_000);

    for (const reminder of data.data?.reminders ?? []) {
      const at = new Date(reminder.scheduledAtUtc);
      if (Number.isNaN(at.getTime())) continue;

      // A completed or cancelled reminder is history: show it once, as stored.
      const dates =
        reminder.status === 'scheduled'
          ? expandSimpleRecurrence(at, reminder.recurrenceRule ?? 'none', windowStart, windowEnd)
          : [at];

      dates.forEach((date, index) => {
        items.push({
          kind: 'reminder',
          id: `r:${entityId(reminder)}:${date.getTime()}`,
          at: date,
          reminder,
          repeat: index > 0,
          allDay: false,
        });
      });
    }

    for (const event of data.data?.events ?? []) {
      if (event.status === 'cancelled') continue;
      const at = new Date(event.startAt);
      if (Number.isNaN(at.getTime())) continue;

      const endDate = new Date(event.endAt);
      const validEnd = Number.isNaN(endDate.getTime()) ? null : endDate;
      const durationMs = validEnd && validEnd > at ? validEnd.getTime() - at.getTime() : null;
      const allDay = isAllDay(at, validEnd);

      const exceptions = (event.exceptions ?? [])
        .map((iso) => new Date(iso))
        .filter((d) => !Number.isNaN(d.getTime()));

      const dates = expandEventOccurrences(at, event.recurrenceRule, windowStart, windowEnd, exceptions);

      dates.forEach((date, index) => {
        items.push({
          kind: 'event',
          id: `e:${entityId(event)}:${date.getTime()}`,
          at: date,
          end: durationMs === null ? null : new Date(date.getTime() + durationMs),
          event,
          repeat: index > 0,
          allDay,
        });
      });
    }

    return items.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [data.data?.reminders, data.data?.events]);

  /** Sends the phrase to the backend, where Gemini extracts title and time. */
  async function createFromNaturalText() {
    const phrase = text.trim();
    if (phrase.length < 2) {
      setFormError('Type what you want to be reminded about.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const timezone = deviceTimezone();
      const parsed = await remindersApi.parse(phrase, timezone);
      await remindersApi.create({
        title: parsed.title || phrase,
        scheduledAtUtc: parsed.scheduledAtUtc,
        timezone: parsed.timezone ?? timezone,
        recurrenceRule: parsed.recurrenceRule ?? 'none',
        rawNaturalText: phrase,
      });
      setText('');
      await data.reload({ silent: true });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create the reminder.');
    } finally {
      setSubmitting(false);
    }
  }

  /** Starts Google's consent flow; the backend handles the callback. */
  async function connectGoogle() {
    setCalendarNote(null);
    setCalendarBusy(true);
    try {
      const { authUrl } = await calendarApi.googleConnect();
      await Linking.openURL(authUrl);
      setCalendarNote('Finish the Google consent screen, then pull down to refresh.');
    } catch (err) {
      setCalendarNote(err instanceof ApiError ? err.message : 'Could not start the Google connection.');
    } finally {
      setCalendarBusy(false);
    }
  }

  /** Queues a pull from Google; the job runs on the backend, so poll after. */
  async function syncGoogle() {
    setCalendarNote(null);
    setCalendarBusy(true);
    try {
      await calendarApi.sync();
      setCalendarNote('Sync queued. Events appear once the backend finishes — pull down to refresh.');
    } catch (err) {
      setCalendarNote(err instanceof ApiError ? err.message : 'Sync failed.');
    } finally {
      setCalendarBusy(false);
    }
  }

  async function complete(reminder: Reminder) {
    try {
      await remindersApi.complete(entityId(reminder));
      await data.reload({ silent: true });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not update the reminder.');
    }
  }

  async function remove(reminder: Reminder) {
    try {
      await remindersApi.remove(entityId(reminder));
      await data.reload({ silent: true });
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete the reminder.');
    }
  }

  /** Lets ReminderRow's own edit form save without knowing about data.reload. */
  async function update(reminder: Reminder, patch: Partial<Reminder>) {
    await remindersApi.update(entityId(reminder), patch);
    await data.reload({ silent: true });
  }

  if (data.loading) return <Loading label="Loading your schedule…" />;

  let lastDay = '';

  function closeNew() {
    setNewOpen(false);
    setFormError(null);
  }

  return (
    <View style={styles.root}>
    <FlatList
      style={styles.root}
      contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: tabBarHeight + 88 }]}
      data={timeline}
      keyExtractor={(item) => item.id}
      refreshControl={
        <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
      }
      ListHeaderComponent={
        <>
          <Card>
            <H2>New reminder</H2>
            <Body muted>Write it the way you&apos;d say it — the assistant works out the time. Tap the ⏰ button below.</Body>
          </Card>

          <Card>
            <H2>Google Calendar</H2>
            {!data.data?.googleConfigured ? (
              <Body muted>
                Not available — the backend has no Google OAuth credentials set
                (GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI).
              </Body>
            ) : googleConnection && googleConnection.status === 'active' ? (
              <>
                <View style={styles.pillRow}>
                  <Pill text="Connected" tone="good" />
                  {googleConnection.accountEmail ? <Pill text={googleConnection.accountEmail} /> : null}
                </View>
                <Body muted>
                  {googleConnection.lastSyncedAt
                    ? `Last synced ${new Date(googleConnection.lastSyncedAt).toLocaleString()}`
                    : 'Not synced yet.'}
                </Body>
                <View style={{ height: spacing.md }} />
                <Button title="Sync now" variant="secondary" onPress={syncGoogle} loading={calendarBusy} size="small" />
              </>
            ) : (
              <>
                <Body muted>
                  Connect your Google account to pull calendar events into this timeline.
                </Body>
                <View style={{ height: spacing.md }} />
                <Button title="Connect Google Calendar" onPress={connectGoogle} loading={calendarBusy} />
              </>
            )}
            {calendarNote ? <Text style={styles.note}>{calendarNote}</Text> : null}
            <ErrorNote message={data.error ?? data.data?.calendarError ?? null} />
          </Card>

          {timeline.length > 0 ? (
            <View style={styles.legend}>
              <Pill text={`${data.data?.reminders.length ?? 0} reminders`} />
              <Pill text={`${data.data?.events.length ?? 0} calendar events`} tone="good" />
            </View>
          ) : null}
        </>
      }
      ListEmptyComponent={
        <Empty title="Nothing scheduled" hint="Add a reminder above, or connect Google Calendar." />
      }
      renderItem={({ item }) => {
        const day = dayKey(item.at, item.allDay);
        const showDay = day !== lastDay;
        lastDay = day;

        return (
          <>
            {showDay ? <Text style={styles.dayHeading}>{day}</Text> : null}
            {item.kind === 'reminder' ? (
              <ReminderRow
                reminder={item.reminder}
                at={item.at}
                repeat={item.repeat}
                onComplete={complete}
                onDelete={remove}
                onUpdate={update}
              />
            ) : (
              <EventRow
                event={item.event}
                at={item.at}
                end={item.end}
                repeat={item.repeat}
                allDay={item.allDay}
              />
            )}
          </>
        );
      }}
    />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New reminder"
        onPress={() => setNewOpen(true)}
        style={({ pressed }) => [styles.fab, { bottom: tabBarHeight + spacing.lg }, pressed && styles.fabPressed]}
      >
        <Text style={styles.fabIcon}>⏰</Text>
      </Pressable>

      <Dialog
        visible={newOpen}
        onClose={closeNew}
        title="New reminder"
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={closeNew} />
            <Button title={submitting ? 'Adding…' : 'Add reminder'} size="small" onPress={createFromNaturalText} disabled={submitting} />
          </>
        }
      >
        <ErrorNote message={formError} />
        <Field
          label="Reminder"
          value={text}
          onChangeText={setText}
          placeholder="Call Ramji tomorrow at 10:30"
          onSubmitEditing={createFromNaturalText}
          returnKeyType="done"
        />
      </Dialog>
    </View>
  );
}

function ReminderRow({
  reminder,
  at,
  repeat,
  onComplete,
  onDelete,
  onUpdate,
}: {
  reminder: Reminder;
  at: Date;
  /** True for a projected repeat rather than the stored first occurrence. */
  repeat: boolean;
  onComplete: (r: Reminder) => void;
  onDelete: (r: Reminder) => void;
  onUpdate: (r: Reminder, patch: Partial<Reminder>) => Promise<void>;
}) {
  const done = reminder.status === 'completed';
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(reminder.title);
  const [when, setWhen] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEdit() {
    setTitle(reminder.title);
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
    const patch: Partial<Reminder> = {};
    if (trimmedTitle !== reminder.title) patch.title = trimmedTitle;
    if (when.trim()) {
      const parsed = parseLocalDateTime(when.trim());
      if (!parsed) {
        setError('Could not work out that time. Try something like "tomorrow at 3pm".');
        return;
      }
      patch.scheduledAtUtc = parsed.date.toISOString();
      if (parsed.recurrence !== 'none') patch.recurrenceRule = parsed.recurrence;
    }
    if (Object.keys(patch).length === 0) {
      setEditing(false);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await onUpdate(reminder, patch);
      setEditing(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save the change.');
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <View style={[styles.item, styles.itemReminder]}>
        <View style={styles.itemMain}>
          <Field label="Title" value={title} onChangeText={setTitle} />
          <Field
            label="Reschedule to (leave blank to keep the current time)"
            value={when}
            onChangeText={setWhen}
            placeholder="tomorrow at 3pm"
          />
          <Text style={styles.itemMeta}>Currently {timeLabel(at)}</Text>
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
    <View style={[styles.item, styles.itemReminder]}>
      <IconTile icon="⏰" tone={done ? 'good' : 'neutral'} />
      <View style={styles.itemMain}>
        <View style={styles.pillRow}>
          <Pill text="Reminder" />
          {reminder.recurrenceRule && reminder.recurrenceRule !== 'none' ? (
            <Pill text={repeat ? `repeats ${reminder.recurrenceRule}` : reminder.recurrenceRule} />
          ) : null}
          {done ? <Pill text="done" tone="good" /> : null}
        </View>
        <Text style={[styles.itemTitle, done && styles.itemTitleDone]}>{reminder.title}</Text>
        <Text style={styles.itemMeta}>{timeLabel(at)}</Text>
      </View>
      {/* Done, Edit and Delete act on the whole series, so they belong on the
          stored occurrence only — repeating them on every projected date
          would imply a per-occurrence action the backend does not support. */}
      {repeat ? null : (
        <View style={styles.itemActions}>
          {!done ? (
            <Pressable onPress={() => onComplete(reminder)} style={styles.action}>
              <Text style={styles.actionText}>Done</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={startEdit} style={styles.action}>
            <Text style={styles.actionText}>Edit</Text>
          </Pressable>
          <Pressable onPress={() => onDelete(reminder)} style={styles.action}>
            <Text style={[styles.actionText, styles.actionDanger]}>Delete</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function EventRow({
  event,
  at,
  end,
  repeat,
  allDay,
}: {
  event: CalendarEvent;
  at: Date;
  end: Date | null;
  repeat: boolean;
  allDay: boolean;
}) {
  const conflicts = event.conflicts ?? [];
  return (
    <View style={[styles.item, styles.itemEvent]}>
      <IconTile icon="📅" tone="good" />
      <View style={styles.itemMain}>
        <View style={styles.pillRow}>
          <Pill text={event.source === 'google' ? 'Google Calendar' : 'Event'} tone="good" />
          {repeat ? <Pill text="repeat" /> : null}
          {!repeat && conflicts.length > 0 ? (
            <Pill text={`${conflicts.length} clash${conflicts.length > 1 ? 'es' : ''}`} tone="warn" />
          ) : null}
        </View>
        <Text style={styles.itemTitle}>{event.title}</Text>
        <Text style={styles.itemMeta}>{describeWhen(at, end, allDay)}</Text>
        {event.description ? (
          <Text style={styles.itemBody} numberOfLines={2}>
            {event.description}
          </Text>
        ) : null}
        {!repeat && conflicts.length > 0 ? (
          <Text style={styles.conflict}>Overlaps: {conflicts.map((c) => c.title).join(', ')}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  /** Floating "new reminder" action — same round-FAB convention used on
   *  Notes, WhatsApp and Calls, bottom-right above the tab bar. */
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.blue500,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  fabPressed: { backgroundColor: colors.blue400 },
  fabIcon: { fontSize: 24, color: colors.textOnDark, fontWeight: '600' },
  note: { ...type.small, color: colors.blue500, marginTop: spacing.md },
  legend: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' },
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
    padding: spacing.lg,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  itemReminder: { borderLeftColor: colors.blue500 },
  itemEvent: { borderLeftColor: colors.success },
  itemMain: { flex: 1, gap: spacing.xs },
  pillRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  itemTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  itemTitleDone: { textDecorationLine: 'line-through', color: colors.textMuted },
  itemMeta: { ...type.small, color: colors.textMuted },
  itemBody: { ...type.small, color: colors.text },
  conflict: { ...type.small, color: colors.warningText },
  itemActions: { gap: spacing.sm, alignItems: 'flex-end' },
  editActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  action: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  actionText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
});

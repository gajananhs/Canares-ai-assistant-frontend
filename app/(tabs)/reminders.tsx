import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Linking,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { Text } from '../../src/components/Text';
import { ApiError } from '../../src/api/client';
import { calendar as calendarApi, reminders as remindersApi } from '../../src/api/endpoints';
import {
  entityId,
  type CalendarConnection,
  type CalendarEvent,
  type Reminder,
  type RecurrenceRule,
} from '../../src/api/types';
import { Button, Dialog, Empty, ErrorNote, Field, Loading, PlusIcon, useFabBottomOffset } from '../../src/components/ui';
import { ensureNativeAlarm } from '../../src/lib/nativeAlarm';
import { cardDateLabel, isAllDay, splitTime, timeLabel } from '../../src/lib/datetime';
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

type Filter = 'all' | 'reminders' | 'events';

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

/** Columns for the clock-style time picker in "New reminder". */
const WHEEL_ITEM_HEIGHT = 44;
const WHEEL_VISIBLE_ROWS = 3;
const HOURS = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 60 }, (_, i) => String(i).padStart(2, '0'));
const MERIDIEMS = ['AM', 'PM'];

/** Builds today's (or, if that time has passed, tomorrow's) Date for a 12-hour clock pick. */
function composeTimeToday(hour12: number, minute: number, meridiemIndex: number): Date {
  let hour24 = hour12 % 12;
  if (meridiemIndex === 1) hour24 += 12;
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour24, minute, 0, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target;
}

/** "Next reminder in 20 minutes" / "...in 3 hours" / "...in 2 days", matching a native alarm screen's style. */
function describeNext(target: Date): string {
  const diffMin = Math.max(1, Math.round((target.getTime() - Date.now()) / 60000));
  if (diffMin < 60) return `Next reminder in ${diffMin} minute${diffMin === 1 ? '' : 's'}`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `Next reminder in ${diffHr} hour${diffHr === 1 ? '' : 's'}`;
  const diffDay = Math.round(diffHr / 24);
  return `Next reminder in ${diffDay} day${diffDay === 1 ? '' : 's'}`;
}

export default function Reminders() {
  const contentWidth = useContentWidth();
  const fabBottomOffset = useFabBottomOffset();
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

  const [filter, setFilter] = useState<Filter>('all');
  const [newOpen, setNewOpen] = useState(false);
  const [newMode, setNewMode] = useState<'clock' | 'text'>('clock');
  const [newTitle, setNewTitle] = useState('');
  const [newRecurrence, setNewRecurrence] = useState<RecurrenceRule>('none');
  const [pickerHour, setPickerHour] = useState(7); // index into HOURS — 0 = "1"
  const [pickerMinute, setPickerMinute] = useState(0);
  const [pickerMeridiem, setPickerMeridiem] = useState(0); // 0 = AM, 1 = PM
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [calendarBusy, setCalendarBusy] = useState(false);
  const [calendarNote, setCalendarNote] = useState<string | null>(null);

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

  const reminderCount = useMemo(() => timeline.filter((i) => i.kind === 'reminder').length, [timeline]);
  const eventCount = useMemo(() => timeline.filter((i) => i.kind === 'event').length, [timeline]);
  const filteredTimeline = useMemo(
    () => (filter === 'all' ? timeline : timeline.filter((i) => i.kind === (filter === 'reminders' ? 'reminder' : 'event'))),
    [timeline, filter]
  );

  /**
   * Sets the reminder as an alarm in the phone's own Clock app, right away,
   * straight from the reply to the create call — not waiting on the push
   * notification that announces it, which can arrive late or not at all.
   * (That push still does the same job for reminders the assistant creates;
   * ensureNativeAlarm makes sure the two never set a second alarm.) Android
   * only; a reminder more than a day out gets its alarm later, see
   * nativeAlarm.ts.
   */
  function setPhoneAlarm(reminder: Reminder | null | undefined) {
    if (!reminder?.scheduledAtUtc) return;
    const at = new Date(reminder.scheduledAtUtc);
    if (Number.isNaN(at.getTime())) return;
    void ensureNativeAlarm({ id: entityId(reminder), title: reminder.title, at });
  }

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
      const created = await remindersApi.create({
        title: parsed.title || phrase,
        scheduledAtUtc: parsed.scheduledAtUtc,
        timezone: parsed.timezone ?? timezone,
        recurrenceRule: parsed.recurrenceRule ?? 'none',
        rawNaturalText: phrase,
      });
      setPhoneAlarm(created);
      setText('');
      await data.reload({ silent: true });
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Could not create the reminder.');
    } finally {
      setSubmitting(false);
    }
  }

  /** Creates a reminder from the clock-style picker, title and repeat choice. */
  async function createFromClock() {
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      setFormError('Give the reminder a name.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const target = composeTimeToday(Number(HOURS[pickerHour]), pickerMinute, pickerMeridiem);
      const created = await remindersApi.create({
        title: trimmedTitle,
        scheduledAtUtc: target.toISOString(),
        timezone: deviceTimezone(),
        recurrenceRule: newRecurrence,
      });
      setPhoneAlarm(created);
      closeNew();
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
      setCalendarNote('Sync queued • pull down to refresh');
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

  function closeNew() {
    setNewOpen(false);
    setFormError(null);
  }

  /** Defaults the clock picker to 30 minutes from now, rounded to the nearest 5. */
  function openNew() {
    const soon = new Date(Date.now() + 30 * 60000);
    let hour12 = soon.getHours() % 12;
    if (hour12 === 0) hour12 = 12;
    setPickerHour(hour12 - 1);
    setPickerMinute(Math.round(soon.getMinutes() / 5) * 5 % 60);
    setPickerMeridiem(soon.getHours() >= 12 ? 1 : 0);
    setNewTitle('');
    setNewRecurrence('none');
    setText('');
    setNewMode('clock');
    setFormError(null);
    setNewOpen(true);
  }

  const pickedTarget = composeTimeToday(Number(HOURS[pickerHour]), pickerMinute, pickerMeridiem);

  const googleConfigured = !!data.data?.googleConfigured;
  const connected = !!(googleConnection && googleConnection.status === 'active');
  const emailSuffix = connected && googleConnection?.accountEmail ? ` (${googleConnection.accountEmail})` : '';
  const statusText = !googleConfigured
    ? 'Calendar sync is not set up on the backend.'
    : calendarNote
      ? calendarNote
      : connected
        ? `${googleConnection?.lastSyncedAt ? `Last synced ${new Date(googleConnection.lastSyncedAt).toLocaleString()}` : 'Connected, not synced yet'}${emailSuffix} • pull down to refresh`
        : 'Connect Google Calendar to pull in your events.';
  const syncButtonLabel = connected ? (calendarBusy ? 'Syncing…' : 'Sync now') : calendarBusy ? 'Connecting…' : 'Connect';
  const onSyncButtonPress = connected ? syncGoogle : connectGoogle;

  return (
    <View style={styles.root}>
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: fabBottomOffset + 88 }]}
        data={filteredTimeline}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
        }
        ListHeaderComponent={
          <>
            <Text style={styles.pageTitle}>Reminders</Text>
            <View style={styles.syncRow}>
              <Text style={styles.syncStatus}>{statusText}</Text>
              {googleConfigured ? (
                <Pressable
                  onPress={onSyncButtonPress}
                  disabled={calendarBusy}
                  style={({ pressed }) => [styles.syncButton, (pressed || calendarBusy) && styles.syncButtonPressed]}
                >
                  <Text style={styles.syncButtonText}>{syncButtonLabel}</Text>
                </Pressable>
              ) : null}
            </View>
            <ErrorNote message={data.error ?? data.data?.calendarError ?? null} />

            <View style={styles.filterRow}>
              <FilterChip label={`All (${reminderCount + eventCount})`} active={filter === 'all'} onPress={() => setFilter('all')} />
              <FilterChip label={`Reminders (${reminderCount})`} active={filter === 'reminders'} onPress={() => setFilter('reminders')} />
              <FilterChip label={`Events (${eventCount})`} active={filter === 'events'} onPress={() => setFilter('events')} />
            </View>
          </>
        }
        ListEmptyComponent={
          <Empty title="Nothing scheduled" hint="Tap the + button to add a reminder, or connect Google Calendar." />
        }
        renderItem={({ item }) =>
          item.kind === 'reminder' ? (
            <ReminderRow
              reminder={item.reminder}
              at={item.at}
              repeat={item.repeat}
              onComplete={complete}
              onDelete={remove}
              onUpdate={update}
            />
          ) : (
            <EventRow event={item.event} at={item.at} end={item.end} repeat={item.repeat} allDay={item.allDay} />
          )
        }
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New reminder"
        onPress={openNew}
        style={({ pressed }) => [styles.fab, { bottom: fabBottomOffset + spacing.lg }, pressed && styles.fabPressed]}
      >
        <PlusIcon size={22} />
      </Pressable>

      <Dialog
        visible={newOpen}
        onClose={closeNew}
        title="New reminder"
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={closeNew} />
            <Button
              title={submitting ? 'Adding…' : 'Add reminder'}
              size="small"
              onPress={newMode === 'clock' ? createFromClock : createFromNaturalText}
              disabled={submitting}
            />
          </>
        }
      >
        <ErrorNote message={formError} />
        {/* The sheet is only the time, how often, and a name. "Call me if I
            miss it" is switched per reminder from its Edit form instead. */}
        {newMode === 'clock' ? (
          <>
            <Text style={styles.nextLabel}>{describeNext(pickedTarget)}</Text>
            <View style={styles.wheelRow}>
              <WheelColumn data={HOURS} index={pickerHour} onChange={setPickerHour} width={64} />
              <WheelColumn data={MINUTES} index={pickerMinute} onChange={setPickerMinute} width={64} />
              <WheelColumn data={MERIDIEMS} index={pickerMeridiem} onChange={setPickerMeridiem} width={64} />
              <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT }]} />
              <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT * 2 }]} />
            </View>
            <View style={styles.filterRow}>
              <FilterChip label="Once" active={newRecurrence === 'none'} onPress={() => setNewRecurrence('none')} />
              <FilterChip label="Daily" active={newRecurrence === 'daily'} onPress={() => setNewRecurrence('daily')} />
              <FilterChip label="Weekly" active={newRecurrence === 'weekly'} onPress={() => setNewRecurrence('weekly')} />
              <FilterChip label="Monthly" active={newRecurrence === 'monthly'} onPress={() => setNewRecurrence('monthly')} />
            </View>
            <Field label="Reminder name" value={newTitle} onChangeText={setNewTitle} placeholder="Call Ramji" />
            <Pressable onPress={() => setNewMode('text')}>
              <Text style={styles.switchModeLink}>Describe it in words instead</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Field
              label="Reminder"
              value={text}
              onChangeText={setText}
              placeholder="Call Ramji tomorrow at 10:30"
              onSubmitEditing={createFromNaturalText}
              returnKeyType="done"
            />
            <Pressable onPress={() => setNewMode('clock')}>
              <Text style={styles.switchModeLink}>Set an exact time instead</Text>
            </Pressable>
          </>
        )}
      </Dialog>
    </View>
  );
}

/**
 * One scrollable column of a clock-style time picker (hour, minute, or
 * AM/PM). Drag it, flick it, or tap a value to bring it to the centre.
 *
 * The chosen value is worked out from the scroll position itself, on every
 * scroll event, and committed once the scrolling has been still for a
 * moment. It used to be read only from onMomentumScrollEnd, which Android
 * skips when a drag ends without a flick and which web never fires at all —
 * so a slow, careful drag could leave the picker showing one value while
 * still holding another.
 */
function WheelColumn({
  data,
  index,
  onChange,
  width,
}: {
  data: string[];
  index: number;
  onChange: (index: number) => void;
  width: number;
}) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** The row under the centre line right now — follows the finger, so the
   *  large "selected" styling moves with the scroll, not after it. */
  const [centred, setCentred] = useState(index);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committed = useRef(index);

  // Put the column at its starting value once it has been laid out. (Android
  // ignores a scrollTo issued before layout, hence onLayout as well.)
  const scrollToIndex = (i: number, animated: boolean) =>
    scrollRef.current?.scrollTo({ y: i * WHEEL_ITEM_HEIGHT, animated });

  useEffect(() => {
    scrollToIndex(index, false);
    return () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    };
    // Only on mount: after that the person's own scrolling drives `index`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function indexAt(offsetY: number): number {
    return Math.max(0, Math.min(data.length - 1, Math.round(offsetY / WHEEL_ITEM_HEIGHT)));
  }

  function commit(i: number) {
    if (committed.current === i) return;
    committed.current = i;
    onChange(i);
  }

  function handleScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const i = indexAt(e.nativeEvent.contentOffset.y);
    setCentred(i);
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => commit(i), 140);
  }

  function pick(i: number) {
    setCentred(i);
    commit(i);
    scrollToIndex(i, true);
  }

  return (
    <View style={[styles.wheelColumn, { width, height: WHEEL_ITEM_HEIGHT * WHEEL_VISIBLE_ROWS }]}>
      <ScrollView
        ref={scrollRef}
        style={styles.wheelScroll}
        showsVerticalScrollIndicator={false}
        // A scroll view inside a dialog inside a screen: without this
        // Android can hand the drag to an outer scroller instead.
        nestedScrollEnabled
        snapToInterval={WHEEL_ITEM_HEIGHT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingVertical: WHEEL_ITEM_HEIGHT }}
        onLayout={() => scrollToIndex(committed.current, false)}
        onScroll={handleScroll}
      >
        {data.map((label, i) => (
          <Pressable key={label} onPress={() => pick(i)} style={styles.wheelItem} accessibilityRole="button">
            <Text style={i === centred ? styles.wheelItemActive : styles.wheelItemInactive}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** Segmented filter pill — dark/filled when selected, outlined otherwise. */
function FilterChip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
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
  const [callEscalation, setCallEscalation] = useState(!!reminder.callEscalationEnabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEdit() {
    setTitle(reminder.title);
    setWhen('');
    setCallEscalation(!!reminder.callEscalationEnabled);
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
    if (callEscalation !== !!reminder.callEscalationEnabled) patch.callEscalationEnabled = callEscalation;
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
      <View style={styles.card}>
        <Field label="Title" value={title} onChangeText={setTitle} />
        <Field
          label="Reschedule to (leave blank to keep the current time)"
          value={when}
          onChangeText={setWhen}
          placeholder="tomorrow at 3pm"
        />
        <Text style={styles.editCurrent}>Currently {timeLabel(at)}</Text>
        <View style={styles.escalationRow}>
          <View style={styles.escalationLabelBlock}>
            <Text style={styles.escalationLabel}>Call me if I miss it</Text>
            <Text style={styles.escalationHint}>Rings your phone a minute after, if still unread</Text>
          </View>
          <Switch
            value={callEscalation}
            onValueChange={setCallEscalation}
            trackColor={{ false: colors.surfaceRaised, true: colors.success }}
            thumbColor={colors.surface}
          />
        </View>
        <ErrorNote message={error} />
        <View style={styles.editActions}>
          <Pressable onPress={() => setEditing(false)} style={styles.action} disabled={busy}>
            <Text style={styles.actionText}>Cancel</Text>
          </Pressable>
          <Button title="Save" onPress={save} loading={busy} size="small" />
        </View>
      </View>
    );
  }

  const time = splitTime(at, false);
  const recurrenceSuffix =
    reminder.recurrenceRule && reminder.recurrenceRule !== 'none' ? ` • repeats ${reminder.recurrenceRule}` : '';

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.timeBlock}>
          <Text style={styles.timeMain}>{time.main}</Text>
          {time.meridiem ? <Text style={styles.timeMeridiem}>{time.meridiem}</Text> : null}
        </View>
        {!repeat && done ? (
          <View style={styles.doneBadge}>
            <Text style={styles.doneBadgeText}>✓ Done</Text>
          </View>
        ) : null}
      </View>
      {reminder.callEscalationEnabled ? (
        <View style={styles.callBadge}>
          <Text style={styles.callBadgeText}>📞 Calls if missed</Text>
        </View>
      ) : null}
      <View style={styles.cardBottom}>
        <Text style={styles.cardMeta} numberOfLines={2}>
          {cardDateLabel(at, false)} • {reminder.title} • Reminder{recurrenceSuffix}
        </Text>
        {/* Edit and Delete act on the whole series, so they belong on the
            stored occurrence only — repeating them on every projected date
            would imply a per-occurrence action the backend does not support. */}
        {repeat ? null : (
          <View style={styles.cardActions}>
            {done ? null : (
              <Pressable onPress={() => onComplete(reminder)} style={styles.action}>
                <Text style={styles.actionText}>Done</Text>
              </Pressable>
            )}
            <Pressable onPress={startEdit} style={styles.action}>
              <Text style={styles.actionText}>Edit</Text>
            </Pressable>
            <Pressable onPress={() => onDelete(reminder)} style={styles.action}>
              <Text style={[styles.actionText, styles.actionDanger]}>Delete</Text>
            </Pressable>
          </View>
        )}
      </View>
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
  const time = splitTime(at, allDay);
  const untilSuffix = !allDay && end && end.getTime() !== at.getTime() ? ` • until ${timeLabel(end)}` : '';
  const repeatSuffix = repeat ? ' • repeats' : '';
  const conflictSuffix =
    !repeat && conflicts.length > 0 ? ` • ${conflicts.length} clash${conflicts.length > 1 ? 'es' : ''}` : '';

  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <View style={styles.timeBlock}>
          <Text style={styles.timeMain}>{time.main}</Text>
          {time.meridiem ? <Text style={styles.timeMeridiem}>{time.meridiem}</Text> : null}
        </View>
      </View>
      <View style={styles.cardBottom}>
        <Text style={styles.cardMeta} numberOfLines={2}>
          {cardDateLabel(at, allDay)} • {event.title} • Event{untilSuffix}{repeatSuffix}{conflictSuffix}
        </Text>
      </View>
      {event.description ? (
        <Text style={styles.cardBody} numberOfLines={2}>
          {event.description}
        </Text>
      ) : null}
      {!repeat && conflicts.length > 0 ? (
        <Text style={styles.conflict}>Overlaps: {conflicts.map((c) => c.title).join(', ')}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  pageTitle: { ...type.title, color: colors.text, marginBottom: spacing.sm },
  syncRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  syncStatus: { ...type.small, color: colors.textMuted, flex: 1 },
  syncButton: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  syncButtonPressed: { backgroundColor: colors.border },
  syncButtonText: { ...type.small, fontWeight: '700', color: colors.text },
  filterRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg, flexWrap: 'wrap' },
  chip: {
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.text, borderColor: colors.text },
  chipText: { ...type.small, fontWeight: '600', color: colors.textMuted },
  chipTextActive: { color: colors.textOnDark },
  nextLabel: { ...type.small, color: colors.textMuted, textAlign: 'center', marginBottom: spacing.sm },
  wheelRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.md,
    position: 'relative',
    marginBottom: spacing.md,
  },
  wheelColumn: { overflow: 'hidden' },
  wheelScroll: { flex: 1 },
  wheelItem: { height: WHEEL_ITEM_HEIGHT, alignItems: 'center', justifyContent: 'center' },
  // Roboto at its regular weight, like a clock face — size, not boldness,
  // marks the chosen value.
  wheelItemActive: { fontSize: 30, lineHeight: 36, fontWeight: '400', color: colors.text },
  wheelItemInactive: { fontSize: 18, lineHeight: 24, fontWeight: '400', color: colors.textMuted },
  wheelRule: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.border },
  switchModeLink: { ...type.small, color: colors.blue500, fontWeight: '600', textAlign: 'center', marginTop: spacing.sm },
  escalationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
  },
  escalationLabelBlock: { flex: 1 },
  escalationLabel: { ...type.small, fontWeight: '700', color: colors.text },
  escalationHint: { ...type.small, color: colors.textMuted, marginTop: 2 },
  callBadge: {
    alignSelf: 'flex-start',
    marginBottom: spacing.sm,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  callBadgeText: { ...type.small, fontWeight: '600', color: colors.textMuted },
  /** Floating "new reminder" action — same round-FAB convention used on
   *  Notes, WhatsApp, Calls and Documents, bottom-right above the tab bar. */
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
  card: {
    ...edge,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...shadow.soft,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  timeBlock: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  // The time is set in regular-weight Roboto, the way a clock shows it.
  timeMain: { fontSize: 32, lineHeight: 36, fontWeight: '400', color: colors.text },
  timeMeridiem: { ...type.label, fontWeight: '500', color: colors.textMuted, marginBottom: 5 },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.successSoft,
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
  },
  doneBadgeText: { ...type.small, fontWeight: '700', color: colors.successText },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  cardMeta: { ...type.small, color: colors.textMuted, flex: 1 },
  cardBody: { ...type.small, color: colors.text, marginTop: spacing.xs },
  conflict: { ...type.small, color: colors.warningText, marginTop: spacing.xs },
  cardActions: { flexDirection: 'row', gap: spacing.md },
  editActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  editCurrent: { ...type.small, color: colors.textMuted, marginTop: spacing.xs },
  action: { paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  actionText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
});

import { buzz } from '../../src/lib/buzz';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { Text } from '../../src/components/Text';
import { FontButton } from '../../src/components/CallsMessages';
import { downloadSheetFormat, uploadSheet } from '../../src/lib/excelSend';
import { ApiError } from '../../src/api/client';
import { calendar as calendarApi, reminders as remindersApi } from '../../src/api/endpoints';
import {
  entityId,
  type CalendarEvent,
  type Reminder,
  type RecurrenceRule,
  type ReminderCategory,
} from '../../src/api/types';
import {
  ErrorNote,
  Loading,
  PlusIcon,
  SegmentedToggle,
  useFabBottomOffset,
} from '../../src/components/ui';
import { DatePickerCalendar } from '../../src/components/DatePickerCalendar';
import { CallBackRow, CardNote, Chips, FieldBox, FormCard } from '../../src/components/FormCard';
import { ensureNativeAlarm } from '../../src/lib/nativeAlarm';
import { cardDateLabel, isAllDay, splitTime, timeLabel } from '../../src/lib/datetime';
import { expandEventOccurrences, expandSimpleRecurrence } from '../../src/lib/recurrence';
import { useApi } from '../../src/lib/useApi';
import { useBreakpoint, useContentWidth } from '../../src/lib/useBreakpoint';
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

type Filter = 'all' | 'reminders' | 'bills' | 'events';

/** Labels and square-cornered tag colours for each bill-type category —
 *  "general" gets no badge at all, it's the default, unmarked case. */
const CATEGORY_META: Record<Exclude<ReminderCategory, 'general'>, { label: string; soft: string; text: string }> = {
  emi: { label: 'EMI', soft: colors.warningSoft, text: colors.warningText },
  insurance: { label: 'Insurance', soft: colors.blue100, text: colors.blue500 },
  utility: { label: 'Utility bill', soft: colors.successSoft, text: colors.successText },
};

/** Small square-cornered tag naming a reminder's bill category — matches
 *  this app's "status tags, not soft pill badges" visual language. Renders
 *  nothing for a "general" (or missing/unrecognised) category. */
function CategoryTag({ category }: { category?: ReminderCategory }) {
  if (!category || category === 'general') return null;
  const meta = CATEGORY_META[category];
  if (!meta) return null;
  return (
    <View style={[styles.categoryTag, { backgroundColor: meta.soft }]}>
      <Text style={[styles.categoryTagText, { color: meta.text }]}>{meta.label}</Text>
    </View>
  );
}

/** How far the projected timeline reaches. */
const WINDOW_BACK_DAYS = 1;
const WINDOW_FORWARD_DAYS = 120;

/** Plain outline trash can, for the bulk-delete bar shown during selection —
 *  matches a phone's own alarm-list multi-select affordance. */
function TrashGlyph({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-9 0 1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line x1={10} y1={11} x2={10} y2={17} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Line x1={14} y1={11} x2={14} y2={17} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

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
const WHEEL_ITEM_HEIGHT = 34;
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

/** The same clock time on a chosen day. */
function onDay(day: Date, time: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), time.getHours(), time.getMinutes(), 0, 0);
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

const REPEATS: [string, RecurrenceRule][] = [['Once', 'none'], ['Daily', 'daily'], ['Weekly', 'weekly'], ['Monthly', 'monthly']];
const CATEGORIES: [string, ReminderCategory][] = [['General', 'general'], ['EMI', 'emi'], ['Insurance', 'insurance'], ['Utility bill', 'utility']];

/** A row of choices in the card style, for a value that has a different label. */
function Choices<T extends string>({ options, value, onPick }: { options: [string, T][]; value: T; onPick: (next: T) => void }) {
  return (
    <Chips
      spread
      items={options.map(([label]) => label)}
      selected={options.find(([, v]) => v === value)?.[0]}
      onPick={(label) => onPick(options.find(([l]) => l === label)![1])}
    />
  );
}

export default function Reminders() {
  const contentWidth = useContentWidth();
  const roomy = useBreakpoint() !== 'phone';
  const fabBottomOffset = useFabBottomOffset();
  const data = useApi(
    async () => {
      // Calendar is optional: if it isn't connected or configured, reminders
      // must still load. Hence allSettled rather than all.
      const [remindersRes, eventsRes] = await Promise.allSettled([remindersApi.list(), calendarApi.events()]);
      return {
        reminders: remindersRes.status === 'fulfilled' ? remindersRes.value : [],
        events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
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
  const [newCategory, setNewCategory] = useState<ReminderCategory>('general');
  const [newCall, setNewCall] = useState(true);
  const [pickerHour, setPickerHour] = useState(7); // index into HOURS — 0 = "1"
  const [pickerMinute, setPickerMinute] = useState(0);
  const [pickerMeridiem, setPickerMeridiem] = useState(0); // 0 = AM, 1 = PM
  /** The day picked on the calendar; until then it is today, or tomorrow once the time has passed. */
  const [pickerDay, setPickerDay] = useState<Date | null>(null);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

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

      // One card per reminder, however often it repeats: it shows the next time
      // it is due. A completed or cancelled one is shown as stored.
      const next =
        reminder.status === 'scheduled' && at.getTime() <= now
          ? expandSimpleRecurrence(at, reminder.recurrenceRule ?? 'none', new Date(now), windowEnd).find(
              (date) => date.getTime() > now
            )
          : undefined;
      const date = next ?? at;
      items.push({
        kind: 'reminder',
        id: `r:${entityId(reminder)}:${date.getTime()}`,
        at: date,
        reminder,
        repeat: false,
        allDay: false,
      });
    }

    // A reminder copied into Google Calendar comes back as an event of the same
    // name and time: the reminder's own card is enough.
    const reminderKeys = new Set(
      items.map((i) => (i.kind === 'reminder' ? `${i.reminder.title}|${Math.floor(i.at.getTime() / 60_000)}` : ''))
    );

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
      // A repeating event is one card too: the one running or coming next.
      const date = dates.find((d) => d.getTime() + (durationMs ?? 0) > now) ?? dates[dates.length - 1];
      if (!date || reminderKeys.has(`${event.title}|${Math.floor(date.getTime() / 60_000)}`)) continue;
      items.push({
        kind: 'event',
        id: `e:${entityId(event)}:${date.getTime()}`,
        at: date,
        end: durationMs === null ? null : new Date(date.getTime() + durationMs),
        event,
        repeat: false,
        allDay,
      });
    }

    return items.sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [data.data?.reminders, data.data?.events]);

  // "All" is what is still to come, so it needs to know the time: looked at again
  // every 15 seconds, and a row leaves the list once its time has passed.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const upcoming = useMemo(
    () =>
      timeline.filter((i) => {
        if (i.kind === 'reminder') return i.reminder.status === 'scheduled' && i.at.getTime() > now;
        // An event that is still running stays until it ends.
        // An all-day event with no end lasts the day.
        const until = i.end?.getTime() ?? i.at.getTime() + (i.allDay ? 86_400_000 : 0);
        return until > now;
      }),
    [timeline, now]
  );

  const reminderCount = useMemo(() => timeline.filter((i) => i.kind === 'reminder').length, [timeline]);
  const eventCount = useMemo(() => timeline.filter((i) => i.kind === 'event').length, [timeline]);
  /** EMI / insurance / utility reminders — segregated from everyday ("general") ones. */
  const billCount = useMemo(
    () => timeline.filter((i) => i.kind === 'reminder' && i.reminder.category && i.reminder.category !== 'general').length,
    [timeline]
  );
  const filteredTimeline = useMemo(() => {
    if (filter === 'all') return upcoming;
    if (filter === 'events') return timeline.filter((i) => i.kind === 'event');
    if (filter === 'bills') {
      return timeline.filter(
        (i): i is Extract<TimelineItem, { kind: 'reminder' }> =>
          i.kind === 'reminder' && !!i.reminder.category && i.reminder.category !== 'general'
      );
    }
    return timeline.filter((i) => i.kind === 'reminder');
  }, [timeline, upcoming, filter]);

  /**
   * Long-press multi-select, same as a phone's own alarm list: long-press a
   * row to start, "N selected" + Select all / Cancel up top, a Delete bar
   * at the bottom. Only real (non-projected) reminders are selectable —
   * events are read-only here (synced from Google Calendar, no delete API),
   * and a projected repeat occurrence isn't its own row to delete, same
   * reasoning ReminderRow already uses to hide Edit/Delete on those.
   */
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const selectableIds = useMemo(
    () =>
      filteredTimeline
        .filter((item): item is Extract<TimelineItem, { kind: 'reminder' }> => item.kind === 'reminder' && !item.repeat)
        .map((item) => entityId(item.reminder)),
    [filteredTimeline]
  );

  function startSelecting(id: string) {
    if (!selectionMode) buzz();
    setSelectionMode(true);
    setSelectedIds(new Set([id]));
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function cancelSelection() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  function selectAll() {
    setSelectedIds(new Set(selectableIds));
  }

  async function deleteSelected() {
    if (selectedIds.size === 0) return;
    setBulkDeleting(true);
    try {
      await Promise.all([...selectedIds].map((id) => remindersApi.remove(id)));
      await data.reload({ silent: true });
      cancelSelection();
    } catch (err) {
      notify(err instanceof ApiError ? err.message : 'Could not delete some reminders.');
    } finally {
      setBulkDeleting(false);
    }
  }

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
        // An explicit chip pick (anything but the neutral "General" default)
        // always wins; otherwise fall back to Gemini's own read of the phrase
        // (e.g. "pay the SBI EMI" -> emi).
        category: newCategory !== 'general' ? newCategory : parsed.category ?? 'general',
        rawNaturalText: phrase,
        callEscalationEnabled: newCall,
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
      const nextTime = composeTimeToday(Number(HOURS[pickerHour]), pickerMinute, pickerMeridiem);
      const target = pickerDay ? onDay(pickerDay, nextTime) : nextTime;
      if (target.getTime() <= Date.now()) {
        setFormError('That time has already passed. Choose a later time or day.');
        return;
      }
      const created = await remindersApi.create({
        title: trimmedTitle,
        scheduledAtUtc: target.toISOString(),
        timezone: deviceTimezone(),
        recurrenceRule: newRecurrence,
        category: newCategory,
        callEscalationEnabled: newCall,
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
    setNewCategory('general');
    setNewCall(true);
    setPickerDay(null);
    setText('');
    setNewMode('clock');
    setFormError(null);
    setNewOpen(true);
  }

  const nextTime = composeTimeToday(Number(HOURS[pickerHour]), pickerMinute, pickerMeridiem);
  const pickedTarget = pickerDay ? onDay(pickerDay, nextTime) : nextTime;

  const excelIcons =
    Platform.OS === 'web' ? (
      <View style={styles.excelIcons}>
        <FontButton icon="upload" label="Upload reminders (Excel)" onPress={() => void uploadSheet('reminder')} />
        <FontButton icon="download" label="Download reminder format" onPress={() => void downloadSheetFormat('reminder')} />
      </View>
    ) : null;

  return (
    <View style={styles.root}>
      {/* Centred, and a sibling of the FlatList rather than part of its
          scrolling header, so it stays put while the cards scroll under it.
          Swapped for the selection header (Cancel / Select all / "N
          selected") while a long-press has started multi-select. */}
      {selectionMode ? (
        <View style={[styles.selectionHeader, { maxWidth: contentWidth }]}>
          <View style={styles.selectionHeaderTopRow}>
            <Pressable accessibilityRole="button" onPress={cancelSelection} hitSlop={8}>
              <Text style={styles.selectionHeaderAction}>Cancel</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={selectAll} hitSlop={8}>
              <Text style={styles.selectionHeaderAction}>Select all</Text>
            </Pressable>
          </View>
          <Text style={styles.selectionHeaderCount}>{selectedIds.size} selected</Text>
        </View>
      ) : (
        // Full width, so that on a wide screen the Excel icons reach the
        // window's right corner, as they do on Calls and Contacts, and not
        // just the edge of the centred column.
        <View>
          <View
            style={[
              styles.filterToggleBar,
              Platform.OS === 'web' && !roomy && styles.filterToggleBarNarrow,
              { maxWidth: contentWidth },
            ]}
          >
            <SegmentedToggle
              options={[
                { value: 'all', label: 'All', count: upcoming.length, icon: 'list' },
                { value: 'reminders', label: 'Reminders', count: reminderCount, icon: 'bell' },
                { value: 'bills', label: 'Bills', count: billCount, icon: 'file-invoice-dollar' },
                { value: 'events', label: 'Events', count: eventCount, icon: 'calendar-alt' },
              ]}
              value={filter}
              onChange={setFilter}
            />
            {roomy ? null : excelIcons}
          </View>
          {roomy ? <View style={styles.excelIconsRight}>{excelIcons}</View> : null}
        </View>
      )}
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: fabBottomOffset + 88 }]}
        data={filteredTimeline}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
        }
        ListHeaderComponent={
          /* No title and no calendar-sync line here: connecting and syncing
             Google Calendar live in Settings. */
          <ErrorNote message={data.error ?? data.data?.calendarError ?? null} />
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
              selectionMode={selectionMode}
              selected={selectedIds.has(entityId(item.reminder))}
              onLongPressSelect={() => startSelecting(entityId(item.reminder))}
              onToggleSelect={() => toggleSelected(entityId(item.reminder))}
            />
          ) : (
            <EventRow event={item.event} at={item.at} end={item.end} repeat={item.repeat} allDay={item.allDay} />
          )
        }
      />

      {selectionMode ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete selected reminders"
          disabled={selectedIds.size === 0 || bulkDeleting}
          onPress={() => void deleteSelected()}
          style={({ pressed }) => [
            styles.bulkDeleteBar,
            { paddingBottom: spacing.md + spacing.xs },
            (selectedIds.size === 0 || bulkDeleting) && styles.bulkDeleteBarDisabled,
            pressed && selectedIds.size > 0 && !bulkDeleting && styles.bulkDeleteBarPressed,
          ]}
        >
          <TrashGlyph size={22} color={selectedIds.size === 0 ? colors.textMuted : colors.danger} />
          <Text style={[styles.bulkDeleteLabel, selectedIds.size === 0 && styles.bulkDeleteLabelMuted]}>
            {bulkDeleting ? 'Deleting…' : 'Delete'}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New reminder"
          onPress={openNew}
          style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && styles.fabPressed]}
        >
          <PlusIcon size={22} color={colors.blue500} />
        </Pressable>
      )}

      {/* "Get a call back" starts on, matching the server's default. */}
      <FormCard
        pinned={<CallBackRow value={newCall} onChange={setNewCall} hint="Rings your phone at the reminder time" />}
        compact
        visible={newOpen}
        icon="bell"
        title="New reminder"
        subtitle={
          newMode !== 'clock'
            ? 'Say or type when and what'
            : pickedTarget.getTime() > Date.now()
              ? describeNext(pickedTarget)
              : 'That time has already passed'
        }
        onClose={closeNew}
        onSubmit={newMode === 'clock' ? createFromClock : createFromNaturalText}
        submitLabel={submitting ? 'Adding…' : 'Add reminder'}
        submitIcon="check"
        disabled={submitting}
        error={formError}
        footer={
          <Pressable accessibilityRole="button" onPress={() => setNewMode(newMode === 'clock' ? 'text' : 'clock')}>
            <Text style={styles.switchModeLink}>
              {newMode === 'clock' ? 'Describe it in words instead' : 'Set an exact time instead'}
            </Text>
          </Pressable>
        }
      >
        {newMode === 'clock' ? (
          <>
            <DatePickerCalendar value={pickedTarget} onChange={setPickerDay} />
            <View style={styles.wheelRow}>
              <WheelColumn data={HOURS} index={pickerHour} onChange={setPickerHour} width={64} />
              <WheelColumn data={MINUTES} index={pickerMinute} onChange={setPickerMinute} width={64} />
              <WheelColumn data={MERIDIEMS} index={pickerMeridiem} onChange={setPickerMeridiem} width={64} />
              <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT }]} />
              <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT * 2 }]} />
            </View>
            <Choices options={REPEATS} value={newRecurrence} onPick={setNewRecurrence} />
            <FieldBox label="Reminder name" voice value={newTitle} onChangeText={setNewTitle} placeholder="Call Ramji" />
          </>
        ) : (
          <>
            <FieldBox
              label="Reminder"
              voice
              value={text}
              onChangeText={setText}
              placeholder="Call Ramji tomorrow at 10:30"
              onSubmitEditing={createFromNaturalText}
              returnKeyType="done"
            />
            <CardNote>Category (guessed from your words if you leave this)</CardNote>
          </>
        )}
        <Choices options={CATEGORIES} value={newCategory} onPick={setNewCategory} />
      </FormCard>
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

function ReminderRow({
  reminder,
  at,
  repeat,
  onComplete,
  onDelete,
  onUpdate,
  selectionMode,
  selected,
  onLongPressSelect,
  onToggleSelect,
}: {
  reminder: Reminder;
  at: Date;
  /** True for a projected repeat rather than the stored first occurrence. */
  repeat: boolean;
  onComplete: (r: Reminder) => void;
  onDelete: (r: Reminder) => void;
  onUpdate: (r: Reminder, patch: Partial<Reminder>) => Promise<void>;
  selectionMode?: boolean;
  selected?: boolean;
  onLongPressSelect?: () => void;
  onToggleSelect?: () => void;
}) {
  const done = reminder.status === 'completed';
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(reminder.title);
  const [editRecurrence, setEditRecurrence] = useState<RecurrenceRule>(reminder.recurrenceRule ?? 'none');
  const [editCategory, setEditCategory] = useState<ReminderCategory>(reminder.category ?? 'general');
  const [editCallEscalation, setEditCallEscalation] = useState(!!reminder.callEscalationEnabled);
  const [editHour, setEditHour] = useState(0);
  const [editMinute, setEditMinute] = useState(0);
  const [editMeridiem, setEditMeridiem] = useState(0);
  const [editDay, setEditDay] = useState(at);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Pre-fills the clock wheels from the reminder's own current time, same
   *  12-hour-index convention "New reminder"'s openNew() uses. */
  function startEdit() {
    let hour12 = at.getHours() % 12;
    if (hour12 === 0) hour12 = 12;
    setEditHour(hour12 - 1);
    setEditMinute(at.getMinutes());
    setEditMeridiem(at.getHours() >= 12 ? 1 : 0);
    setEditDay(at);
    setEditTitle(reminder.title);
    setEditRecurrence(reminder.recurrenceRule ?? 'none');
    setEditCategory(reminder.category ?? 'general');
    setEditCallEscalation(!!reminder.callEscalationEnabled);
    setError(null);
    setEditing(true);
  }

  async function save() {
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setError('Give the reminder a name.');
      return;
    }
    // The day from the calendar, the time from the wheels.
    let hour24 = Number(HOURS[editHour]) % 12;
    if (editMeridiem === 1) hour24 += 12;
    const target = new Date(editDay.getFullYear(), editDay.getMonth(), editDay.getDate(), hour24, editMinute, 0, 0);

    const patch: Partial<Reminder> = {};
    if (trimmedTitle !== reminder.title) patch.title = trimmedTitle;
    if (target.getTime() !== at.getTime()) patch.scheduledAtUtc = target.toISOString();
    if (editRecurrence !== (reminder.recurrenceRule ?? 'none')) patch.recurrenceRule = editRecurrence;
    if (editCategory !== (reminder.category ?? 'general')) patch.category = editCategory;
    if (editCallEscalation !== !!reminder.callEscalationEnabled) patch.callEscalationEnabled = editCallEscalation;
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

  // Same card "New reminder" uses, over a dimmed backdrop,
  // clock wheels, Once/Daily/Weekly/Monthly, name, category chips — rather
  // than the card expanding into an inline form; applies to every category
  // (General included), not just bills/EMI/insurance/utility.
  const editDialog = (
    <FormCard
        pinned={<CallBackRow value={editCallEscalation} onChange={setEditCallEscalation} hint="Rings your phone at the reminder time" />}
        compact
      visible={editing}
      icon="edit-2"
      title="Edit reminder"
      subtitle="Change the date, time, repeat or name"
      onClose={() => setEditing(false)}
      onSubmit={save}
      submitLabel={busy ? 'Saving…' : 'Save'}
      submitIcon="check"
      disabled={busy}
      error={error}
    >
      <DatePickerCalendar value={editDay} onChange={setEditDay} />
      <View style={styles.wheelRow}>
        <WheelColumn data={HOURS} index={editHour} onChange={setEditHour} width={64} />
        <WheelColumn data={MINUTES} index={editMinute} onChange={setEditMinute} width={64} />
        <WheelColumn data={MERIDIEMS} index={editMeridiem} onChange={setEditMeridiem} width={64} />
        <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT }]} />
        <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT * 2 }]} />
      </View>
      <Choices options={REPEATS} value={editRecurrence} onPick={setEditRecurrence} />
      <FieldBox label="Reminder name" voice value={editTitle} onChangeText={setEditTitle} placeholder="Call Ramji" />
      <Choices options={CATEGORIES} value={editCategory} onPick={setEditCategory} />
    </FormCard>
  );

  const time = splitTime(at, false);
  const recurrenceSuffix =
    reminder.recurrenceRule && reminder.recurrenceRule !== 'none' ? ` • repeats ${reminder.recurrenceRule}` : '';

  // Projected repeat occurrences aren't their own stored row, so they take
  // no part in selection or editing — same reasoning that already hid
  // their Edit/Delete buttons before those were dropped. A plain View for
  // those, same as before; only the real, selectable occurrence becomes a
  // Pressable, and tapping it opens the inline edit form directly — no
  // separate Edit button any more, selection's own tap-to-toggle takes
  // over only once a long press has started it.
  return (
    <>
      <Pressable
        disabled={repeat}
        delayLongPress={350}
        onLongPress={repeat ? undefined : onLongPressSelect}
        onPress={repeat ? undefined : selectionMode ? onToggleSelect : startEdit}
        style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
      >
        <View style={styles.cardTop}>
          <View style={styles.timeBlock}>
            <Text style={styles.timeMain}>{time.main}</Text>
            {time.meridiem ? <Text style={styles.timeMeridiem}>{time.meridiem}</Text> : null}
          </View>
          {/* The bill-category tag (EMI/Insurance/Utility bill) sits at the
              card's top right, next to the time, rather than in its own row
              underneath — selection's checkbox and the Done badge take that
              same corner and win when they apply. */}
          {!repeat && selectionMode ? (
            <View style={[styles.selectCheckbox, selected && styles.selectCheckboxChecked]}>
              {selected ? <Text style={styles.selectCheckmark}>✓</Text> : null}
            </View>
          ) : !repeat && done ? (
            <View style={styles.doneBadge}>
              <Text style={styles.doneBadgeText}>✓ Done</Text>
            </View>
          ) : (
            <CategoryTag category={reminder.category} />
          )}
        </View>
        {reminder.callEscalationEnabled ? (
          <View style={styles.badgeRow}>
            <View style={styles.callBadge}>
              <Text style={styles.callBadgeText}>📞 Calls you</Text>
            </View>
          </View>
        ) : null}
        <View style={styles.cardBottom}>
          <Text style={styles.cardMeta} numberOfLines={2}>
            {cardDateLabel(at, false)} • {reminder.title} • Reminder{recurrenceSuffix}
          </Text>
        </View>
      </Pressable>
      {editDialog}
    </>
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
    <View style={[styles.card, styles.eventCard]}>
      {/* An all-day event has no clock time of its own, so the big time
          block ("All day") is skipped — the date line below already says
          which day it falls on. Event rows get a solid green card
          background with white text throughout, so they read apart from
          reminders and bills at a glance in this shared timeline. */}
      {allDay ? null : (
        <View style={styles.cardTop}>
          <View style={styles.timeBlock}>
            <Text style={[styles.timeMain, styles.eventTint]}>{time.main}</Text>
            {time.meridiem ? <Text style={[styles.timeMeridiem, styles.eventTint]}>{time.meridiem}</Text> : null}
          </View>
        </View>
      )}
      <View style={styles.cardBottom}>
        <Text style={[styles.cardMeta, styles.eventTint]} numberOfLines={2}>
          {cardDateLabel(at, allDay)} • {event.title} • Event{untilSuffix}{repeatSuffix}{conflictSuffix}
        </Text>
      </View>
      {event.description ? (
        <Text style={[styles.cardBody, styles.eventTint]} numberOfLines={2}>
          {event.description}
        </Text>
      ) : null}
      {!repeat && conflicts.length > 0 ? (
        <Text style={[styles.conflict, styles.eventTint]}>Overlaps: {conflicts.map((c) => c.title).join(', ')}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  filterRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg, flexWrap: 'wrap' },
  /** Web: the upload and download icons, at the right top. */
  excelIcons: { flexDirection: 'row', gap: spacing.sm },
  // On a wide screen they sit in the right corner without moving the centred toggle.
  excelIconsRight: { position: 'absolute', right: spacing.sm, top: spacing.sm, bottom: spacing.md, justifyContent: 'center' },
  filterToggleBarNarrow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.sm },
  filterToggleBar: {
    alignItems: 'center',
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: colors.page,
  },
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
  wheelItemActive: { fontSize: 23, lineHeight: 28, fontWeight: '400', color: colors.text },
  wheelItemInactive: { fontSize: 15, lineHeight: 20, fontWeight: '400', color: colors.textMuted },
  wheelRule: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.border },
  switchModeLink: { ...type.small, color: colors.blue500, fontWeight: '600', textAlign: 'center' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  callBadge: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
  },
  callBadgeText: { ...type.small, fontWeight: '600', color: colors.textMuted },
  /** Square-cornered status tag for a reminder's bill category — this app's
   *  tag style, not a soft pill (see theme.ts's own note on that). */
  categoryTag: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
  },
  categoryTagText: { ...type.small, fontWeight: '700' },
  /** Floating "new reminder" action — same round-FAB convention used on
   *  Notes, WhatsApp, Calls and Documents, bottom-right above the tab bar. */
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  fabPressed: { backgroundColor: colors.blue200 },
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
  // EventRow only — solid green card background (colors.success, the same
  // green used for the synced-event pill on the Events tab) with white text
  // throughout, so an event card is unmistakable at a glance.
  eventCard: { backgroundColor: colors.success, borderColor: colors.success },
  eventTint: { color: colors.textOnDark },
  cardBody: { ...type.small, color: colors.text, marginTop: spacing.xs },
  conflict: { ...type.small, color: colors.warningText, marginTop: spacing.xs },
  cardActions: { flexDirection: 'row', gap: spacing.md },
  editActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  editCurrent: { ...type.small, color: colors.textMuted, marginTop: spacing.xs },
  action: { paddingVertical: spacing.xs, paddingHorizontal: spacing.xs },
  actionText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
  cardPressed: { backgroundColor: colors.surfaceAlt },
  /** The "Cancel / Select all" + "N selected" header shown instead of the
   *  filter toggle while a long-press has started multi-select — same slot,
   *  same width, so nothing else on the screen shifts around it. */
  selectionHeader: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: colors.page,
  },
  selectionHeaderTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  selectionHeaderAction: { ...type.body, fontSize: 16, fontWeight: '600', color: colors.danger },
  selectionHeaderCount: { ...type.h2, fontSize: 24, fontWeight: '700', color: colors.text, marginTop: spacing.md },
  /** A plain square that fills red with a check mark once selected — same
   *  shape a phone's own multi-select list uses, sat where the "Done"
   *  badge normally shows. */
  selectCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectCheckboxChecked: { backgroundColor: colors.danger, borderColor: colors.danger },
  selectCheckmark: { fontSize: 15, lineHeight: 17, fontWeight: '700', color: colors.textOnDark },
  /** Replaces the FAB while selecting — a full-width bar instead of a round
   *  button, the same spot a phone's own alarm list puts its Delete action
   *  during multi-select. */
  bulkDeleteBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  bulkDeleteBarPressed: { backgroundColor: colors.surfaceAlt },
  bulkDeleteBarDisabled: { opacity: 0.6 },
  bulkDeleteLabel: { ...type.body, fontSize: 15, fontWeight: '600', color: colors.danger },
  bulkDeleteLabelMuted: { color: colors.textMuted },
});

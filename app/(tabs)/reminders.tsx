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
  Switch,
  View,
} from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import Swipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Text } from '../../src/components/Text';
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
  Button,
  Dialog,
  ErrorNote,
  Field,
  Loading,
  PlusIcon,
  SegmentedToggle,
  useFabBottomOffset,
} from '../../src/components/ui';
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

/**
 * The green "Done" panel's own rendered width (styles.swipeDone.width) —
 * shared with SWIPE_TRIGGER_DISTANCE below so the two can never drift apart
 * again (see that constant's comment for why they must stay linked).
 */
const SWIPE_DONE_PANEL_WIDTH = 104;

/**
 * Swipeable's `overshootLeft={false}` caps how far the panel can ever look
 * open at the panel's own rendered width (SWIPE_DONE_PANEL_WIDTH) — no
 * matter how much further the real drag continues, the panel stops moving
 * once it's fully revealed. But `leftThreshold` below is compared against
 * the gesture's RAW, uncapped drag distance, not the visual one — so a
 * previous version of this constant (20% of the window's width) was fine on
 * a narrow phone screen, where 20% comes out smaller than the panel, but on
 * a wide desktop/web browser window, 20% of the window (e.g. ~256px on a
 * 1280px-wide window) is well past where the panel caps out (104px): the
 * panel looks fully revealed, the natural thing to do is let go right then,
 * and that release lands short of the real threshold — so it silently
 * snaps back without ever completing. Tying this to the panel's own width
 * instead means "looks fully open" and "will complete on release" are
 * always the same point, on any screen size.
 */
const SWIPE_TRIGGER_DISTANCE = Math.round(SWIPE_DONE_PANEL_WIDTH * 0.6);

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

/** White tick-in-a-circle, for the "swipe to mark done" panel — a filled
 *  circle (so it reads clearly against the green background) with a check
 *  stroked in the same green, matching the done-badge's "✓" meaning. */
function CheckCircleGlyph({ size = 28 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={12} r={10} fill={colors.textOnDark} />
      <Path
        d="M7.5 12.5l3 3 6-6.5"
        fill="none"
        stroke={colors.success}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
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
  const [pickerHour, setPickerHour] = useState(7); // index into HOURS — 0 = "1"
  const [pickerMinute, setPickerMinute] = useState(0);
  const [pickerMeridiem, setPickerMeridiem] = useState(0); // 0 = AM, 1 = PM
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  /** Editing a reminder pops up the same clock-dialog "New reminder" uses,
   *  pre-filled, rather than an inline form on the card — see startEdit and
   *  the Dialog further down. */
  const [editingReminder, setEditingReminder] = useState<Reminder | null>(null);
  const [editMode, setEditMode] = useState<'clock' | 'text'>('clock');
  const [editTitle, setEditTitle] = useState('');
  const [editRecurrence, setEditRecurrence] = useState<RecurrenceRule>('none');
  const [editCategory, setEditCategory] = useState<ReminderCategory>('general');
  const [editCallEscalation, setEditCallEscalation] = useState(false);
  const [editPickerHour, setEditPickerHour] = useState(0);
  const [editPickerMinute, setEditPickerMinute] = useState(0);
  const [editPickerMeridiem, setEditPickerMeridiem] = useState(0);
  const [editText, setEditText] = useState('');
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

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
  /** EMI / insurance / utility reminders — segregated from everyday ("general") ones. */
  const billCount = useMemo(
    () => timeline.filter((i) => i.kind === 'reminder' && i.reminder.category && i.reminder.category !== 'general').length,
    [timeline]
  );
  const filteredTimeline = useMemo(() => {
    if (filter === 'all') return timeline;
    if (filter === 'events') return timeline.filter((i) => i.kind === 'event');
    if (filter === 'bills') {
      return timeline.filter(
        (i): i is Extract<TimelineItem, { kind: 'reminder' }> =>
          i.kind === 'reminder' && !!i.reminder.category && i.reminder.category !== 'general'
      );
    }
    return timeline.filter((i) => i.kind === 'reminder');
  }, [timeline, filter]);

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
        category: newCategory,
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

  /** Lets the edit dialog below save without knowing about data.reload. */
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
    setText('');
    setNewMode('clock');
    setFormError(null);
    setNewOpen(true);
  }

  /** Opens the edit dialog, wheels pre-set to the reminder's own time — the
   *  hour/minute/meridiem indices the wheel needs, not a Date. */
  function startEdit(reminder: Reminder) {
    const at = new Date(reminder.scheduledAtUtc);
    if (!Number.isNaN(at.getTime())) {
      let hour12 = at.getHours() % 12;
      if (hour12 === 0) hour12 = 12;
      setEditPickerHour(hour12 - 1);
      setEditPickerMinute(at.getMinutes());
      setEditPickerMeridiem(at.getHours() >= 12 ? 1 : 0);
    }
    setEditTitle(reminder.title);
    setEditRecurrence((reminder.recurrenceRule as RecurrenceRule) ?? 'none');
    setEditCategory(reminder.category ?? 'general');
    setEditCallEscalation(!!reminder.callEscalationEnabled);
    setEditText('');
    setEditMode('clock');
    setEditError(null);
    setEditingReminder(reminder);
  }

  function closeEdit() {
    setEditingReminder(null);
    setEditError(null);
  }

  /** Keeps the reminder's own calendar date and only applies the wheel's
   *  hour/minute to it — unlike composeTimeToday (for a brand-new reminder,
   *  always "today or tomorrow"), editing one already due next month must
   *  not silently snap it back to tomorrow just because its clock face
   *  reopened on today's wheel. */
  function composeEditedTime(original: Date, hour12: number, minute: number, meridiemIndex: number): Date {
    let hour24 = hour12 % 12;
    if (meridiemIndex === 1) hour24 += 12;
    return new Date(original.getFullYear(), original.getMonth(), original.getDate(), hour24, minute, 0, 0);
  }

  async function saveEditFromClock() {
    if (!editingReminder) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setEditError('Give the reminder a name.');
      return;
    }
    const original = new Date(editingReminder.scheduledAtUtc);
    const base = Number.isNaN(original.getTime()) ? new Date() : original;
    const target = composeEditedTime(base, Number(HOURS[editPickerHour]), editPickerMinute, editPickerMeridiem);

    const patch: Partial<Reminder> = {};
    if (trimmedTitle !== editingReminder.title) patch.title = trimmedTitle;
    if (target.getTime() !== base.getTime()) patch.scheduledAtUtc = target.toISOString();
    if (editRecurrence !== (editingReminder.recurrenceRule ?? 'none')) patch.recurrenceRule = editRecurrence;
    if (editCategory !== (editingReminder.category ?? 'general')) patch.category = editCategory;
    if (editCallEscalation !== !!editingReminder.callEscalationEnabled) patch.callEscalationEnabled = editCallEscalation;

    if (Object.keys(patch).length === 0) {
      closeEdit();
      return;
    }
    setEditError(null);
    setEditSubmitting(true);
    try {
      await update(editingReminder, patch);
      closeEdit();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Could not save the change.');
    } finally {
      setEditSubmitting(false);
    }
  }

  async function saveEditFromText() {
    if (!editingReminder) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setEditError('Give the reminder a name.');
      return;
    }
    const patch: Partial<Reminder> = {};
    if (trimmedTitle !== editingReminder.title) patch.title = trimmedTitle;
    if (editText.trim()) {
      const parsed = parseLocalDateTime(editText.trim());
      if (!parsed) {
        setEditError('Could not work out that time. Try something like "tomorrow at 3pm".');
        return;
      }
      patch.scheduledAtUtc = parsed.date.toISOString();
      if (parsed.recurrence !== 'none') patch.recurrenceRule = parsed.recurrence;
    }
    if (editCategory !== (editingReminder.category ?? 'general')) patch.category = editCategory;
    if (editCallEscalation !== !!editingReminder.callEscalationEnabled) patch.callEscalationEnabled = editCallEscalation;

    if (Object.keys(patch).length === 0) {
      closeEdit();
      return;
    }
    setEditError(null);
    setEditSubmitting(true);
    try {
      await update(editingReminder, patch);
      closeEdit();
    } catch (err) {
      setEditError(err instanceof ApiError ? err.message : 'Could not save the change.');
    } finally {
      setEditSubmitting(false);
    }
  }

  const pickedTarget = composeTimeToday(Number(HOURS[pickerHour]), pickerMinute, pickerMeridiem);
  const editBase = editingReminder ? new Date(editingReminder.scheduledAtUtc) : null;
  const editPickedTarget = composeEditedTime(
    editBase && !Number.isNaN(editBase.getTime()) ? editBase : new Date(),
    Number(HOURS[editPickerHour]),
    editPickerMinute,
    editPickerMeridiem
  );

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
        <View style={[styles.filterToggleBar, { maxWidth: contentWidth }]}>
          <SegmentedToggle
            options={[
              { value: 'all', label: `All (${reminderCount + eventCount})` },
              { value: 'reminders', label: `Reminders (${reminderCount})` },
              { value: 'bills', label: `Bills (${billCount})` },
              { value: 'events', label: `Events (${eventCount})` },
            ]}
            value={filter}
            onChange={setFilter}
          />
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
              onEdit={startEdit}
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
            <Text style={styles.categoryLabel}>Category</Text>
            <View style={styles.filterRow}>
              <FilterChip label="General" active={newCategory === 'general'} onPress={() => setNewCategory('general')} />
              <FilterChip label="EMI" active={newCategory === 'emi'} onPress={() => setNewCategory('emi')} />
              <FilterChip label="Insurance" active={newCategory === 'insurance'} onPress={() => setNewCategory('insurance')} />
              <FilterChip label="Utility bill" active={newCategory === 'utility'} onPress={() => setNewCategory('utility')} />
            </View>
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
            <Text style={styles.categoryLabel}>Category (guessed from your words if you leave this)</Text>
            <View style={styles.filterRow}>
              <FilterChip label="General" active={newCategory === 'general'} onPress={() => setNewCategory('general')} />
              <FilterChip label="EMI" active={newCategory === 'emi'} onPress={() => setNewCategory('emi')} />
              <FilterChip label="Insurance" active={newCategory === 'insurance'} onPress={() => setNewCategory('insurance')} />
              <FilterChip label="Utility bill" active={newCategory === 'utility'} onPress={() => setNewCategory('utility')} />
            </View>
            <Pressable onPress={() => setNewMode('clock')}>
              <Text style={styles.switchModeLink}>Set an exact time instead</Text>
            </Pressable>
          </>
        )}
      </Dialog>

      {/* Tapping a reminder's card opens this — same clock dialog as "New
          reminder" above, pre-filled, rather than an inline form on the
          card. The one addition New reminder doesn't need: "Call me if I
          miss it", since that only makes sense once a reminder exists. */}
      <Dialog
        visible={!!editingReminder}
        onClose={closeEdit}
        title="Edit reminder"
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={closeEdit} />
            <Button
              title={editSubmitting ? 'Saving…' : 'Save'}
              size="small"
              onPress={editMode === 'clock' ? saveEditFromClock : saveEditFromText}
              disabled={editSubmitting}
            />
          </>
        }
      >
        <ErrorNote message={editError} />
        {editMode === 'clock' ? (
          <>
            <Text style={styles.nextLabel}>{describeNext(editPickedTarget)}</Text>
            <View style={styles.wheelRow}>
              <WheelColumn data={HOURS} index={editPickerHour} onChange={setEditPickerHour} width={64} />
              <WheelColumn data={MINUTES} index={editPickerMinute} onChange={setEditPickerMinute} width={64} />
              <WheelColumn data={MERIDIEMS} index={editPickerMeridiem} onChange={setEditPickerMeridiem} width={64} />
              <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT }]} />
              <View pointerEvents="none" style={[styles.wheelRule, { top: WHEEL_ITEM_HEIGHT * 2 }]} />
            </View>
            <View style={styles.filterRow}>
              <FilterChip label="Once" active={editRecurrence === 'none'} onPress={() => setEditRecurrence('none')} />
              <FilterChip label="Daily" active={editRecurrence === 'daily'} onPress={() => setEditRecurrence('daily')} />
              <FilterChip
                label="Weekly"
                active={editRecurrence === 'weekly'}
                onPress={() => setEditRecurrence('weekly')}
              />
              <FilterChip
                label="Monthly"
                active={editRecurrence === 'monthly'}
                onPress={() => setEditRecurrence('monthly')}
              />
            </View>
            <Field label="Reminder name" value={editTitle} onChangeText={setEditTitle} placeholder="Call Ramji" />
            <Text style={styles.categoryLabel}>Category</Text>
            <View style={styles.filterRow}>
              <FilterChip label="General" active={editCategory === 'general'} onPress={() => setEditCategory('general')} />
              <FilterChip label="EMI" active={editCategory === 'emi'} onPress={() => setEditCategory('emi')} />
              <FilterChip
                label="Insurance"
                active={editCategory === 'insurance'}
                onPress={() => setEditCategory('insurance')}
              />
              <FilterChip
                label="Utility bill"
                active={editCategory === 'utility'}
                onPress={() => setEditCategory('utility')}
              />
            </View>
            <View style={styles.escalationRow}>
              <View style={styles.escalationLabelBlock}>
                <Text style={styles.escalationLabel}>Call me if I miss it</Text>
                <Text style={styles.escalationHint}>Rings your phone a minute after, if still unread</Text>
              </View>
              <Switch
                value={editCallEscalation}
                onValueChange={setEditCallEscalation}
                trackColor={{ false: colors.surfaceRaised, true: colors.success }}
                thumbColor={colors.surface}
              />
            </View>
            <Pressable onPress={() => setEditMode('text')}>
              <Text style={styles.switchModeLink}>Describe it in words instead</Text>
            </Pressable>
          </>
        ) : (
          <>
            <Field
              label="Reminder"
              value={editTitle}
              onChangeText={setEditTitle}
              placeholder="Call Ramji"
            />
            <Field
              label="Reschedule to (leave blank to keep the current time)"
              value={editText}
              onChangeText={setEditText}
              placeholder="tomorrow at 3pm"
              onSubmitEditing={saveEditFromText}
              returnKeyType="done"
            />
            <Text style={styles.categoryLabel}>Category</Text>
            <View style={styles.filterRow}>
              <FilterChip label="General" active={editCategory === 'general'} onPress={() => setEditCategory('general')} />
              <FilterChip label="EMI" active={editCategory === 'emi'} onPress={() => setEditCategory('emi')} />
              <FilterChip
                label="Insurance"
                active={editCategory === 'insurance'}
                onPress={() => setEditCategory('insurance')}
              />
              <FilterChip
                label="Utility bill"
                active={editCategory === 'utility'}
                onPress={() => setEditCategory('utility')}
              />
            </View>
            <View style={styles.escalationRow}>
              <View style={styles.escalationLabelBlock}>
                <Text style={styles.escalationLabel}>Call me if I miss it</Text>
                <Text style={styles.escalationHint}>Rings your phone a minute after, if still unread</Text>
              </View>
              <Switch
                value={editCallEscalation}
                onValueChange={setEditCallEscalation}
                trackColor={{ false: colors.surfaceRaised, true: colors.success }}
                thumbColor={colors.surface}
              />
            </View>
            <Pressable onPress={() => setEditMode('clock')}>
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
  onEdit,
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
  onEdit: (r: Reminder) => void;
  selectionMode?: boolean;
  selected?: boolean;
  onLongPressSelect?: () => void;
  onToggleSelect?: () => void;
}) {
  const done = reminder.status === 'completed';

  const time = splitTime(at, false);
  const recurrenceSuffix =
    reminder.recurrenceRule && reminder.recurrenceRule !== 'none' ? ` • repeats ${reminder.recurrenceRule}` : '';

  // No separate Done/Edit/Delete buttons any more: tapping the card opens
  // the same clock dialog "New reminder" uses (pre-filled, see startEdit
  // up in Reminders), swiping it right (revealing the green panel below)
  // marks it done, and a long press starts the existing multi-select-and-
  // delete flow — all three only apply to a real, stored occurrence, never
  // a projected repeat or while already selecting (selection's own
  // tap-to-toggle takes over then).
  const actionable = !repeat && !selectionMode;

  const card = (
    <Pressable
      disabled={repeat}
      delayLongPress={350}
      onLongPress={repeat ? undefined : onLongPressSelect}
      onPress={repeat ? undefined : selectionMode ? onToggleSelect : () => onEdit(reminder)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardTop}>
        <View style={styles.timeBlock}>
          <Text style={styles.timeMain}>{time.main}</Text>
          {time.meridiem ? <Text style={styles.timeMeridiem}>{time.meridiem}</Text> : null}
        </View>
        <View style={styles.cardTopRight}>
          {!repeat ? <CategoryTag category={reminder.category} /> : null}
          {!repeat && done && !selectionMode ? (
            <View style={styles.doneBadge}>
              <Text style={styles.doneBadgeText}>✓ Done</Text>
            </View>
          ) : null}
          {!repeat && selectionMode ? (
            <View style={[styles.selectCheckbox, selected && styles.selectCheckboxChecked]}>
              {selected ? <Text style={styles.selectCheckmark}>✓</Text> : null}
            </View>
          ) : null}
        </View>
      </View>
      {reminder.callEscalationEnabled ? (
        <View style={styles.badgeRow}>
          <View style={styles.callBadge}>
            <Text style={styles.callBadgeText}>📞 Calls if missed</Text>
          </View>
        </View>
      ) : null}
      <View style={styles.cardBottom}>
        <Text style={styles.cardMeta} numberOfLines={2}>
          {cardDateLabel(at, false)} • {reminder.title} • Reminder{recurrenceSuffix}
        </Text>
      </View>
    </Pressable>
  );

  if (!actionable || done) return card;

  return (
    <Swipeable
      // friction scales up the RAW drag distance needed to reach a given
      // leftThreshold (1 = "exactly follows your finger", 2 = "needs twice
      // the physical travel") — it was 2 here, which silently required
      // ~2x SWIPE_TRIGGER_DISTANCE of actual finger movement to release-
      // trigger the completion below, well past where the panel's own
      // (fixed, clamped) width made the swipe already look fully revealed.
      // That gap is exactly why swiping used to look like it worked (green
      // panel shows) but never actually completed the reminder: letting go
      // once the panel looked "done" released short of the real threshold.
      friction={1}
      leftThreshold={SWIPE_TRIGGER_DISTANCE}
      overshootLeft={false}
      renderLeftActions={(progress) => <SwipeDoneAction progress={progress} onPress={() => onComplete(reminder)} />}
      // onSwipeableOpen only fires once the open spring animation finishes
      // (library internals: it's dispatched from withSpring's isFinished
      // callback, scheduled onto the JS runtime from there) — on web, where
      // Reanimated's spring driver runs on the same JS thread and timing is
      // less predictable, that completion callback can simply never fire,
      // which is exactly what silently swallowed every web swipe-to-complete
      // even after the friction fix above. onSwipeableWillOpen instead fires
      // synchronously inside the pan gesture's own release handler, the
      // instant the threshold is crossed — before any animation plays, on
      // every platform — so it can't be dropped by a flaky web animation
      // callback, and completing the instant you cross 20% is also exactly
      // the feel asked for, rather than waiting on the open animation.
      //
      // SwipeDoneAction's own onPress below is the real belt-and-suspenders
      // fix: the exact same onComplete(reminder) call a plain "Done" button
      // used to make (and which the person confirms always persisted
      // correctly) — wired directly to a tap on the revealed green panel.
      // That makes completion work even if some *other*, still-undiscovered
      // gesture-library quirk ever keeps onSwipeableWillOpen itself from
      // firing on a given platform: the swipe still reveals the panel via
      // the same shared `progress` value either way, and tapping it finishes
      // the job the same way the old Done button did.
      onSwipeableWillOpen={(direction) => {
        if (direction === 'left') onComplete(reminder);
      }}
    >
      {card}
    </Swipeable>
  );
}

/** The green "mark as done" panel revealed by swiping a reminder card to the
 *  right. The swipe itself completes the reminder as soon as it passes its
 *  threshold (onSwipeableWillOpen above); `onPress` is a second, independent
 *  path to the same result — tapping the revealed panel calls it directly,
 *  the same way the reminders list's old plain "Done" button used to, so
 *  completing never depends solely on the swipe gesture's own release event.
 *
 *  Its width here is a FIXED dp (styles.swipeDone), not flex:1 — flex:1
 *  left the panel's natural width equal to the whole card's, which is what
 *  made Swipeable treat "open" as a near-edge-to-edge drag regardless of
 *  leftThreshold. A fixed width gives it a real, small natural size, so a
 *  short ~20%-of-screen flick is enough to snap it open and fire. */
function SwipeDoneAction({ progress, onPress }: { progress: SharedValue<number>; onPress: () => void }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [0, 1], 'clamp') }));
  return (
    <Animated.View style={[styles.swipeDone, style]}>
      <Pressable onPress={onPress} style={styles.swipeDoneHit} hitSlop={8}>
        <CheckCircleGlyph size={26} />
        <Text style={styles.swipeDoneText}>Done</Text>
      </Pressable>
    </Animated.View>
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
      {/* An all-day event has no clock time of its own, so the big time
          block ("All day") is skipped — the date line below already says
          which day it falls on. */}
      {allDay ? null : (
        <View style={styles.cardTop}>
          <View style={styles.timeBlock}>
            <Text style={styles.timeMain}>{time.main}</Text>
            {time.meridiem ? <Text style={styles.timeMeridiem}>{time.meridiem}</Text> : null}
          </View>
        </View>
      )}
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
  filterRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.lg, flexWrap: 'wrap' },
  filterToggleBar: {
    alignItems: 'center',
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: colors.page,
  },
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
  categoryLabel: { ...type.small, fontWeight: '700', color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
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
  /** The category tag (EMI/Insurance/Utility bill) plus whatever status
   *  indicator applies (done check or select circle) — top-right, next to
   *  the time, instead of its own row further down the card. */
  cardTopRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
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
  cardPressed: { backgroundColor: colors.surfaceAlt },
  /** The green "swipe right to mark done" panel revealed behind a reminder
   *  card — square-cornered to match this app's status-tag style, filling
   *  the full height of the row it sits behind. A FIXED width (not flex:1 —
   *  see SwipeDoneAction's comment) so a short flick is enough to open it. */
  swipeDone: {
    width: SWIPE_DONE_PANEL_WIDTH,
    backgroundColor: colors.success,
    borderRadius: radius.lg,
    marginBottom: spacing.md,
    overflow: 'hidden',
  },
  /** Fills the panel above so the whole revealed area is one tap target,
   *  not just the icon/label — see SwipeDoneAction's onPress. */
  swipeDoneHit: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 2 },
  swipeDoneText: { ...type.small, fontWeight: '700', color: colors.textOnDark },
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

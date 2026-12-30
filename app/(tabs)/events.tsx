import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { ApiError } from '../../src/api/client';
import { connectGoogleCalendar } from '../../src/auth/useGoogleCalendarConnect';
import { calendar as calendarApi } from '../../src/api/endpoints';
import { entityId, type CalendarConnection, type CalendarEvent } from '../../src/api/types';
import { Button, ErrorNote, Field, Loading, PlusIcon, useFabBottomOffset } from '../../src/components/ui';
import { DatePickerCalendar } from '../../src/components/DatePickerCalendar';
import { CallBackRow, Chips, FieldBox, FormCard } from '../../src/components/FormCard';
import { MonthBanner } from '../../src/components/MonthBanner';
import {
  addDays,
  describeWhen,
  isAllDay,
  mondayOf,
  startOfDay,
  timeLabel,
  weekRangeLabel,
  weekdayAbbrev,
} from '../../src/lib/datetime';
import { expandEventOccurrences } from '../../src/lib/recurrence';
import { parseLocalDateTime } from '../../src/lib/timeParse';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

/** One-tap times on the New event card, all understood by parseLocalDateTime. */
const WHEN_CHOICES = ['Today', 'Tomorrow', 'Tomorrow at 10am', 'Tomorrow at 3pm'];

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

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

/** Local calendar-day the occurrence is read as — UTC day for an all-day
 *  entry (so it stays on the date its organiser picked), local day otherwise. */
function dayBucketDate(occ: Occurrence): Date {
  if (occ.allDay) return new Date(occ.at.getUTCFullYear(), occ.at.getUTCMonth(), occ.at.getUTCDate());
  return startOfDay(occ.at);
}

function dayBucketKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

type AgendaRow =
  | { kind: 'month'; key: string; date: Date }
  | { kind: 'week'; key: string; weekStart: Date }
  | { kind: 'day'; key: string; date: Date; occurrences: Occurrence[] };

/**
 * Lays occurrences into a day-by-day agenda: every Mon–Sun week gets its own
 * range divider (even an empty one), a month banner appears the moment the
 * day-by-day walk crosses into a new month (which can land mid-week), and
 * only days that actually have something scheduled get their own row.
 */
function buildAgendaRows(occurrences: Occurrence[], windowStart: Date, windowEnd: Date): AgendaRow[] {
  const byDay = new Map<string, Occurrence[]>();
  for (const occ of occurrences) {
    const key = dayBucketKey(dayBucketDate(occ));
    const list = byDay.get(key);
    if (list) list.push(occ);
    else byDay.set(key, [occ]);
  }

  const rows: AgendaRow[] = [];
  let currentMonthKey = '';
  let cursor = mondayOf(windowStart);
  const end = startOfDay(windowEnd);

  while (cursor.getTime() <= end.getTime()) {
    const weekStart = cursor;
    rows.push({ kind: 'week', key: `week-${weekStart.getTime()}`, weekStart });

    for (let i = 0; i < 7; i++) {
      const day = addDays(weekStart, i);
      if (day.getTime() > end.getTime()) break;

      const monthKey = `${day.getFullYear()}-${day.getMonth()}`;
      if (monthKey !== currentMonthKey) {
        currentMonthKey = monthKey;
        rows.push({ kind: 'month', key: `month-${monthKey}`, date: day });
      }

      const dayOccurrences = byDay.get(dayBucketKey(day));
      if (dayOccurrences?.length) {
        rows.push({ kind: 'day', key: `day-${day.getTime()}`, date: day, occurrences: dayOccurrences });
      }
    }

    cursor = addDays(weekStart, 7);
  }

  return rows;
}

export default function Events() {
  const contentWidth = useContentWidth();
  const fabBottomOffset = useFabBottomOffset();
  const data = useApi(
    async () => {
      const [eventsRes, connectionsRes] = await Promise.allSettled([
        calendarApi.events(),
        calendarApi.connections(),
      ]);
      // Which flag gates "connect" depends on which flow this platform
      // actually uses (see useGoogleCalendarConnect): native goes through
      // GOOGLE_SIGNIN_WEB_CLIENT_*, web through the separate GOOGLE_OAUTH_*
      // client — same split settings.tsx's Google Calendar card already uses.
      const flagKey = Platform.OS === 'web' ? 'googleOAuthConfigured' : 'googleSigninConfigured';
      return {
        events: eventsRes.status === 'fulfilled' ? eventsRes.value : [],
        eventsFailed: eventsRes.status === 'rejected',
        googleConfigured: connectionsRes.status === 'fulfilled' ? connectionsRes.value[flagKey] : false,
        connections:
          connectionsRes.status === 'fulfilled' ? (connectionsRes.value.connections ?? []) : [],
      };
    },
    []
  );

  const [showPast, setShowPast] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  // On web, connecting Google Calendar opens Google's consent screen in a
  // small popup window (see useGoogleCalendarConnect.web.ts), and the
  // backend's OAuth callback finishes with a full-page redirect back to
  // this same /events route — but inside that popup, with
  // ?calendar=connected or ?calendar=error&message=... on the URL — since
  // there's no native picker to return control to this screen directly.
  // When this tab IS that popup, its job is done the moment it lands back
  // here, so it closes itself instead of sitting open as a second, tiny
  // Events tab; connectGoogleCalendar() is the one watching for popup.closed
  // and reporting the result back in the real tab. Otherwise (a plain
  // full-tab redirect, e.g. popups blocked), show the note here as before.
  // Either way, clean the URL so a refresh doesn't replay the same note.
  //
  // "Is this the popup" is read off the URL's own `popup=1` param, not off
  // window.opener or window.name — both of those get permanently severed
  // partway through this exact flow, because Google's consent page sets a
  // Cross-Origin-Opener-Policy header that cuts the window-to-popup link
  // the moment it navigates there (see useGoogleCalendarConnect.web.ts for
  // the full account). `popup=1` survives instead because it's carried
  // inside Google's own `state` parameter, which it's required to echo
  // back untouched — the backend decodes that and appends `&popup=1` to
  // this same redirect (see calendar.controller.js's googleCallback).
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const result = params.get('calendar');
    if (!result) return;
    const isPopup = params.get('popup') === '1';
    if (!isPopup) {
      if (result === 'connected') {
        setNote('Google Calendar connected');
        data.reload({ silent: true });
      } else if (result === 'error') {
        setNote(params.get('message') || 'Could not connect Google Calendar.');
      }
    }
    window.history.replaceState(null, '', window.location.pathname);
    if (isPopup) window.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [newWhen, setNewWhen] = useState('');
  const [newCall, setNewCall] = useState(true);
  const [newError, setNewError] = useState<string | null>(null);
  const [newBusy, setNewBusy] = useState(false);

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

  const agendaRows = useMemo(() => {
    if (!upcoming.length) return [];
    const windowStart = startOfDay(new Date());
    const windowEnd = addDays(windowStart, UPCOMING_FORWARD_DAYS);
    return buildAgendaRows(upcoming, windowStart, windowEnd);
  }, [upcoming]);

  /**
   * On native, goes straight through the device's own Google account picker
   * (see useGoogleCalendarConnect) and is done by the time this returns — no
   * browser tab, no "Google hasn't verified this app" detour. On web, there's
   * no native picker to use, so it opens Google's own consent page in a small
   * popup window (not a new tab) and waits for that popup to close before
   * resolving. Same split as settings.tsx already uses.
   */
  async function connectGoogle() {
    setNote(null);
    setBusy(true);
    try {
      const { note, connection } = await connectGoogleCalendar();
      setNote(note);
      if (connection) data.reload({ silent: true });
    } catch (err) {
      setNote(
        err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not start the Google connection.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function syncNow() {
    setNote(null);
    setBusy(true);
    try {
      await calendarApi.sync();
      setNote('Sync queued • pull down to refresh');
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

  function closeNew() {
    setNewOpen(false);
    setNewTitle('');
    setNewWhen('');
    setNewCall(true);
    setNewError(null);
  }

  const whenDay = parseLocalDateTime(newWhen.trim() || 'today');

  /** Puts the tapped day in "When", keeping any time already there. */
  function pickDay(day: Date) {
    const time = whenDay?.hasExplicitTime
      ? ` at ${String(whenDay.date.getHours()).padStart(2, '0')}:${String(whenDay.date.getMinutes()).padStart(2, '0')}`
      : '';
    setNewWhen(`${day.getDate()} ${MONTH_NAMES[day.getMonth()]} ${day.getFullYear()}${time}`);
  }

  async function createNew() {
    const trimmedTitle = newTitle.trim();
    if (!trimmedTitle) {
      setNewError('Give the event a name.');
      return;
    }
    const parsed = parseLocalDateTime(newWhen.trim() || 'today');
    if (!parsed) {
      setNewError('Could not work out that date/time. Try something like "tomorrow at 3pm".');
      return;
    }
    setNewError(null);
    setNewBusy(true);
    try {
      let startAt: string;
      let endAt: string;
      if (parsed.hasExplicitTime) {
        startAt = parsed.date.toISOString();
        endAt = new Date(parsed.date.getTime() + 60 * 60 * 1000).toISOString();
      } else {
        // No clock time given — make it a whole-day entry, same UTC-midnight
        // convention isAllDay() already reads back (see datetime.ts).
        const dayStart = Date.UTC(parsed.date.getFullYear(), parsed.date.getMonth(), parsed.date.getDate());
        startAt = new Date(dayStart).toISOString();
        endAt = new Date(dayStart + 86_400_000).toISOString();
      }
      await calendarApi.createEvent({ title: trimmedTitle, startAt, endAt, callEscalationEnabled: newCall });
      closeNew();
      await data.reload({ silent: true });
    } catch (err) {
      setNewError(err instanceof ApiError ? err.message : 'Could not create the event.');
    } finally {
      setNewBusy(false);
    }
  }

  if (data.loading) return <Loading label="Loading events…" />;

  let lastPastDay = '';

  return (
    <View style={styles.root}>
      <FlatList
        style={{ flex: 1 }}
        contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: fabBottomOffset + 88 }]}
        data={showPast ? past : agendaRows}
        keyExtractor={(item: any) => (showPast ? item.id : item.key)}
        refreshControl={
          <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
        }
        ListHeaderComponent={
          <>
            <View style={styles.syncRow}>
              <Text style={styles.syncStatus}>
                {!data.data?.googleConfigured
                  ? 'Google Calendar not configured'
                  : connected
                    ? connection?.accountEmail
                      ? `Synced · ${connection.accountEmail}`
                      : 'Synced with Google Calendar'
                    : 'Google Calendar not connected'}
              </Text>
              {data.data?.googleConfigured ? (
                <Pressable
                  onPress={connected ? syncNow : connectGoogle}
                  disabled={busy}
                  style={({ pressed }) => [styles.syncButton, pressed && styles.syncButtonPressed]}
                >
                  <Text style={styles.syncButtonText}>{connected ? 'Sync now' : 'Connect'}</Text>
                </Pressable>
              ) : null}
            </View>
            {note ? <Text style={styles.note}>{note}</Text> : null}
            <ErrorNote
              message={data.error ?? (data.data?.eventsFailed ? 'Could not load calendar events.' : null)}
            />

            <View style={styles.toggleRow}>
              <Toggle label={`Upcoming (${upcoming.length})`} active={!showPast} onPress={() => setShowPast(false)} />
              <Toggle label={`Past (${past.length})`} active={showPast} onPress={() => setShowPast(true)} />
            </View>
          </>
        }
        // No ListEmptyComponent: an empty list is left empty — the Upcoming /
        // Past counts above already say there is nothing, and the + button
        // says what to do about it.
        renderItem={({ item }) => {
          if (showPast) {
            const occ = item as Occurrence;
            const heading = weekdayAbbrev(occ.at) + ' ' + occ.at.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
            const showHeading = heading !== lastPastDay;
            lastPastDay = heading;
            return (
              <>
                {showHeading ? <Text style={styles.pastDayHeading}>{heading}</Text> : null}
                <EventPill occurrence={occ} onUpdate={updateEvent} onDelete={removeEvent} />
              </>
            );
          }
          const row = item as AgendaRow;
          if (row.kind === 'month') return <MonthBanner date={row.date} />;
          if (row.kind === 'week') return <Text style={styles.weekLabel}>{weekRangeLabel(row.weekStart)}</Text>;
          return <DayBlock date={row.date} occurrences={row.occurrences} onUpdate={updateEvent} onDelete={removeEvent} />;
        }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New event"
        onPress={() => setNewOpen(true)}
        style={({ pressed }) => [styles.fab, { bottom: spacing.lg }, pressed && styles.fabPressed]}
      >
        <PlusIcon size={22} color={colors.blue500} />
      </Pressable>

      <FormCard
        pinned={<CallBackRow value={newCall} onChange={setNewCall} hint="Rings 10 minutes before. Needs a time." />}
        compact
        visible={newOpen}
        icon="calendar"
        title="New event"
        subtitle="Add a time to get a call before it starts"
        onClose={closeNew}
        onSubmit={createNew}
        submitLabel={newBusy ? 'Saving…' : 'Save'}
        submitIcon="check"
        disabled={newBusy || !newTitle.trim()}
        error={newError}
      >
        <FieldBox label="Title" voice value={newTitle} onChangeText={setNewTitle} placeholder="Team sync" maxLength={200} />
        <DatePickerCalendar value={whenDay?.date ?? new Date()} onChange={pickDay} />
        <FieldBox label="When" voice value={newWhen} onChangeText={setNewWhen} placeholder="Today, all day" maxLength={100} />
        <Chips items={WHEN_CHOICES} selected={newWhen} onPick={setNewWhen} spread />
      </FormCard>
    </View>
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

/** Left-hand "Fri / 1" column, and its stack of event pills to the right. */
function DayBlock({
  date,
  occurrences,
  onUpdate,
  onDelete,
}: {
  date: Date;
  occurrences: Occurrence[];
  onUpdate: (event: CalendarEvent, patch: Partial<CalendarEvent>) => Promise<void>;
  onDelete: (event: CalendarEvent) => Promise<void>;
}) {
  return (
    <View style={styles.dayBlock}>
      <View style={styles.dayLabel}>
        <Text style={styles.dayAbbrev}>{weekdayAbbrev(date)}</Text>
        <Text style={styles.dayNumber}>{date.getDate()}</Text>
      </View>
      <View style={styles.dayPills}>
        {occurrences.map((occ) => (
          <EventPill key={occ.id} occurrence={occ} onUpdate={onUpdate} onDelete={onDelete} />
        ))}
      </View>
    </View>
  );
}

/** Closed: a single colored pill with just the title. Tapped: expands in
 *  place to the full detail/edit panel the old EventCard used to show
 *  permanently — kept, not reinvented, just tucked behind a tap so the
 *  agenda reads as densely as the reference layout. */
function EventPill({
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
  const tone = event.source === 'google' ? colors.success : colors.blue500;

  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(event.title);
  const [when, setWhen] = useState('');
  const [call, setCall] = useState(event.callEscalationEnabled !== false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function startEdit() {
    setTitle(event.title);
    setWhen('');
    setCall(event.callEscalationEnabled !== false);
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
    if (call !== (event.callEscalationEnabled !== false)) patch.callEscalationEnabled = call;
    if (when.trim()) {
      const parsed = parseLocalDateTime(when.trim());
      if (!parsed) {
        setError('Could not work out that time. Try something like "tomorrow at 3pm".');
        return;
      }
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

  return (
    <View style={styles.pillWrap}>
      <Pressable
        onPress={() => setExpanded((v) => !v)}
        style={({ pressed }) => [styles.pill, { backgroundColor: tone }, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.pillText} numberOfLines={1}>
          {event.title}
          {!allDay ? `  ·  ${timeLabel(at)}` : ''}
        </Text>
      </Pressable>

      {expanded ? (
        editing ? (
          <View style={styles.detail}>
            <Field label="Title" value={title} onChangeText={setTitle} />
            <Field
              label="Reschedule to (leave blank to keep the current time)"
              value={when}
              onChangeText={setWhen}
              placeholder="tomorrow at 3pm"
            />
            <Text style={styles.detailMeta}>Currently {describeWhen(at, end, allDay)}</Text>
            <CallBackRow value={call} onChange={setCall} hint="Rings 10 minutes before the start" />
            <ErrorNote message={error} />
            <View style={styles.editActions}>
              <Pressable onPress={() => setEditing(false)} style={styles.action} disabled={busy}>
                <Text style={styles.actionText}>Cancel</Text>
              </Pressable>
              <Button title="Save" onPress={save} loading={busy} size="small" />
            </View>
          </View>
        ) : (
          <View style={styles.detail}>
            <Text style={styles.detailMeta}>
              {describeWhen(at, end, allDay)} · {event.source === 'google' ? 'Google Calendar' : 'Local only'}
              {repeat ? ' · repeats' : ''}
            </Text>
            {event.source !== 'google' ? (
              <Text style={styles.localOnly}>Not on Google Calendar, so it will not appear on your other devices.</Text>
            ) : null}
            {event.description ? (
              <Text style={styles.detailBody} numberOfLines={4}>
                {event.description}
              </Text>
            ) : null}
            {!repeat && conflicts.length > 0 ? (
              <Text style={styles.conflict}>Overlaps: {conflicts.map((c) => c.title).join(', ')}</Text>
            ) : null}
            <ErrorNote message={error} />
            {repeat ? null : (
              <View style={styles.editActions}>
                <Pressable onPress={startEdit} style={styles.action}>
                  <Text style={styles.actionText}>Edit</Text>
                </Pressable>
                <Pressable onPress={remove} style={styles.action} disabled={busy}>
                  <Text style={[styles.actionText, styles.actionDanger]}>{busy ? 'Deleting…' : 'Delete'}</Text>
                </Pressable>
              </View>
            )}
          </View>
        )
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl * 2, maxWidth: 720, width: '100%', alignSelf: 'center' },
  note: { ...type.small, color: colors.blue500, marginTop: spacing.sm },
  syncRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  syncStatus: { ...type.small, color: colors.textMuted, flexShrink: 1, marginRight: spacing.md },
  syncButton: {
    ...edge,
    backgroundColor: colors.surface,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
  },
  syncButtonPressed: { backgroundColor: colors.surfaceRaised },
  syncButtonText: { ...type.small, fontWeight: '700', color: colors.blue500 },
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

  weekLabel: { ...type.small, color: colors.textMuted, marginTop: spacing.md, marginBottom: spacing.sm },

  dayBlock: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.md, alignItems: 'flex-start' },
  dayLabel: { width: 40, alignItems: 'center' },
  dayAbbrev: { ...type.label, color: colors.textMuted },
  dayNumber: { fontSize: 22, lineHeight: 26, fontWeight: '700', color: colors.text },
  dayPills: { flex: 1, gap: spacing.sm },

  pillWrap: {},
  pill: { borderRadius: radius.pill, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg },
  pillText: { ...type.body, color: colors.textOnDark, fontWeight: '600' },

  detail: {
    ...edge,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginTop: spacing.xs,
    gap: spacing.xs,
    ...shadow.soft,
  },
  detailMeta: { ...type.small, color: colors.textMuted },
  detailBody: { ...type.small, color: colors.text },
  conflict: { ...type.small, color: colors.warningText },
  localOnly: { ...type.small, color: colors.warningText },
  editActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.xs },
  action: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  actionText: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },

  pastDayHeading: {
    ...type.label,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },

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
});

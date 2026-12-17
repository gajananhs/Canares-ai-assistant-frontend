/**
 * All-day Google events arrive from the backend as midnight-UTC to
 * midnight-UTC, because `item.start.date` (a bare YYYY-MM-DD, no time) is run
 * through `new Date(...).toISOString()` during sync. Rendering those in the
 * viewer's local zone invents a start time and can shift the date: a 9 Dec
 * all-day event reads "05:30 AM" in IST and lands on 8 Dec in Los Angeles.
 *
 * These helpers detect that shape and format it as a date, not an instant.
 */

const DAY_MS = 86_400_000;

function isUtcMidnight(date: Date): boolean {
  return (
    date.getUTCHours() === 0 &&
    date.getUTCMinutes() === 0 &&
    date.getUTCSeconds() === 0 &&
    date.getUTCMilliseconds() === 0
  );
}

/**
 * True when start and end are both exactly midnight UTC and span whole days —
 * the signature of a date-only Google event.
 */
export function isAllDay(start: Date, end: Date | null): boolean {
  if (!isUtcMidnight(start)) return false;
  if (!end) return true;
  if (!isUtcMidnight(end)) return false;
  const span = end.getTime() - start.getTime();
  return span >= 0 && span % DAY_MS === 0;
}

/** Whole days an all-day event covers; Google's end date is exclusive. */
export function allDaySpan(start: Date, end: Date | null): number {
  if (!end) return 1;
  return Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS));
}

/**
 * Day bucket for grouping. All-day entries are read in UTC so they stay on the
 * date the organiser picked; timed entries are read in the viewer's zone.
 */
export function dayKey(date: Date, allDay: boolean): string {
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(allDay ? { timeZone: 'UTC' } : {}),
  });
}

/** Clock time for a timed entry. */
export function timeLabel(date: Date): string {
  return date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** The time column for one timeline row. */
export function describeWhen(start: Date, end: Date | null, allDay: boolean): string {
  if (allDay) {
    const days = allDaySpan(start, end);
    return days > 1 ? `All day · ${days} days` : 'All day';
  }
  const from = timeLabel(start);
  if (!end || end.getTime() === start.getTime()) return from;
  return `${from} – ${timeLabel(end)}`;
}

/**
 * Splits a timed entry's clock time into its digits and AM/PM suffix, for a
 * UI that styles them separately (large bold digits, a smaller meridiem
 * badge beside them). `meridiem` is null for an all-day entry, which has no
 * time of its own — `main` carries "All day" instead.
 */
export function splitTime(date: Date, allDay: boolean): { main: string; meridiem: string | null } {
  if (allDay) return { main: 'All day', meridiem: null };
  const parts = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '';
  const meridiem = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  return { main: `${hour}:${minute}`, meridiem: meridiem || null };
}

/** Short, all-caps "MON, DEC 14" date label for a timeline card's meta line. */
export function cardDateLabel(date: Date, allDay: boolean): string {
  const label = date.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(allDay ? { timeZone: 'UTC' } : {}),
  });
  return label.toUpperCase();
}

/** Local midnight for the given day — a clean anchor for day-by-day math. */
export function startOfDay(date: Date): Date {
  const out = new Date(date);
  out.setHours(0, 0, 0, 0);
  return out;
}

/** A new Date `n` days from `date` (negative goes backward), time-of-day kept. */
export function addDays(date: Date, n: number): Date {
  const out = new Date(date);
  out.setDate(out.getDate() + n);
  return out;
}

/** The Monday (local midnight) of the Mon–Sun week containing `date`. */
export function mondayOf(date: Date): Date {
  const start = startOfDay(date);
  // getDay(): 0 = Sunday .. 6 = Saturday. Days since the week's Monday.
  const sinceMonday = (start.getDay() + 6) % 7;
  return addDays(start, -sinceMonday);
}

/** "Fri" — the day-of-week abbreviation for an agenda row's left column. */
export function weekdayAbbrev(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'short' });
}

/** "January 2027" — a month banner's heading. */
export function monthYearLabel(date: Date): string {
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

/**
 * The collapsed-week divider label for the Mon–Sun week starting at
 * `weekStart`, e.g. "4–10 Jan 2027" when the week sits inside one month, or
 * "26 Apr – 2 May 2027" when it straddles two — matching how a day-by-day
 * agenda marks a week's span whether or not anything is scheduled in it.
 */
export function weekRangeLabel(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6);
  const sameMonth = weekStart.getMonth() === weekEnd.getMonth() && weekStart.getFullYear() === weekEnd.getFullYear();
  const year = weekEnd.getFullYear();
  if (sameMonth) {
    const month = weekEnd.toLocaleDateString(undefined, { month: 'short' });
    return `${weekStart.getDate()}\u2013${weekEnd.getDate()} ${month} ${year}`;
  }
  const startLabel = weekStart.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const endLabel = weekEnd.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  return `${startLabel} \u2013 ${endLabel} ${year}`;
}

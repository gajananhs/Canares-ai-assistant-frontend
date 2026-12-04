/**
 * Client-side recurrence expansion.
 *
 * The backend syncs Google Calendar with `singleEvents=false`, so a repeating
 * event arrives once as a master row carrying its RRULE instead of as expanded
 * instances. Reminders carry a simpler `daily | weekly | monthly` rule. Both
 * are projected into real occurrences here so the timeline shows every date
 * the user actually cares about — no backend change needed.
 */

export type SimpleRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

interface ParsedRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  count: number | null;
  until: Date | null;
  /** Weekday numbers (0=Sun … 6=Sat) from BYDAY. */
  byDay: number[];
}

const WEEKDAY_CODES: Record<string, number> = {
  SU: 0,
  MO: 1,
  TU: 2,
  WE: 3,
  TH: 4,
  FR: 5,
  SA: 6,
};

/** Hard caps so a malformed rule can never hang the render. */
const MAX_OCCURRENCES = 200;
const MAX_STEPS = 2000;

/** Parses "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20270101T000000Z". */
export function parseRRule(raw: string | null | undefined): ParsedRule | null {
  if (!raw) return null;

  // A master can carry several lines (RRULE, EXDATE, RDATE); only RRULE is handled.
  const line =
    raw
      .split(/[\r\n]+/)
      .map((l) => l.trim())
      .find((l) => l.toUpperCase().startsWith('RRULE')) ?? raw.trim();

  const body = line.replace(/^RRULE:/i, '');
  const parts: Record<string, string> = {};
  for (const chunk of body.split(';')) {
    const [key, value] = chunk.split('=');
    if (key && value) parts[key.trim().toUpperCase()] = value.trim();
  }

  const freq = parts.FREQ?.toUpperCase();
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') {
    return null;
  }

  const interval = Number.parseInt(parts.INTERVAL ?? '1', 10);
  const count = parts.COUNT ? Number.parseInt(parts.COUNT, 10) : null;

  const byDay = (parts.BYDAY ?? '')
    .split(',')
    .map((token) => token.trim().toUpperCase())
    // Strip an ordinal prefix such as "2TH" (second Thursday) — the weekday is
    // honoured, the ordinal is not.
    .map((token) => WEEKDAY_CODES[token.replace(/^[+-]?\d+/, '')])
    .filter((day): day is number => typeof day === 'number');

  return {
    freq,
    interval: Number.isFinite(interval) && interval > 0 ? interval : 1,
    count: count !== null && Number.isFinite(count) && count > 0 ? count : null,
    until: parseICalDate(parts.UNTIL),
    byDay,
  };
}

/** iCal dates are "20270101" or "20270101T235959Z". */
function parseICalDate(value: string | undefined): Date | null {
  if (!value) return null;
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(value.trim());
  if (!m) {
    const fallback = new Date(value);
    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }
  const [, y, mo, d, hh = '00', mm = '00', ss = '00'] = m;
  return new Date(
    Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss))
  );
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
}

function addMonthsKeepingDay(date: Date, months: number): Date | null {
  const day = date.getDate();
  const next = new Date(date.getTime());
  next.setDate(1);
  next.setMonth(next.getMonth() + months);
  const daysInMonth = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  // A rule anchored on the 31st simply has no occurrence in a 30-day month.
  if (day > daysInMonth) return null;
  next.setDate(day);
  next.setHours(date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds());
  return next;
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
  );
}

/**
 * Every start date the rule produces inside [windowStart, windowEnd].
 * `start` is the series' first occurrence; it is included when in range.
 */
export function expandRRule(
  start: Date,
  rule: ParsedRule,
  windowStart: Date,
  windowEnd: Date,
  exceptions: Date[] = []
): Date[] {
  const out: Date[] = [];
  let emitted = 0;

  const accept = (candidate: Date) => {
    if (rule.until && candidate > rule.until) return false;
    if (exceptions.some((ex) => sameDay(ex, candidate))) return true; // consumed, not emitted
    emitted += 1;
    if (candidate >= windowStart && candidate <= windowEnd) out.push(candidate);
    return true;
  };

  const exhausted = () => (rule.count !== null && emitted >= rule.count) || out.length >= MAX_OCCURRENCES;

  if (rule.freq === 'WEEKLY' && rule.byDay.length > 0) {
    // Walk week blocks from the week containing `start`, emitting each listed weekday.
    const weekStart = addDays(start, -start.getDay());
    for (let step = 0; step < MAX_STEPS; step++) {
      const blockStart = addDays(weekStart, step * 7 * rule.interval);
      if (blockStart > windowEnd) break;
      for (const weekday of [...rule.byDay].sort((a, b) => a - b)) {
        const candidate = addDays(blockStart, weekday);
        candidate.setHours(
          start.getHours(),
          start.getMinutes(),
          start.getSeconds(),
          start.getMilliseconds()
        );
        if (candidate < start) continue;
        if (!accept(candidate)) return out;
        if (exhausted()) return out;
      }
    }
    return out;
  }

  let cursor: Date | null = new Date(start.getTime());
  // Months advance on their own counter: deriving the offset from the loop
  // index would re-emit the same date after a short month was skipped.
  let monthOffset = 0;

  for (let step = 0; step < MAX_STEPS; step++) {
    // Pinned to a plain Date so the next value is never inferred from itself.
    const current: Date = cursor;
    if (current > windowEnd) break;
    if (!accept(current)) break;
    if (exhausted()) break;

    let next: Date | null = null;
    switch (rule.freq) {
      case 'DAILY':
        next = addDays(current, rule.interval);
        break;
      case 'WEEKLY':
        next = addDays(current, 7 * rule.interval);
        break;
      case 'MONTHLY': {
        // A skipped month (e.g. the 31st in February) must not end the series,
        // and must not make the next occurrence land on the current one.
        for (let attempt = 0; attempt < 24 && next === null; attempt++) {
          monthOffset += rule.interval;
          next = addMonthsKeepingDay(new Date(start.getTime()), monthOffset);
        }
        break;
      }
      case 'YEARLY': {
        const yearly = new Date(current.getTime());
        yearly.setFullYear(yearly.getFullYear() + rule.interval);
        next = yearly;
        break;
      }
    }

    if (next === null) break;
    cursor = next;
  }

  return out;
}

/** Maps the reminder module's simple rule onto the same machinery. */
export function expandSimpleRecurrence(
  start: Date,
  rule: SimpleRecurrence,
  windowStart: Date,
  windowEnd: Date
): Date[] {
  if (rule === 'none') return [start];
  const freq = rule === 'daily' ? 'DAILY' : rule === 'weekly' ? 'WEEKLY' : 'MONTHLY';
  return expandRRule(start, { freq, interval: 1, count: null, until: null, byDay: [] }, windowStart, windowEnd);
}

/**
 * Occurrences of a calendar event inside the window. Falls back to the single
 * stored start when there is no rule or the rule can't be parsed, so an
 * unsupported RRULE degrades to today's behaviour rather than vanishing.
 */
export function expandEventOccurrences(
  start: Date,
  recurrenceRule: string | null | undefined,
  windowStart: Date,
  windowEnd: Date,
  exceptions: Date[] = []
): Date[] {
  const rule = parseRRule(recurrenceRule);
  if (!rule) return [start];
  const dates = expandRRule(start, rule, windowStart, windowEnd, exceptions);
  return dates.length > 0 ? dates : [start];
}

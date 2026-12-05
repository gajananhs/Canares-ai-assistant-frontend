/**
 * Local natural-language date/time parsing.
 *
 * The backend's /reminders/parse runs on Gemini, so it fails whenever the key
 * is rate-limited, out of quota, or the model is busy — and scheduling is
 * exactly the moment a user does not want to be told to come back later.
 * This covers the phrasings people actually use, entirely client-side, and is
 * the fallback when the model route is unavailable.
 *
 * Deliberately conservative: it returns null rather than guess, so the caller
 * can say "I could not work out a time" instead of booking the wrong slot.
 */

export interface ParsedDateTime {
  /** Local date and time the entry should land on. */
  date: Date;
  /** The phrase with the time words and leading verbs stripped. */
  title: string;
  /** True when an explicit clock time was found, rather than defaulted. */
  hasExplicitTime: boolean;
  recurrence: 'none' | 'daily' | 'weekly' | 'monthly';
}

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTHS: Record<string, number> = {
  january: 0, jan: 0,
  february: 1, feb: 1,
  march: 2, mar: 2,
  april: 3, apr: 3,
  may: 4,
  june: 5, jun: 5,
  july: 6, jul: 6,
  august: 7, aug: 7,
  september: 8, sep: 8, sept: 8,
  october: 9, oct: 9,
  november: 10, nov: 10,
  december: 11, dec: 11,
};

/** Time of day used when the user named a day but no clock time. */
export const DEFAULT_HOUR = 9;

interface Match {
  /** Text consumed, removed from the title. */
  consumed: string[];
}

function stripAll(text: string, phrases: string[]): string {
  let out = text;
  for (const phrase of phrases) {
    if (!phrase) continue;
    out = out.replace(new RegExp(escapeRegExp(phrase), 'i'), ' ');
  }
  return out;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function cleanTitle(raw: string): string {
  let t = raw
    // Leading request verbs people habitually use.
    .replace(/^\s*(please\s+)?(can you\s+)?(remind me to|remind me|reminder to|reminder|set a reminder to|set a reminder|schedule a meeting with|schedule a meeting|schedule a call with|schedule a call|schedule|book a|book|arrange a|arrange|set up a|set up|add|create|put)\s+/i, '')
    .replace(/\b(on|at|by|for|this|next|the)\s*$/i, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.:;-]+|[\s,.:;-]+$/g, '')
    .trim();

  if (!t) return '';
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Finds a clock time: "4pm", "4:30 pm", "16:00", "noon", "midnight". */
function matchTime(text: string): { hour: number; minute: number; consumed: string } | null {
  const noon = /\b(noon|midday)\b/i.exec(text);
  if (noon) return { hour: 12, minute: 0, consumed: noon[0] };

  const midnight = /\bmidnight\b/i.exec(text);
  if (midnight) return { hour: 0, minute: 0, consumed: midnight[0] };

  const meridiem = /\b(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)\b/i.exec(text);
  if (meridiem) {
    let hour = Number(meridiem[1]);
    const minute = Number(meridiem[2] ?? 0);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    const isPm = /^p/i.test(meridiem[3]);
    if (isPm && hour !== 12) hour += 12;
    if (!isPm && hour === 12) hour = 0;
    return { hour, minute, consumed: meridiem[0] };
  }

  // 24-hour "at 16:00" / "16:00". Requires the colon so "9 Dec" is not a time.
  const twentyFour = /\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i.exec(text);
  if (twentyFour) {
    return { hour: Number(twentyFour[1]), minute: Number(twentyFour[2]), consumed: twentyFour[0] };
  }

  // Bare "at 4" / "at 11" — assume working hours, so 1-7 means afternoon.
  const bare = /\bat\s+(\d{1,2})\b(?!\s*[:/-])/i.exec(text);
  if (bare) {
    let hour = Number(bare[1]);
    if (hour > 23) return null;
    if (hour >= 1 && hour <= 7) hour += 12;
    return { hour, minute: 0, consumed: bare[0] };
  }

  return null;
}

function atTime(base: Date, hour: number, minute: number): Date {
  const d = new Date(base.getTime());
  d.setHours(hour, minute, 0, 0);
  return d;
}

function addDays(d: Date, n: number): Date {
  const out = new Date(d.getTime());
  out.setDate(out.getDate() + n);
  return out;
}

function matchRecurrence(text: string): { rule: ParsedDateTime['recurrence']; consumed: string } {
  const every = /\bevery\s+(day|morning|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i.exec(text);
  if (every) {
    const unit = every[1].toLowerCase();
    if (unit === 'day' || unit === 'morning') return { rule: 'daily', consumed: every[0] };
    if (unit === 'month') return { rule: 'monthly', consumed: every[0] };
    return { rule: 'weekly', consumed: every[0] };
  }
  if (/\bdaily\b/i.test(text)) return { rule: 'daily', consumed: 'daily' };
  if (/\bweekly\b/i.test(text)) return { rule: 'weekly', consumed: 'weekly' };
  if (/\bmonthly\b/i.test(text)) return { rule: 'monthly', consumed: 'monthly' };
  return { rule: 'none', consumed: '' };
}

/**
 * Parses `text` relative to `now`. Returns null when no date or time is found
 * at all — scheduling something with an invented time would be worse than
 * admitting the phrase was not understood.
 */
export function parseLocalDateTime(text: string, now: Date = new Date()): ParsedDateTime | null {
  if (!text || !text.trim()) return null;

  const consumed: Match['consumed'] = [];
  const recurrence = matchRecurrence(text);
  if (recurrence.consumed) consumed.push(recurrence.consumed);

  const time = matchTime(text);
  if (time) consumed.push(time.consumed);

  const hour = time?.hour ?? DEFAULT_HOUR;
  const minute = time?.minute ?? 0;

  let date: Date | null = null;

  // "in 2 hours" / "in 30 minutes" / "in 3 days" / "in a week"
  const relative = /\bin\s+(a|an|\d{1,3})\s*(min|mins|minute|minutes|hour|hours|hr|hrs|day|days|week|weeks|month|months)\b/i.exec(text);
  if (relative) {
    const qty = /^(a|an)$/i.test(relative[1]) ? 1 : Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const d = new Date(now.getTime());
    if (unit.startsWith('min')) d.setMinutes(d.getMinutes() + qty);
    else if (unit.startsWith('h')) d.setHours(d.getHours() + qty);
    else if (unit.startsWith('day')) d.setDate(d.getDate() + qty);
    else if (unit.startsWith('week')) d.setDate(d.getDate() + qty * 7);
    else d.setMonth(d.getMonth() + qty);
    // A relative offset already carries its own time unless one was stated.
    date = time ? atTime(d, hour, minute) : d;
    consumed.push(relative[0]);
    const titleRel = cleanTitle(stripAll(text, consumed));
    return {
      date,
      title: titleRel || text.trim(),
      hasExplicitTime: true,
      recurrence: recurrence.rule,
    };
  }

  const dayAfter = /\bday after tomorrow\b/i.exec(text);
  const tomorrow = /\btomorrow\b/i.exec(text);
  const today = /\b(today|tonight|this evening|this afternoon|this morning)\b/i.exec(text);

  if (dayAfter) {
    date = atTime(addDays(now, 2), hour, minute);
    consumed.push(dayAfter[0]);
  } else if (tomorrow) {
    date = atTime(addDays(now, 1), hour, minute);
    consumed.push(tomorrow[0]);
  } else if (today) {
    const word = today[0].toLowerCase();
    // "tonight" and "this evening" imply the evening when no time was given.
    const implied = !time && /tonight|evening/.test(word) ? 19 : !time && /afternoon/.test(word) ? 14 : hour;
    date = atTime(now, implied, minute);
    consumed.push(today[0]);
  }

  // Weekday: "Monday", "next Monday", "on Friday"
  if (!date) {
    const weekday = /\b(next\s+|this\s+|on\s+|coming\s+)?(sunday|sun|monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat)\b/i.exec(text);
    if (weekday) {
      const target = WEEKDAYS[weekday[2].toLowerCase()];
      const forceNext = /next/i.test(weekday[1] ?? '');
      let delta = (target - now.getDay() + 7) % 7;
      if (delta === 0 && !forceNext) {
        // Today counts only if the stated time is still ahead.
        const candidate = atTime(now, hour, minute);
        if (candidate <= now) delta = 7;
      }
      if (forceNext) delta = delta === 0 ? 7 : delta + (delta < 7 ? 0 : 0);
      date = atTime(addDays(now, delta), hour, minute);
      consumed.push(weekday[0]);
    }
  }

  // Explicit date: "9 Dec", "Dec 9", "9 December 2027"
  if (!date) {
    const dayMonth = /\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\b(?:\s+(\d{4}))?/i.exec(text);
    const monthDay = /\b(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|october|oct|november|nov|december|dec)\s+(\d{1,2})(?:st|nd|rd|th)?\b(?:,?\s+(\d{4}))?/i.exec(text);
    const m = dayMonth ?? monthDay;
    if (m) {
      const day = Number(dayMonth ? m[1] : m[2]);
      const month = MONTHS[(dayMonth ? m[2] : m[1]).toLowerCase()];
      const year = m[3] ? Number(m[3]) : now.getFullYear();
      if (day >= 1 && day <= 31 && month !== undefined) {
        let d = new Date(year, month, day, hour, minute, 0, 0);
        // A bare day/month already past this year means next year.
        if (!m[3] && d < now) d = new Date(year + 1, month, day, hour, minute, 0, 0);
        if (d.getMonth() === month) {
          date = d;
          consumed.push(m[0]);
        }
      }
    }
  }

  // Time only, no day: today if still ahead, otherwise tomorrow.
  if (!date && time) {
    const candidate = atTime(now, hour, minute);
    date = candidate > now ? candidate : atTime(addDays(now, 1), hour, minute);
  }

  if (!date || Number.isNaN(date.getTime())) return null;

  const title = cleanTitle(stripAll(text, consumed));
  return {
    date,
    title: title || text.trim(),
    hasExplicitTime: Boolean(time),
    recurrence: recurrence.rule,
  };
}

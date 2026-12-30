/** How a past assistant run is named, tagged and grouped in Task history. */
import type { AgentRun } from '../api/types';

export type TaskKind =
  | 'whatsapp'
  | 'callReminder'
  | 'interview'
  | 'appointment'
  | 'call'
  | 'reminder'
  | 'note'
  | 'task'
  | 'event'
  | 'document'
  | 'message'
  | 'request';

export interface KindStyle {
  title: string;
  tag: string;
  /** Icon and dot colour, then the pale fill behind the icon. */
  color: string;
  tint: string;
}

export const KINDS: Record<TaskKind, KindStyle> = {
  whatsapp: { title: 'WhatsApp Message', tag: 'WhatsApp', color: '#1FAF5A', tint: '#E6F7ED' },
  callReminder: { title: 'Call Reminder', tag: 'Call Reminder', color: '#2F6FE4', tint: '#E8F0FD' },
  interview: { title: 'Interview Call', tag: 'Interview', color: '#8A4FE0', tint: '#F1EAFD' },
  appointment: { title: 'Appointment', tag: 'Booking', color: '#8A4FE0', tint: '#F1EAFD' },
  call: { title: 'Phone Call', tag: 'Call', color: '#8A4FE0', tint: '#F1EAFD' },
  reminder: { title: 'Reminder', tag: 'Reminder', color: '#2F6FE4', tint: '#E8F0FD' },
  note: { title: 'Note', tag: 'Note', color: '#5B6478', tint: '#F1F3F7' },
  task: { title: 'Task', tag: 'Task', color: '#5B6478', tint: '#F1F3F7' },
  event: { title: 'Calendar Event', tag: 'Event', color: '#D9822B', tint: '#FCF1E3' },
  document: { title: 'Document', tag: 'Document', color: '#D9822B', tint: '#FCF1E3' },
  message: { title: 'Message', tag: 'Message', color: '#1FAF5A', tint: '#E6F7ED' },
  request: { title: 'Request', tag: 'Assistant', color: '#5B6478', tint: '#F1F3F7' },
};

/** Read from the words of the request: the list of runs does not say which tools were used. */
export function kindOf(goal: string): TaskKind {
  const g = goal.toLowerCase();
  if (/whats\s?app/.test(g)) return 'whatsapp';
  if (/interview/.test(g)) return 'interview';
  if (/appointment|\bbook(ing)?\b/.test(g)) return 'appointment';
  if (/remind/.test(g)) return /\bcall\b/.test(g) ? 'callReminder' : 'reminder';
  if (/\bcall(ing)?\b|\bphone\b|\bdial\b/.test(g)) return 'call';
  if (/\bnotes?\b/.test(g)) return 'note';
  if (/\btasks?\b|to-?do/.test(g)) return 'task';
  if (/meeting|event|calendar|schedule/.test(g)) return 'event';
  if (/document|file|pdf|invoice|receipt/.test(g)) return 'document';
  if (/\bsms\b|message|\bsend\b/.test(g)) return 'message';
  return 'request';
}

export function titleOf(run: Pick<AgentRun, 'goal' | 'status'>): string {
  if (run.status === 'failed') return 'Failed Request';
  const kind = kindOf(run.goal);
  if (kind === 'whatsapp' && /remind/i.test(run.goal)) return 'WhatsApp Reminder';
  const number = run.goal.match(/\+?\d[\d\s-]{8,}\d/)?.[0];
  if (number && (kind === 'call' || kind === 'interview' || kind === 'appointment')) {
    return `${KINDS[kind].title} • ${number.trim()}`;
  }
  return KINDS[kind].title;
}

export type TaskFilter = 'all' | 'completed' | 'failed' | 'reminders' | 'calls' | 'whatsapp' | 'notes';

export const FILTERS: { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
  { value: 'reminders', label: 'Reminders' },
  { value: 'calls', label: 'Calls' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'notes', label: 'Notes' },
];

export function matches(run: AgentRun, filter: TaskFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'completed' || filter === 'failed') return run.status === filter;
  const kind = kindOf(run.goal);
  if (filter === 'reminders') return /remind/i.test(run.goal);
  if (filter === 'calls') return kind === 'call' || kind === 'callReminder' || kind === 'interview' || kind === 'appointment';
  if (filter === 'whatsapp') return kind === 'whatsapp';
  return kind === 'note';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** Whole days before today: 0 today, 1 yesterday. */
export function daysAgo(d: Date, now = new Date()): number {
  return Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
}

/** "Yesterday — 29 Dec 2026". */
export function dayLabel(d: Date, now = new Date()): string {
  const ago = daysAgo(d, now);
  const name = ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : WEEKDAYS[d.getDay()];
  return `${name} — ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "10:05 PM". */
export function clock(d: Date): string {
  const h = d.getHours();
  return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

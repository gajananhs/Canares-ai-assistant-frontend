import type { AssistReply } from '../api/types';

/**
 * What the chat can actually carry out, given the endpoints the backend
 * exposes today. Anything not on this list is declined in plain words rather
 * than faked.
 */
export type ActionKind = 'reminder' | 'event' | 'call' | 'email' | 'whatsapp';

export interface ActionIntent {
  kind: ActionKind;
  /** Free text the backend's parser should read (the user's own words). */
  source: string;
}

const REMINDER_HINTS =
  /\b(remind|reminder|don'?t let me forget|nudge me|ping me|follow ?up)\b/i;
const EVENT_HINTS =
  /\b(schedule|book|set up|arrange|meeting|appointment|calendar|call with|block (out )?time)\b/i;
const CALL_HINTS = /\b(call|phone|dial|ring)\b/i;
const EMAIL_HINTS = /\b(e-?mail|mail (him|her|them|it)|send a mail)\b/i;
const WHATSAPP_HINTS = /\b(whats ?app|wa message)\b/i;
/**
 * "Send a message to Ramji" names no channel, but WhatsApp is the only one
 * the app can actually send on — there is no outbound email endpoint and no
 * SMS. So an unqualified send-a-message request is a WhatsApp request.
 * "Take a message" is deliberately excluded: that is the call assistant
 * noting something down, which is the opposite of sending.
 */
const SEND_MESSAGE_HINTS =
  /\b(?:send|shoot|drop|fire off)\s+(?:a|an|the)?\s*(?:message|msg|text|note)\b/i;
const TAKE_MESSAGE_HINTS = /\btake (?:a |the )?message\b/i;

/**
 * Works out what the user is asking for from their own words plus the intent
 * Gemini classified. The backend's classifier is tuned for phone callers, so
 * its label is a strong signal rather than the only one.
 */
export function detectAction(utterance: string, reply: AssistReply | null): ActionIntent | null {
  const text = utterance.trim();
  if (!text) return null;

  const intent = `${reply?.intent ?? ''} ${reply?.proposedAction ?? ''}`.toLowerCase();

  // Naming the app is unambiguous, and it has to win over the scheduling and
  // call hints: "send a whatsapp about the meeting" is a message, not a
  // calendar entry, and "whatsapp him before the call" is not a dial request.
  if (WHATSAPP_HINTS.test(text) || intent.includes('whatsapp')) {
    return { kind: 'whatsapp', source: text };
  }

  if (!TAKE_MESSAGE_HINTS.test(text) && !EMAIL_HINTS.test(text) && SEND_MESSAGE_HINTS.test(text)) {
    return { kind: 'whatsapp', source: text };
  }

  if (EMAIL_HINTS.test(text) || intent.includes('email')) {
    return { kind: 'email', source: text };
  }

  // "Schedule a call with Ramji at 4" is a calendar entry, not a dial request,
  // so an explicit scheduling word wins over the word "call".
  if (EVENT_HINTS.test(text) || intent.includes('calendar') || intent.includes('meeting')) {
    return { kind: 'event', source: text };
  }

  if (REMINDER_HINTS.test(text) || intent.includes('reminder')) {
    return { kind: 'reminder', source: text };
  }

  if (CALL_HINTS.test(text) || intent.includes('call')) {
    return { kind: 'call', source: text };
  }

  return null;
}

/** Default length for an event when the user named only a start time. */
export const DEFAULT_EVENT_MINUTES = 60;

export function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

export function formatWhen(date: Date): string {
  return date.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

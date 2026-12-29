/** Wording for the calls the phone reports as missed or declined. */
import type { PersonalCallEvent } from '../api/types';

const REASONS: Record<string, string> = {
  backup_off: 'cover was off',
  backup_turned_off: 'cover was switched off',
  missed_callback_off: 'call-backs for unanswered calls are off',
  declined_callback_off: 'call-backs for declined calls are off',
  no_caller_id: 'the caller hid their number',
  reported_late: 'the phone reported it too late',
  declined_forwarded: 'declined calls are forwarded to your assistant',
  calling_not_configured: 'the assistant has no number to call from',
  own_number: 'it was your own number',
  blocked_contact: 'the contact is blocked',
  not_a_contact: 'not a saved contact',
  international_number: 'an unknown caller from another country',
  callback_already_pending: 'a call-back to them was already waiting',
  recently_called_back: 'they were called back minutes earlier',
  daily_limit: "today's call-back limit was reached",
  user_called_back: 'you called them yourself',
  user_answered_later: 'you spoke to them yourself',
  answered_by_assistant: 'your assistant had already answered them',
  already_called: 'they had already been called',
  call_not_placed: 'the call could not be placed',
  server_was_down: 'the server was restarting',
};

export function timeOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

export function describeEvent(event: PersonalCallEvent): string {
  switch (event.callbackStatus) {
    case 'placed':
      return 'Called back';
    case 'scheduled':
      return event.callbackDueAt ? `Calling back at ${timeOf(event.callbackDueAt).split(', ').pop()}` : 'Calling back shortly';
    case 'failed':
      return `Not called back: ${REASONS[event.callbackReason ?? ''] ?? 'the call could not be placed'}`;
    case 'skipped':
    case 'cancelled':
      return `Not called back: ${REASONS[event.callbackReason ?? ''] ?? 'not needed'}`;
    default:
      return '';
  }
}

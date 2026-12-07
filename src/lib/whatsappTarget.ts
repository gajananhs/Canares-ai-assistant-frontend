import type { WhatsappConversation } from '../api/types';
import type { WhatsappRequest } from './whatsappIntent';

/** What the chat can tell the user about where a message would go. */
export type TargetProblem =
  | 'no_recipient'
  | 'unknown_contact'
  | 'ambiguous_contact'
  | 'outside_window'
  | 'no_body';

export interface ResolvedTarget {
  phone?: string;
  displayName?: string;
  /** False when 24h have passed since they last wrote, so free text is refused. */
  withinWindow: boolean;
  /** Names that matched the hint, when more than one did. */
  candidates?: string[];
  problem?: TargetProblem;
}

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

/**
 * Works out who a parsed request is actually for, against the threads the
 * account already has. Resolution is deliberately conservative: it will pick
 * a thread for you, but it will never guess between two people, and it will
 * not let a free-text message leave outside Meta's 24-hour window — that is
 * refused by the Cloud API anyway, and finding out here saves a round trip
 * and a confusing error.
 */
export function resolveWhatsappTarget(
  request: WhatsappRequest,
  conversations: WhatsappConversation[],
): ResolvedTarget {
  const byPhone = (phone: string) =>
    conversations.find((c) => digits(c.customerPhone).endsWith(digits(phone).slice(-10)));

  if (request.phone) {
    const existing = byPhone(request.phone);
    return {
      phone: request.phone,
      displayName: existing?.customerName ?? undefined,
      // A number with no thread yet has never written in, so the window is shut.
      withinWindow: existing?.withinWindow === true,
      problem: !request.body
        ? 'no_body'
        : existing?.withinWindow === true
          ? undefined
          : 'outside_window',
    };
  }

  if (!request.contactHint) {
    return { withinWindow: false, problem: 'no_recipient' };
  }

  const hint = request.contactHint.toLowerCase();
  const matches = conversations.filter((c) => (c.customerName ?? '').toLowerCase().includes(hint));

  if (matches.length === 0) {
    return { withinWindow: false, problem: 'unknown_contact' };
  }

  if (matches.length > 1) {
    return {
      withinWindow: false,
      problem: 'ambiguous_contact',
      candidates: matches.map((c) => c.customerName || c.customerPhone),
    };
  }

  const only = matches[0];
  return {
    phone: only.customerPhone,
    displayName: only.customerName ?? undefined,
    withinWindow: only.withinWindow === true,
    problem: !request.body ? 'no_body' : only.withinWindow === true ? undefined : 'outside_window',
  };
}

/** One line the chat can show, explaining why it is not offering to send. */
export function describeTargetProblem(target: ResolvedTarget): string | undefined {
  switch (target.problem) {
    case 'no_recipient':
      return 'Tell me who it goes to — a phone number, or the name of someone who has messaged you before.';
    case 'unknown_contact':
      return 'No WhatsApp thread with that name yet. Give me their number instead, and note that they have to message you first before free text can be sent.';
    case 'ambiguous_contact':
      return `More than one thread matches: ${(target.candidates ?? []).join(', ')}. Which one?`;
    case 'no_body':
      return 'What should the message say?';
    case 'outside_window':
      return target.displayName
        ? `${target.displayName} last wrote more than 24 hours ago, so WhatsApp only allows an approved template — not free text. Open the WhatsApp tab to send one.`
        : 'That number has not messaged you in the last 24 hours, so WhatsApp only allows an approved template — not free text. Open the WhatsApp tab to send one.';
    default:
      return undefined;
  }
}

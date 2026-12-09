import type { WhatsappMessage } from '../api/types';

/**
 * Who to credit for an outbound message a person wrote.
 *
 * The backend's own sender field wins when it exists. Until it does, a reply
 * sent from this account was sent by whoever is signed in, so their name is
 * used. Messages the assistant wrote are labelled separately.
 */
export function whatsappSenderName(message: WhatsappMessage, signedInName?: string | null): string | null {
  if (message.direction !== 'outbound' || message.generated) return null;
  const fromBackend = message.sentByName?.trim() || message.sentBy?.name?.trim();
  return fromBackend || signedInName?.trim() || null;
}

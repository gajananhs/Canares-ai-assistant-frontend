/**
 * Reads a "send a WhatsApp to X saying Y" request out of the user's own
 * words. This runs on the device rather than in the model: the backend's
 * classifier is tuned for phone callers and its entity schema has no field
 * for a recipient, so there is nothing to read a number out of server-side.
 */

export interface WhatsappRequest {
  /** Digits only, no plus — the form the Cloud API wants. Absent when the user named a person instead. */
  phone?: string;
  /** A name or nickname to match against existing conversations. */
  contactHint?: string;
  /** The message to send, when the user dictated one. */
  body?: string;
}

/**
 * Matches +91 98765 43210, +919876543210, 0091-98765-43210 and bare runs of
 * 8 to 15 digits. Deliberately not anchored to any one country: the user
 * sells into the Gulf as well as India.
 */
const PHONE_RE = /(?:\+|00)?(\d[\d\s().-]{6,18}\d)/;

/** Strips everything the Cloud API will not accept in a `to` field. */
function normalisePhone(raw: string): string | undefined {
  const digits = raw.replace(/\D/g, '').replace(/^00/, '');
  // Shorter than 8 is a time, a quantity or a house number, not a phone.
  if (digits.length < 8 || digits.length > 15) return undefined;
  return digits;
}

/**
 * Pulls the message text out. Handles the four ways people actually phrase
 * it: quoted, "saying ...", "message: ...", and "tell him ...".
 *
 * Returns the index the body starts at as well as the text, so the caller can
 * cut it out by position. Cutting it out by string match instead would corrupt
 * the sentence whenever the body happens to be a substring of it — "saying hi"
 * turns "him" into " m", which then parses as a contact name.
 */
function extractBody(text: string): { body: string; from: number } | undefined {
  const quoted = text.match(/["\u201c\u201d'\u2018\u2019](.{2,900}?)["\u201c\u201d'\u2018\u2019]/);
  if (quoted?.index !== undefined) return { body: quoted[1].trim(), from: quoted.index };

  const after =
    text.match(/\b(?:saying|message[:\s]+that|tell(?:ing)? (?:him|her|them)(?: that)?)\b[:,\s]+(.{2,900})$/i) ??
    text.match(/\bmessage\s*[:\u2014-]\s*(.{2,900})$/i);
  if (after?.index !== undefined) {
    return { body: after[1].trim().replace(/[.\s]+$/, ''), from: after.index };
  }

  return undefined;
}

/** Words that follow "to" or the app name but are never a person. */
const NOT_A_NAME =
  /^(the|a|an|him|her|them|it|me|us|my|our|your|this|that|these|those|everyone|everybody|all|someone|somebody|group|team|number|about|re|regarding|saying|message|msg|now|later|today|tomorrow)$/i;

/**
 * Pulls a name out of "send a whatsapp to Ramji" or "whatsapp Ramji saying
 * ...". Only used to look up an existing conversation — a name alone can
 * never start a cold thread.
 */
function extractContactHint(text: string): string | undefined {
  const patterns = [
    // "to Ramji", "to ramji" — the preposition carries the meaning, so a
    // lowercase name is fine here.
    /\bto\s+((?:[A-Za-z][\w'’-]*)(?:\s+[A-Z][\w'’-]*){0,2})\b/,
    // "whatsapp Ramji ...", with no preposition. Without "to" there is
    // nothing marking the word as a recipient except its capital letter,
    // so only a capitalised word counts — otherwise "whatsapp about the
    // meeting" reads "about" as a person.
    /\b(?:whats\s?app|wa|message|msg|text)\s+([A-Z][\w'’-]*(?:\s+[A-Z][\w'’-]*){0,2})\b/,
  ];

  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const name = m[1].trim();
    if (NOT_A_NAME.test(name)) continue;
    if (/^\d+$/.test(name)) continue;
    return name;
  }

  return undefined;
}

export function parseWhatsappRequest(text: string): WhatsappRequest {
  const trimmed = text.trim();
  const found = extractBody(trimmed);
  const body = found?.body;

  // Look for the recipient only in the words before the dictated message, so
  // a phone number or a name inside the message itself is never mistaken for
  // the person it should go to.
  const haystack = found ? trimmed.slice(0, found.from) : trimmed;
  const phoneMatch = haystack.match(PHONE_RE);
  const phone = phoneMatch ? normalisePhone(phoneMatch[0]) : undefined;

  return {
    phone,
    contactHint: phone ? undefined : extractContactHint(haystack),
    body,
  };
}

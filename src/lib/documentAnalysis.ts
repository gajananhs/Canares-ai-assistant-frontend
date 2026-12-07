/**
 * Pure helpers for reading the document-chat API's replies, kept free of any
 * React Native import so they can be unit-tested on plain Node.
 *
 * The backend answers from text chunks held in the database rather than from
 * the stored file, so analysis still works after Render has wiped the disk —
 * which is precisely what the old /documents/:id/analyze route could not do.
 */

/** The question the Analyze button asks on the user's behalf. */
export const ANALYSIS_PROMPT =
  'Summarise this document. Give the key points, any figures, dates, parties or amounts that matter, and anything that looks like an action or a deadline.';

/** Pulls the assistant's answer out of whichever shape the API returns. */
export function readAnswer(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;

  const candidates: unknown[] = [
    p.answer,
    p.content,
    p.output,
    p.text,
    (p.message as Record<string, unknown> | undefined)?.content,
    (p.assistantMessage as Record<string, unknown> | undefined)?.content,
    (p.reply as Record<string, unknown> | undefined)?.content,
  ];

  for (const c of candidates) {
    if (typeof c === 'string' && c.trim()) return c.trim();
  }

  // Some shapes return the whole thread; take the last assistant turn.
  const messages = p.messages;
  if (Array.isArray(messages)) {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i] as Record<string, unknown> | undefined;
      if (m?.role === 'assistant' && typeof m.content === 'string' && m.content.trim()) {
        return m.content.trim();
      }
    }
  }

  return null;
}

/** The id of a chat the API has just created, whatever it calls it. */
export function readChatId(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  const chat = (p.chat ?? p) as Record<string, unknown>;
  const id = chat._id ?? chat.id ?? p.chatId;
  return typeof id === 'string' && id ? id : null;
}

/**
 * True when the backend answered but had no text to work from. That happens
 * when a document was never processed into chunks, and it needs saying
 * plainly rather than being shown as an analysis.
 */
export function isMissingContext(answer: string | null): boolean {
  if (!answer) return false;
  return /no (relevant )?(context|content|text)|could not find any text|nothing to analyse|nothing to analyze/i.test(
    answer
  );
}

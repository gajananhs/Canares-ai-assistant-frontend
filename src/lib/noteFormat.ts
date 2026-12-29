/**
 * Notes are stored as plain title and body, so formatting and the category are
 * written into the body with light markers that every device reads the same:
 * **bold**, _italic_, "# " heading, "• " bullet, "☐ " / "☑ " checklist, and a
 * last line "[category: Work]".
 */

export const CATEGORIES = ['Personal', 'Work', 'Security', 'Ideas'];

const CATEGORY_LINE = /\n?\[category: ([^\]\n]{1,30})\]\s*$/;

export function splitCategory(body: string): { text: string; category: string | null } {
  const found = body.match(CATEGORY_LINE);
  if (!found) return { text: body, category: null };
  return { text: body.slice(0, found.index), category: found[1] };
}

export function joinCategory(text: string, category: string | null): string {
  return category ? `${text}\n[category: ${category}]` : text;
}

/** The body as one run of words, for a list card. */
export function plainPreview(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/^(#{1,2} |• |☐ |☑ )/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\b_(.+?)_\b/g, '$1').trim())
    .filter(Boolean)
    .join(' • ');
}

export interface Selection {
  start: number;
  end: number;
}

/** Puts a marker on both sides of the selection, or an empty pair at the cursor. */
export function wrapSelection(text: string, { start, end }: Selection, marker: string): { text: string; cursor: number } {
  const chosen = text.slice(start, end);
  return {
    text: text.slice(0, start) + marker + chosen + marker + text.slice(end),
    cursor: chosen ? end + marker.length * 2 : start + marker.length,
  };
}

/** Adds the prefix to the cursor's line, or takes it off if it is already there. */
export function toggleLinePrefix(text: string, { start }: Selection, prefix: string): { text: string; cursor: number } {
  const from = text.lastIndexOf('\n', start - 1) + 1;
  const to = text.indexOf('\n', from);
  const line = text.slice(from, to === -1 ? text.length : to);
  const bare = line.replace(/^(• |☐ |☑ )/, '');
  const next = line.startsWith(prefix) ? bare : prefix + bare;
  return {
    text: text.slice(0, from) + next + text.slice(from + line.length),
    cursor: Math.max(from, start + next.length - line.length),
  };
}

/** Ticks or unticks the checklist item on one line. */
export function toggleCheck(text: string, lineIndex: number): string {
  const lines = text.split('\n');
  const line = lines[lineIndex] ?? '';
  if (line.startsWith('☐ ')) lines[lineIndex] = `☑ ${line.slice(2)}`;
  else if (line.startsWith('☑ ')) lines[lineIndex] = `☐ ${line.slice(2)}`;
  return lines.join('\n');
}

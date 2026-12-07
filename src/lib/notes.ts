/**
 * Pure note logic, deliberately free of any React Native import so it can be
 * unit-tested on plain Node. Reading and writing live in notesStore.ts.
 *
 * Notes are held on the device: the backend has no notes endpoint, so a note
 * written here stays in this browser or this app install.
 */

export interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export const NOTES_KEY = 'canaresai.notes';

/** Guards against a corrupted or half-written store rather than throwing. */
export function parseNotes(raw: string | null): Note[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  return parsed
    .filter((n): n is Record<string, unknown> => typeof n === 'object' && n !== null)
    .map((n) => ({
      id: typeof n.id === 'string' ? n.id : newNoteId(),
      title: typeof n.title === 'string' ? n.title : '',
      body: typeof n.body === 'string' ? n.body : '',
      createdAt: typeof n.createdAt === 'string' ? n.createdAt : new Date().toISOString(),
      updatedAt: typeof n.updatedAt === 'string' ? n.updatedAt : new Date().toISOString(),
    }))
    .filter((n) => n.title.trim().length > 0 || n.body.trim().length > 0);
}

export function newNoteId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Newest edit first — the one you are most likely to want next. */
export function sortNotes(notes: Note[]): Note[] {
  return [...notes].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function upsertNote(notes: Note[], note: Note): Note[] {
  const i = notes.findIndex((n) => n.id === note.id);
  if (i === -1) return sortNotes([note, ...notes]);
  const next = [...notes];
  next[i] = note;
  return sortNotes(next);
}

export function removeNote(notes: Note[], id: string): Note[] {
  return notes.filter((n) => n.id !== id);
}

/** A note with no title shows the first line of its body instead. */
export function noteHeading(note: Note): string {
  const title = note.title.trim();
  if (title) return title;
  const firstLine = note.body.trim().split('\n')[0] ?? '';
  if (!firstLine) return 'Untitled note';
  return firstLine.length > 60 ? `${firstLine.slice(0, 60)}…` : firstLine;
}

export function notePreview(note: Note): string {
  // Skip the line already used as the heading when there is no title.
  const lines = note.body.trim().split('\n');
  const rest = note.title.trim() ? lines : lines.slice(1);
  const text = rest.join(' ').trim();
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

export function matchesQuery(note: Note, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return note.title.toLowerCase().includes(q) || note.body.toLowerCase().includes(q);
}

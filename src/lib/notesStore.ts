import { storage } from './storage';
import { NOTES_KEY, parseNotes, sortNotes, type Note } from './notes';

/** Reads and writes the device-local note store. */

export async function loadNotes(): Promise<Note[]> {
  return sortNotes(parseNotes(await storage.get(NOTES_KEY)));
}

export async function saveNotes(notes: Note[]): Promise<void> {
  await storage.set(NOTES_KEY, JSON.stringify(notes));
}

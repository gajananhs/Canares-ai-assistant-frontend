/** How a contact looks wherever contacts are listed: the Calls screen and "Send to contacts". */

/** The index strip beside a contact list, favourites first and "#" last. */
export const CONTACT_INDEX_LETTERS = ['☆', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''), '#'];

/** Solid colours with a white initial, as a phone's own Contacts app draws them. */
const AVATAR_PALETTE: { bg: string; fg: string }[] = [
  '#E58F45', '#5C94E6', '#4CBB5B', '#3BBD8F', '#3AAEBF', '#45AAE6', '#B675E6', '#E66F65',
].map((bg) => ({ bg, fg: '#FFFFFF' }));

/** A stable hash of the name keeps each contact on one colour. */
export function avatarColorsFor(name: string): { bg: string; fg: string } {
  const trimmed = name.trim();
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

/** The letter a contact is grouped under, "#" for a name that doesn't start with A-Z. */
export function indexLetterFor(name: string): string {
  const first = name.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : '#';
}

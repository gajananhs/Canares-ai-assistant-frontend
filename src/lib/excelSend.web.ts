/** Personal reminders and call pitches from an Excel sheet — web only. */
import { broadcasts } from '../api/endpoints';
import { SAMPLE } from './contactsExcel.web';

export type SheetKind = 'reminder' | 'pitch';
type Channel = 'call' | 'whatsapp';
interface Row {
  name: string;
  phoneNumber: string;
  message: string;
  at: string | null;
  via: Channel[];
}

const pad = (n: number) => String(n).padStart(2, '0');

export async function downloadSheetFormat(kind: SheetKind): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const titles = [
    'Name',
    'Mobile number',
    kind === 'pitch' ? 'Call pitch' : 'Reminder message',
    'Date (DD-MM-YYYY)',
    'Time (24h HH:MM)',
    ...(kind === 'reminder' ? ['Send by (Call / WhatsApp / Both)'] : []),
  ];
  // Everything is kept as text, so Excel never rewrites a number or a date.
  const text = { value: '', type: String, format: '@' };
  const rows = [
    titles.map((value) => ({ value, fontWeight: 'bold' as const })),
    [
      `${SAMPLE}Ravi Kumar`,
      '9876543210',
      kind === 'pitch'
        ? 'Hello Ravi, we have a new offer on our pipe fittings. Would you like the details?'
        : 'Your payment is due on Friday.',
      '15-01-2027',
      '10:30',
      ...(kind === 'reminder' ? ['Call'] : []),
    ].map((value) => ({ ...text, value })),
    ...Array.from({ length: 199 }, () => titles.map(() => text)),
  ];
  const widths = [24, 18, 60, 20, 18, 32].slice(0, titles.length);
  await writeXlsxFile(rows, { columns: widths.map((width) => ({ width })) }).toFile(
    kind === 'pitch' ? 'call-pitch-format.xlsx' : 'reminder-format.xlsx'
  );
}

function pickFile(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx';
    input.oncancel = () => resolve(null);
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

/** A date cell, or DD-MM-YYYY (also with / or .) or YYYY-MM-DD typed as text. */
function readDate(cell: unknown): [number, number, number] | null {
  if (cell instanceof Date) return [cell.getUTCFullYear(), cell.getUTCMonth() + 1, cell.getUTCDate()];
  const parts = String(cell).trim().split(/[-/.]/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n))) return null;
  const [year, month, day] = parts[0] > 31 ? parts : [parts[2], parts[1], parts[0]];
  const check = new Date(year, month - 1, day);
  return year > 2000 && check.getMonth() === month - 1 && check.getDate() === day ? [year, month, day] : null;
}

/** A time cell, or "17:30" / "5:30 pm" typed as text. */
function readTime(cell: unknown): [number, number] | null {
  if (cell instanceof Date) return [cell.getUTCHours(), cell.getUTCMinutes()];
  if (typeof cell === 'number' && cell >= 0 && cell < 1) {
    const minutes = Math.round(cell * 1440);
    return [Math.floor(minutes / 60), minutes % 60];
  }
  const match = /^(\d{1,2})[:.](\d{2})\s*(am|pm)?$/i.exec(String(cell).trim());
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (match[3]) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match[3].toLowerCase() === 'pm' ? 12 : 0);
  }
  return hour < 24 && minute < 60 ? [hour, minute] : null;
}

async function readRows(file: File, kind: SheetKind): Promise<{ rows: Row[]; problems: string[] }> {
  const { readSheet } = await import('read-excel-file/browser');
  const [header = [], ...body] = await readSheet(file);
  const titles = header.map((cell) => String(cell ?? '').toLowerCase());
  const find = (pattern: RegExp) => titles.findIndex((title) => pattern.test(title));
  const columns = {
    name: find(/name/),
    phone: find(/mobile|phone|number/),
    message: find(/pitch|message|reminder/),
    date: find(/^date/),
    time: find(/^time/),
    via: find(/send by|via/),
  };
  if (columns.name < 0 || columns.phone < 0 || columns.message < 0) {
    throw new Error('Use the downloaded format: the first row needs its headings.');
  }

  const rows: Row[] = [];
  const problems: string[] = [];
  body.forEach((cells, index) => {
    const cell = (column: number): unknown => (column < 0 ? '' : cells[column] ?? '');
    const word = (column: number) => String(cell(column)).trim();
    const name = word(columns.name);
    const phoneNumber = word(columns.phone);
    const message = word(columns.message);
    if (name.startsWith(SAMPLE) || (!name && !phoneNumber && !message)) return;

    const wrong = (why: string) => problems.push(`Row ${index + 2}: ${why}`);
    const digits = phoneNumber.replace(/\D/g, '').length;
    if (!name) return wrong('name is missing');
    if (digits < 10 || digits > 15) return wrong('invalid mobile number');
    if (!message) return wrong(kind === 'pitch' ? 'call pitch is missing' : 'message is missing');
    if (message.length > 500) return wrong('message is over 500 characters');

    let at: string | null = null;
    if (word(columns.date) || word(columns.time)) {
      const now = new Date();
      const date = word(columns.date)
        ? readDate(cell(columns.date))
        : ([now.getFullYear(), now.getMonth() + 1, now.getDate()] as const);
      const time = word(columns.time) ? readTime(cell(columns.time)) : null;
      if (!date) return wrong('date should be like 15-01-2027');
      if (!time) return wrong('time should be like 17:30');
      const due = new Date(date[0], date[1] - 1, date[2], time[0], time[1]);
      if (due.getTime() < now.getTime() - 60_000) {
        return wrong(`${pad(due.getDate())}-${pad(due.getMonth() + 1)}-${due.getFullYear()} ${pad(time[0])}:${pad(time[1])} has already passed`);
      }
      at = due.toISOString();
    }

    const by = word(columns.via).toLowerCase();
    let via: Channel[] = ['call'];
    if (kind === 'reminder' && by) {
      const both = by.includes('both');
      via = [
        ...(both || by.includes('call') ? (['call'] as const) : []),
        ...(both || by.includes('whatsapp') ? (['whatsapp'] as const) : []),
      ];
      if (!via.length) return wrong('"Send by" should be Call, WhatsApp or Both');
    }
    rows.push({ name, phoneNumber, message, at, via });
  });
  return { rows, problems };
}

/** Reads the sheet, asks before anything is sent, then hands it to the server. */
export async function uploadSheet(kind: SheetKind): Promise<void> {
  try {
    const file = await pickFile();
    if (!file) return;
    const { rows, problems } = await readRows(file, kind);
    if (problems.length) {
      const more = problems.length > 10 ? `\n…and ${problems.length - 10} more.` : '';
      window.alert(`Nothing was sent. Correct these and upload again:\n${problems.slice(0, 10).join('\n')}${more}`);
      return;
    }
    if (!rows.length) {
      window.alert('No rows found in this file.');
      return;
    }
    const calls = rows.filter((r) => r.via.includes('call')).length;
    const messages = rows.filter((r) => r.via.includes('whatsapp')).length;
    const later = rows.filter((r) => r.at).length;
    const what = [calls && `${calls} call${calls === 1 ? '' : 's'}`, messages && `${messages} WhatsApp`].filter(Boolean).join(' and ');
    const ok = window.confirm(
      `Send ${what}?\n${rows.length - later} now, ${later} at their set time.\n\nFirst: ${rows[0].name} — ${rows[0].message}`
    );
    if (!ok) return;
    const { scheduled, contactsAdded } = await broadcasts.sendSheet({ kind, rows });
    window.alert(
      `${scheduled} scheduled, ${contactsAdded} new contacts saved.\nTrack or cancel them in Calls → Groups → Send to contacts → Recent sends.`
    );
  } catch (err) {
    window.alert(err instanceof Error ? err.message : 'Could not upload the file.');
  }
}

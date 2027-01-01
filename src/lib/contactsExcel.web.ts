/** Bulk contacts by Excel — web only (see contactsExcel.ts for the phone). */
export interface ContactRow {
  name: string;
  phoneNumber: string;
  notes: string;
}

/** Marks the example row in a downloaded sheet, which is never uploaded. */
export const SAMPLE = 'Sample - ';

/** Downloads the sheet to fill in, with one example row. */
export async function downloadContactsFormat(): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const head = (value: string) => ({ value, fontWeight: 'bold' as const });
  // Numbers are kept as text, so Excel shows them as typed.
  const text = { value: '', type: String, format: '@' };
  const rows = [
    [head('Name'), head('Mobile number'), head('Notes (optional)')],
    [
      { value: `${SAMPLE}Ravi Kumar`, type: String },
      { ...text, value: '9876543210' },
      { value: 'Dealer, Mysuru', type: String },
    ],
    ...Array.from({ length: 499 }, () => [null, text, null]),
  ];
  await writeXlsxFile(rows, { columns: [{ width: 28 }, { width: 20 }, { width: 36 }] }).toFile('contacts-format.xlsx');
}

/** Asks for an .xlsx file and reads its rows. Nothing chosen resolves to null. */
export function pickContactsFile(): Promise<ContactRow[] | null> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx';
    input.oncancel = () => resolve(null);
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      readRows(file).then(resolve, reject);
    };
    input.click();
  });
}

async function readRows(file: File): Promise<ContactRow[]> {
  const { readSheet } = await import('read-excel-file/browser');
  const [header = [], ...body] = await readSheet(file);
  const titles = header.map((cell) => String(cell ?? '').toLowerCase());
  const find = (pattern: RegExp) => titles.findIndex((title) => pattern.test(title));
  const name = find(/name/);
  const phone = find(/mobile|phone|number/);
  const notes = find(/note/);
  if (name < 0 || phone < 0) throw new Error('The first row needs "Name" and "Mobile number" headings.');
  const value = (row: unknown[], column: number) => (column < 0 ? '' : String(row[column] ?? '').trim());
  // Empty rows are kept, so the row numbers reported back match the sheet.
  const rows = body.map((row) =>
    value(row, name).startsWith(SAMPLE)
      ? { name: '', phoneNumber: '', notes: '' }
      : { name: value(row, name), phoneNumber: value(row, phone), notes: value(row, notes) }
  );
  while (rows.length && !rows[rows.length - 1].name && !rows[rows.length - 1].phoneNumber) rows.pop();
  return rows;
}

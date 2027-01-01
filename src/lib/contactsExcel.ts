/** Excel upload is offered on the web only; the real code is contactsExcel.web.ts. */
export interface ContactRow {
  name: string;
  phoneNumber: string;
  notes: string;
}

export async function downloadContactsFormat(): Promise<void> {}

export async function pickContactsFile(): Promise<ContactRow[] | null> {
  return null;
}

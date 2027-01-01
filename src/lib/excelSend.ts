/** Excel upload is offered on the web only; the real code is excelSend.web.ts. */
export type SheetKind = 'reminder' | 'pitch';

export async function downloadSheetFormat(_kind: SheetKind): Promise<void> {}

export async function uploadSheet(_kind: SheetKind): Promise<void> {}

import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';

/**
 * Shared by every screen that can attach a document (Documents tab, the
 * Assistant tab's composer) so the same picker behaviour, size limit and
 * upload-form shape apply wherever a file comes in — one upload pipeline,
 * several entry points.
 */

/** Must match the backend's multer limit (documents.routes.js: 25 * 1024 * 1024) —
 *  checked client-side so a too-large file fails fast with a plain
 *  explanation instead of after a slow upload attempt, ending in the
 *  backend's own 413. */
export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

export function humanSize(bytes?: number): string {
  if (!bytes) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export type PickedDocument = DocumentPicker.DocumentPickerAsset;

/**
 * Opens the native file/document picker. Returns null if the person
 * cancelled (not an error). Throws only on a real failure from the native
 * picker/SAF layer itself (provider crashed, storage permission revoked at
 * the OS level mid-pick, etc).
 *
 * No `type` filter: every format this is meant to support (PDF, DOCX, DOC,
 * TXT, CSV, Markdown, images) is already reachable through Android's own
 * "Browse" / provider chooser when nothing restricts it; adding one would
 * only narrow what shows, never fix an upload issue.
 */
export async function pickDocument(): Promise<PickedDocument | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets?.length) return null;
  return picked.assets[0];
}

/** Null when the asset is over MAX_UPLOAD_BYTES; the message to show otherwise. */
export function sizeLimitError(asset: PickedDocument): string | null {
  if (typeof asset.size === 'number' && asset.size > MAX_UPLOAD_BYTES) {
    return `"${asset.name}" is ${humanSize(asset.size)}, which is over the ${humanSize(MAX_UPLOAD_BYTES)} limit. Choose a smaller file.`;
  }
  return null;
}

/**
 * Builds the multipart form POST /documents/upload expects. Returns null
 * only on web, when the picker's asset has no readable File object — there
 * is nothing to upload in that case.
 */
export function buildUploadForm(asset: PickedDocument): FormData | null {
  const form = new FormData();
  if (Platform.OS === 'web') {
    // On web the picker exposes the real File object.
    const file = (asset as unknown as { file?: File }).file;
    if (!file) return null;
    form.append('file', file, asset.name);
  } else {
    // React Native's FormData takes a {uri,name,type} descriptor.
    form.append('file', {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType ?? 'application/octet-stream',
    } as unknown as Blob);
  }
  return form;
}

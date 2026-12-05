import React, { useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { ApiError } from '../../src/api/client';
import { documents as documentsApi } from '../../src/api/endpoints';
import { entityId, type DocumentItem } from '../../src/api/types';
import { Body, Button, Card, Empty, ErrorNote, H2, Loading, Pill } from '../../src/components/ui';
import { describeError } from '../../src/lib/errorText';
import { useApi } from '../../src/lib/useApi';
import { colors, spacing, type } from '../../src/theme';

/**
 * The backend stores whatever the provider said, which for Gemini is a raw
 * JSON blob. describeError already maps those, so a failed document says
 * something a person can act on instead of showing the payload.
 */
function failureText(message?: string | null): string | null {
  if (!message) return null;
  if (message === 'Stored object not found') {
    return 'The uploaded file is no longer on the server — it was lost when the backend restarted. Upload it again.';
  }
  return describeError('DOCUMENT_FAILED', message, 'Processing failed. Try Analyze again.');
}

function humanSize(bytes?: number): string {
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

export default function Documents() {
  const list = useApi<DocumentItem[]>(() => documentsApi.list(), []);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Picks a file and posts it as multipart/form-data to /documents/upload. */
  async function pickAndUpload() {
    setError(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets?.length) return;

      const asset = picked.assets[0];
      const form = new FormData();

      if (Platform.OS === 'web') {
        // On web the picker exposes the real File object.
        const file = (asset as unknown as { file?: File }).file;
        if (!file) {
          setError('Could not read the selected file.');
          return;
        }
        form.append('file', file, asset.name);
      } else {
        // React Native's FormData takes a {uri,name,type} descriptor.
        form.append('file', {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType ?? 'application/octet-stream',
        } as unknown as Blob);
      }

      setUploading(true);
      await documentsApi.upload(form);
      await list.reload({ silent: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function analyze(doc: DocumentItem) {
    setError(null);
    try {
      await documentsApi.analyze(entityId(doc));
      await list.reload({ silent: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not start analysis.');
    }
  }

  async function remove(doc: DocumentItem) {
    setError(null);
    try {
      await documentsApi.remove(entityId(doc));
      await list.reload({ silent: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the document.');
    }
  }

  if (list.loading) return <Loading label="Loading documents…" />;

  const docs = list.data ?? [];

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={() => list.reload({ silent: true })} />}
    >
      <Card>
        <H2>Upload a document</H2>
        <Body muted>PDFs, images and Office files go to the backend for OCR and AI analysis.</Body>
        <View style={{ height: spacing.md }} />
        <ErrorNote message={error ?? list.error} />
        <Button title="Choose file" onPress={pickAndUpload} loading={uploading} size="small" />
      </Card>

      <Card>
        <H2>Library</H2>
        {docs.length === 0 ? (
          <Empty title="No documents yet" hint="Upload one to get started." />
        ) : (
          docs.map((doc, i) => (
            <View key={entityId(doc) || String(i)} style={styles.row}>
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>
                  {doc.originalName ?? doc.name ?? doc.fileName ?? 'Untitled'}
                </Text>
                <Text style={styles.rowMeta}>
                  {humanSize(doc.fileSizeBytes ?? doc.sizeBytes)}
                  {doc.mimeType ? ` · ${doc.mimeType}` : ''}
                  {doc.createdAt ? ` · ${new Date(doc.createdAt).toLocaleDateString()}` : ''}
                </Text>

                {/* A bare "failed" badge leaves the user guessing; the API
                    already says why, so show it. */}
                {doc.status === 'failed' && failureText(doc.errorMessage) ? (
                  <Text style={styles.rowError}>{failureText(doc.errorMessage)}</Text>
                ) : null}
                <View style={styles.rowActions}>
                  <Text style={styles.action} onPress={() => analyze(doc)}>
                    Analyze
                  </Text>
                  <Text style={[styles.action, styles.actionDanger]} onPress={() => remove(doc)}>
                    Delete
                  </Text>
                </View>
              </View>
              {doc.status ? (
                <Pill
                  text={doc.status}
                  tone={
                    doc.status === 'completed'
                      ? 'good'
                      : doc.status === 'failed'
                        ? 'bad'
                        : 'warn'
                  }
                />
              ) : null}
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowMeta: { ...type.small, color: colors.textMuted },
  rowError: { ...type.small, color: colors.dangerText, marginTop: spacing.xs },
  rowActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.sm },
  action: { ...type.small, color: colors.blue500, fontWeight: '600' },
  actionDanger: { color: colors.danger },
});

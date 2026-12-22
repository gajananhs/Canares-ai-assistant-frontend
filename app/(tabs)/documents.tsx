import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Text } from '../../src/components/Text';
import Svg, { Line, Path } from 'react-native-svg';
import Swipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import Animated, { interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { ApiError } from '../../src/api/client';
import { friendlyError } from '../../src/lib/errors';
import { buildUploadForm, humanSize, pickDocument, sizeLimitError } from '../../src/lib/documentUpload';
import { documents as documentsApi } from '../../src/api/endpoints';
import { entityId, type DocumentItem } from '../../src/api/types';
import { useNavigation, useRouter } from 'expo-router';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  Empty,
  ErrorNote,
  FileExcelIcon,
  FileImageIcon,
  FilePdfIcon,
  FileWordIcon,
  IconTile,
  Loading,
  Pill,
  PlusIcon,
  SegmentedToggle,
  useFabBottomOffset,
} from '../../src/components/ui';
import { describeError } from '../../src/lib/errorText';
import { usePoll } from '../../src/lib/usePoll';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type } from '../../src/theme';

/** Plain outline trash can, for the bulk-delete bar shown during selection —
 *  same glyph the Reminders tab's own multi-select bar uses. */
function TrashGlyph({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M5 7h14M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-9 0 1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line x1={10} y1={11} x2={10} y2={17} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Line x1={14} y1={11} x2={14} y2={17} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** The blue "send to the assistant" panel revealed by swiping a document
 *  card to the right — see attachToChat below. The swipe itself attaches as
 *  soon as it passes its threshold (onSwipeableWillOpen at the call site);
 *  `onPress` is a second, independent path to the same result — tapping the
 *  revealed panel calls it directly, so attaching never depends solely on
 *  the swipe gesture's own release event firing. */
function SwipeAttachAction({ progress, onPress }: { progress: SharedValue<number>; onPress: () => void }) {
  const style = useAnimatedStyle(() => ({ opacity: interpolate(progress.value, [0, 1], [0, 1], 'clamp') }));
  return (
    <Animated.View style={[styles.swipeAttach, style]}>
      <Pressable onPress={onPress} style={styles.swipeAttachHit} hitSlop={8}>
        <Text style={styles.swipeAttachText}>💬 Ask Assistant</Text>
      </Pressable>
    </Animated.View>
  );
}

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
  return describeError('DOCUMENT_FAILED', message, 'Processing failed. Try retrying it.');
}

/** Purely cosmetic: picks a leading glyph for the file-type icon tile. Never affects upload/processing logic. */
function fileIcon(doc: DocumentItem): string | React.ReactNode {
  const mime = doc.mimeType ?? '';
  const name = doc.originalName ?? doc.name ?? doc.fileName ?? '';
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) return <FilePdfIcon />;
  if (mime.startsWith('image/')) return <FileImageIcon />;
  if (mime.includes('zip') || /\.(zip|rar|7z)$/i.test(name)) return '🗜';
  if (mime.includes('word') || /\.(docx?|rtf)$/i.test(name)) return <FileWordIcon />;
  if (mime.includes('sheet') || mime.includes('csv') || /\.(xlsx?|csv)$/i.test(name)) return <FileExcelIcon />;
  return '📄';
}

/**
 * The blue "Ask Assistant" panel's own rendered width (styles.swipeAttach.width)
 * — shared with SWIPE_TRIGGER_DISTANCE below so the two can never drift
 * apart again (see that constant's comment, and the matching one in
 * reminders.tsx, for why they must stay linked).
 */
const SWIPE_ATTACH_PANEL_WIDTH = 136;

/**
 * Swipeable's `overshootLeft={false}` caps how far the panel can ever look
 * open at the panel's own rendered width (SWIPE_ATTACH_PANEL_WIDTH) — no
 * matter how much further the real drag continues, the panel stops moving
 * once it's fully revealed. But `leftThreshold` below is compared against
 * the gesture's RAW, uncapped drag distance, not the visual one — so a
 * previous version of this constant (20% of the window's width) was fine on
 * a narrow phone screen, where 20% comes out smaller than the panel, but on
 * a wide desktop/web browser window, 20% of the window (e.g. ~256px on a
 * 1280px-wide window) is well past where the panel caps out (136px): the
 * panel looks fully revealed, the natural thing to do is let go right then,
 * and that release lands short of the real threshold — so it silently
 * snaps back without ever attaching. Tying this to the panel's own width
 * instead means "looks fully open" and "will attach on release" are always
 * the same point, on any screen size.
 */
const SWIPE_TRIGGER_DISTANCE = Math.round(SWIPE_ATTACH_PANEL_WIDTH * 0.6);

type DocTypeFilter = 'all' | 'pdf' | 'img' | 'docx' | 'xlsx';

/** Same mime/extension checks fileIcon uses, bucketed into the header
 *  filter's four categories (plus "all"). Anything not recognized — a zip,
 *  a plain text file — simply doesn't match any filter but "all". */
function fileCategory(doc: DocumentItem): DocTypeFilter | 'other' {
  const mime = doc.mimeType ?? '';
  const name = doc.originalName ?? doc.name ?? doc.fileName ?? '';
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (mime.startsWith('image/')) return 'img';
  if (mime.includes('word') || /\.(docx?|rtf)$/i.test(name)) return 'docx';
  if (mime.includes('sheet') || mime.includes('csv') || /\.(xlsx?|csv)$/i.test(name)) return 'xlsx';
  return 'other';
}

export default function Documents() {
  const list = useApi<DocumentItem[]>(() => documentsApi.list(), []);
  const contentWidth = useContentWidth();
  const fabBottomOffset = useFabBottomOffset();
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  /** Fraction 0–1 while a file is actually transferring; null the rest of the time. */
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<DocTypeFilter>('all');
  /** One Swipeable ref per visible row, keyed by document id — so a swipe
   *  that attaches a document can spring the card back closed immediately
   *  (see the Swipeable below) instead of leaving it sitting open behind
   *  whatever's revealed underneath. */
  const swipeRefs = useRef<Record<string, SwipeableMethods | null>>({});

  /** Long-press multi-select, same pattern as the Reminders tab: long-press
   *  a card to start, a Cancel/Select all header with a running count, and
   *  a Delete bar at the bottom. Replaces the single per-row Delete button. */
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  function startSelecting(id: string) {
    setSelectionMode(true);
    setSelectedIds(new Set([id]));
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function cancelSelection() {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }

  function selectAll() {
    setSelectedIds(new Set(filteredDocs.map((d) => entityId(d))));
  }

  async function deleteSelected() {
    if (selectedIds.size === 0) return;
    setBulkDeleting(true);
    setError(null);
    try {
      await Promise.all([...selectedIds].map((id) => documentsApi.remove(id)));
      await list.reload({ silent: true });
      cancelSelection();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete some documents.');
    } finally {
      setBulkDeleting(false);
    }
  }

  /** Swiping a document card right hands it to the Assistant tab's composer
   *  as an attachment — the document is already uploaded, so this only
   *  passes its id (plus enough metadata to show the attachment chip right
   *  away) rather than re-uploading it; see the matching effect in
   *  app/(tabs)/index.tsx that turns these params into its own `attachment`
   *  state. */
  function attachToChat(doc: DocumentItem) {
    const id = entityId(doc);
    if (!id) return;
    router.push({
      pathname: '/(tabs)',
      params: {
        attachDocId: id,
        attachDocName: doc.originalName ?? doc.name ?? doc.fileName ?? 'Document',
        attachDocMime: doc.mimeType ?? '',
        attachDocSize: String(doc.fileSizeBytes ?? doc.sizeBytes ?? ''),
        attachDocStatus: doc.status ?? '',
      },
    });
  }

  // Replaces the plain "Library" title with a file-type switch, centred in
  // the header the same way Assistant's Chat/Task history toggle is.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      // Swapped for the Cancel / "N selected" / Select all row while a
      // long-press has started multi-select — same single-row slot Calls'
      // own search field takes over, rather than stacking a second control
      // under the file-type switch.
      headerTitle: () =>
        selectionMode ? (
          <View style={styles.selectionHeaderRow}>
            <Pressable accessibilityRole="button" onPress={cancelSelection} hitSlop={8}>
              <Text style={styles.selectionHeaderAction}>Cancel</Text>
            </Pressable>
            <Text style={styles.selectionHeaderCount}>{selectedIds.size} selected</Text>
            <Pressable accessibilityRole="button" onPress={selectAll} hitSlop={8}>
              <Text style={styles.selectionHeaderAction}>Select all</Text>
            </Pressable>
          </View>
        ) : (
          <SegmentedToggle
            options={[
              { value: 'all', label: 'All' },
              { value: 'pdf', label: 'PDF' },
              { value: 'img', label: 'IMG' },
              { value: 'docx', label: 'DOCX' },
              { value: 'xlsx', label: 'XLSX' },
            ]}
            value={typeFilter}
            onChange={setTypeFilter}
          />
        ),
    });
  }, [navigation, typeFilter, selectionMode, selectedIds]);

  const docsForPoll = list.data ?? [];
  const hasPendingDocs = docsForPoll.some((d) => d.status === 'queued' || d.status === 'processing');
  // The backend already pushes queued → processing → completed/failed through
  // the document worker; there is no socket client in this app (see
  // usePoll.ts), so the existing poll-while-something-is-pending pattern
  // (whatsapp.tsx, index.tsx) is reused here instead of adding one.
  usePoll(() => list.reload({ silent: true }), 4000, hasPendingDocs);

  /** Picks a file and posts it as multipart/form-data to /documents/upload. */
  async function pickAndUpload() {
    setError(null);
    let asset: Awaited<ReturnType<typeof pickDocument>>;
    try {
      asset = await pickDocument();
    } catch (err) {
      // A real failure from the native picker/SAF layer itself (provider
      // crashed, storage permission revoked at the OS level mid-pick, etc.)
      // — distinct from the person just cancelling, which never throws.
      setError(err instanceof Error ? `Could not open the file picker. (${err.name}: ${err.message})` : 'Could not open the file picker.');
      return;
    }
    if (!asset) return;

    const sizeError = sizeLimitError(asset);
    if (sizeError) {
      setError(sizeError);
      return;
    }

    try {
      const form = buildUploadForm(asset);
      if (!form) {
        setError('Could not read the selected file.');
        return;
      }

      setUploading(true);
      setUploadProgress(0);
      await documentsApi.upload(form, (fraction) => setUploadProgress(fraction));
      await list.reload({ silent: true });
    } catch (err) {
      // The generic "Cannot reach..." message alone has never been enough to
      // diagnose this on a release build, where __DEV__ is false and the
      // console.warn in client.ts never fires — this is the one place a
      // person actually sees the result, so the real native error (when we
      // have one) needs to ride along in the visible text, not just a log.
      const underlying =
        err instanceof ApiError && err.details && typeof err.details === 'object' && 'underlying' in err.details
          ? String((err.details as { underlying?: unknown }).underlying)
          : null;
      const base = err instanceof ApiError ? err.message : 'Upload failed.';
      setError(underlying ? `${base} (${underlying})` : base);
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  /**
   * Re-runs extraction/summarization on the backend — for a document stuck
   * in `failed`, or an image to be read afresh ("Re-read"). It is the
   * existing, already-safe retry path (documentsService
   * .triggerAnalysis → re-enqueues the same idempotent worker job that ran on
   * upload; it clears and rewrites pages/chunks/analysis rather than
   * appending to them, so running it again can't duplicate anything).
   */
  async function retryProcessing(doc: DocumentItem) {
    const id = entityId(doc);
    if (!id) return;
    setError(null);
    setRetryingId(id);
    try {
      await documentsApi.analyze(id);
      await list.reload({ silent: true });
    } catch (err) {
      setError(friendlyError(err, 'Could not restart processing for this document.'));
    } finally {
      setRetryingId(null);
    }
  }

  /**
   * React Native's own Blob (what `response.blob()` in fetchPrivateFile
   * actually returns here — a thin native-backed object, not a browser
   * Blob) has no `arrayBuffer()` or `text()` method at all; calling either
   * throws a plain TypeError. That's why every native "view" used to fail
   * with the same generic message regardless of file type: it never got
   * past reading the blob's own bytes, let alone to the viewer/share step
   * this comment used to only describe failing. `FileReader.readAsDataURL`
   * is RN's actual supported way to read one, so this reads it that way and
   * hands back just the base64 payload (stripping the "data:<mime>;base64,"
   * prefix), which expo-file-system's `File.write` accepts directly via its
   * own `{ encoding: 'base64' }` — no extra decode/re-encode round trip.
   */
  function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error ?? new Error('Could not read the downloaded file.'));
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string') {
          reject(new Error('Could not read the downloaded file.'));
          return;
        }
        const comma = result.indexOf(',');
        resolve(comma === -1 ? result : result.slice(comma + 1));
      };
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Opens the document's own stored file. On web this is a new tab (a
   * browser can already render a PDF/image from a blob URL). On native
   * there is no DOM to hand a blob to, so the bytes are written to a local
   * cache file first, then handed to the OS's own viewer (Quick Look on
   * iOS, an ACTION_VIEW intent on Android via expo-file-system's
   * `preview()`), falling back to the share sheet for any file type the
   * device has no built-in viewer for.
   */
  async function view(doc: DocumentItem) {
    const id = entityId(doc);
    setError(null);
    try {
      const { blob, contentType, fileName } = await documentsApi.content(id);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank');
        // The new tab holds its own reference to the blob; revoking straight
        // away would blank a slow-to-load PDF before it has read the bytes.
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return;
      }
      const rawName = fileName ?? doc.originalName ?? doc.name ?? doc.fileName ?? 'document';
      // Strip characters a filesystem path can't carry — the backend's own
      // name is free text, not a sanitized file name.
      const safeName = rawName.replace(/[\\/:*?"<>|]+/g, '_');
      const base64 = await blobToBase64(blob);
      const file = new File(Paths.cache, safeName);
      file.create({ overwrite: true });
      await file.write(base64, { encoding: 'base64' });
      try {
        await file.preview({ title: safeName });
      } catch {
        // No viewer registered for this file type (or platform) — offer
        // the share sheet instead, which lets the person pick any app that
        // can open it (Drive, a PDF reader, Photos, …).
        if (!(await Sharing.isAvailableAsync())) {
          throw new Error('No app on this device can open this file.');
        }
        await Sharing.shareAsync(file.uri, {
          dialogTitle: safeName,
          mimeType: contentType ?? file.type ?? undefined,
        });
      }
    } catch (err) {
      // friendlyError only has real detail for an ApiError (the content
      // fetch failing) — everything past that point above is a plain
      // native/file-system exception, where the message itself is the only
      // diagnostic there is, and friendlyError would otherwise discard it
      // entirely (its non-ApiError branch returns just the fallback text).
      // That's what made the last native viewer bug look identical however
      // it actually failed — showing it here instead, so a real failure
      // reason survives onto the screen, not just the generic fallback.
      const detail = err instanceof ApiError ? null : err instanceof Error ? err.message : String(err);
      setError(
        detail ? `Could not open the document. (${detail})` : friendlyError(err, 'Could not open the document.')
      );
    }
  }

  if (list.loading) return <Loading label="Loading documents…" />;

  const docs = list.data ?? [];
  const filteredDocs = typeFilter === 'all' ? docs : docs.filter((d) => fileCategory(d) === typeFilter);

  return (
    <View style={styles.root}>
    <ScrollView
      contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: fabBottomOffset + 88 }]}
      refreshControl={<RefreshControl refreshing={list.refreshing} onRefresh={() => list.reload({ silent: true })} />}
    >
      <ErrorNote message={error ?? list.error} />
      {uploading ? (
        <View style={styles.progressWrap}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.round((uploadProgress ?? 0) * 100)}%` },
              ]}
            />
          </View>
          <Text style={styles.progressLabel}>
            {uploadProgress && uploadProgress > 0
              ? `Uploading… ${Math.round(uploadProgress * 100)}%`
              : 'Uploading…'}
          </Text>
        </View>
      ) : null}

      {/* The list sits straight on the page — same white, no card frame
          around it — as a plain list of files. No title: the header's
          All/PDF/IMG/DOCX/XLSX switch leads instead. */}
      <View>
        {docs.length === 0 ? null : filteredDocs.length === 0 ? (
          <Empty title="Nothing matches" hint="Try a different filter." />
        ) : (
          filteredDocs.map((doc, i) => {
            const id = entityId(doc) || String(i);
            const selected = selectedIds.has(id);

            // No separate Delete button any more: tapping the card's icon
            // or title opens the file, long-pressing it starts the same
            // multi-select-and-delete flow Reminders uses, and swiping it
            // right hands it to the Assistant's composer as an attachment.
            // The View/Analyze/Retry/Re-read links and the follow-up
            // question box sit below that tappable block, as plain siblings
            // rather than nested inside it, so they keep working untouched.
            const row = (
              <View style={styles.row}>
                <Pressable
                  delayLongPress={350}
                  onLongPress={() => startSelecting(id)}
                  onPress={() => (selectionMode ? toggleSelected(id) : view(doc))}
                  style={({ pressed }) => [styles.rowTapArea, pressed && styles.rowPressed]}
                >
                  <IconTile
                    icon={fileIcon(doc)}
                    tone={doc.status === 'completed' ? 'good' : doc.status === 'failed' ? 'bad' : 'warn'}
                  />
                </Pressable>
                <View style={styles.rowMain}>
                  <Pressable
                    delayLongPress={350}
                    onLongPress={() => startSelecting(id)}
                    onPress={() => (selectionMode ? toggleSelected(id) : view(doc))}
                    style={({ pressed }) => [pressed && styles.rowPressed]}
                  >
                    <Text style={styles.rowTitle}>
                      {doc.originalName ?? doc.name ?? doc.fileName ?? 'Untitled'}
                    </Text>
                    <Text style={styles.rowMeta}>
                      {humanSize(doc.fileSizeBytes ?? doc.sizeBytes)}
                      {doc.mimeType ? ` · ${doc.mimeType}` : ''}
                      {doc.createdAt ? ` · ${new Date(doc.createdAt).toLocaleDateString()}` : ''}
                    </Text>

                    {doc.status === 'queued' || doc.status === 'processing' ? (
                      <Text style={styles.rowMeta}>
                        {doc.status === 'queued' ? 'Waiting to process…' : 'Extracting and summarizing…'}
                      </Text>
                    ) : null}

                    {/* A bare "failed" badge leaves the user guessing; the API
                        already says why, so show it. */}
                    {doc.status === 'failed' && failureText(doc.errorMessage) ? (
                      <Text style={styles.rowError}>{failureText(doc.errorMessage)}</Text>
                    ) : null}
                  </Pressable>

                  {/* View, Analyze and Re-read are gone — tapping the card
                      already opens the file, and Analyze/Re-read aren't
                      offered here any more. Retry processing stays: it's
                      the only way to recover a failed document. */}
                  {!selectionMode && doc.status === 'failed' ? (
                    <View style={styles.rowActions}>
                      <Text style={styles.action} onPress={() => retryProcessing(doc)}>
                        {retryingId === id ? 'Retrying…' : 'Retry processing'}
                      </Text>
                    </View>
                  ) : null}
                </View>
                {selectionMode ? (
                  <View style={[styles.selectCheckbox, selected && styles.selectCheckboxChecked]}>
                    {selected ? <Text style={styles.selectCheckmark}>✓</Text> : null}
                  </View>
                ) : doc.status ? (
                  <Pill
                    text={doc.status}
                    tone={doc.status === 'completed' ? 'good' : doc.status === 'failed' ? 'bad' : 'warn'}
                  />
                ) : null}
              </View>
            );

            return selectionMode ? (
              <View key={id}>{row}</View>
            ) : (
              <Swipeable
                key={id}
                ref={(instance) => {
                  swipeRefs.current[id] = instance;
                }}
                // friction scales up the RAW drag distance needed to reach a
                // given leftThreshold (1 = "exactly follows your finger", 2
                // = "needs twice the physical travel") — it was 2 here,
                // which silently required ~2x SWIPE_TRIGGER_DISTANCE of
                // actual finger movement to release-trigger the attach
                // below, well past where the panel's own (fixed, clamped)
                // width made the swipe already look fully revealed. That's
                // why swiping used to show the blue panel but never
                // actually attached anything.
                friction={1}
                leftThreshold={SWIPE_TRIGGER_DISTANCE}
                overshootLeft={false}
                renderLeftActions={(progress) => (
                  <SwipeAttachAction
                    progress={progress}
                    onPress={() => {
                      swipeRefs.current[id]?.close();
                      attachToChat(doc);
                    }}
                  />
                )}
                // onSwipeableOpen only fires once the open spring animation
                // actually finishes (it's dispatched from withSpring's
                // isFinished callback) — on web that completion callback can
                // simply never fire, which is exactly what silently
                // swallowed every web swipe-to-attach even after the
                // friction fix above. onSwipeableWillOpen instead fires
                // synchronously inside the pan gesture's own release
                // handler, the instant the threshold is crossed, on every
                // platform, so it can't be dropped by a flaky web animation
                // callback.
                //
                // SwipeAttachAction's own onPress above is the real belt-
                // and-suspenders fix: tapping the revealed blue panel
                // attaches directly, so this still works even if some
                // other gesture-library quirk ever keeps the release event
                // itself from firing on a given platform.
                onSwipeableWillOpen={(direction) => {
                  if (direction !== 'left') return;
                  // Springs back closed immediately rather than sitting
                  // open while the Assistant tab takes over the screen —
                  // the attach itself doesn't wait on this.
                  swipeRefs.current[id]?.close();
                  attachToChat(doc);
                }}
              >
                {row}
              </Swipeable>
            );
          })
        )}
      </View>
    </ScrollView>

      {selectionMode ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete selected documents"
          disabled={selectedIds.size === 0 || bulkDeleting}
          onPress={() => void deleteSelected()}
          style={({ pressed }) => [
            styles.bulkDeleteBar,
            { paddingBottom: spacing.md + spacing.xs },
            (selectedIds.size === 0 || bulkDeleting) && styles.bulkDeleteBarDisabled,
            pressed && selectedIds.size > 0 && !bulkDeleting && styles.bulkDeleteBarPressed,
          ]}
        >
          <TrashGlyph size={22} color={selectedIds.size === 0 ? colors.textMuted : colors.danger} />
          <Text style={[styles.bulkDeleteLabel, selectedIds.size === 0 && styles.bulkDeleteLabelMuted]}>
            {bulkDeleting ? 'Deleting…' : 'Delete'}
          </Text>
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Choose file to upload"
          onPress={pickAndUpload}
          disabled={uploading}
          style={({ pressed }) => [
            styles.fab,
            { bottom: spacing.lg },
            (pressed || uploading) && styles.fabPressed,
          ]}
        >
          <PlusIcon size={26} color={colors.blue500} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  row: {
    borderBottomWidth: 1, borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowMain: { flex: 1, gap: 2 },
  /** The icon's own tap target — no extra padding, just enough to make it
   *  (and the title block beside it) long-press/tap targets in their own
   *  right, same reasoning as rowPressed below. */
  rowTapArea: {},
  rowPressed: { opacity: 0.7 },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowMeta: { ...type.small, color: colors.textMuted },
  rowError: { ...type.small, color: colors.dangerText, marginTop: spacing.xs },
  rowActions: { flexDirection: 'row', gap: spacing.lg, marginTop: spacing.sm, justifyContent: 'flex-end' },
  action: { ...type.small, color: colors.blue500, fontWeight: '600' },
  /** The "Cancel / Select all" + running count shown in the header, in
   *  place of the file-type switch, while a long-press has started
   *  multi-select — one row, same slot Calls' own search field takes over. */
  selectionHeaderRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
  },
  selectionHeaderAction: { ...type.body, fontSize: 15, fontWeight: '600', color: colors.danger },
  selectionHeaderCount: { ...type.body, fontSize: 15, fontWeight: '600', color: colors.text },
  /** A plain square that fills red with a check mark once selected — same
   *  shape, same slot (where the status Pill normally shows), as the
   *  Reminders tab's own multi-select checkbox. */
  selectCheckbox: {
    width: 24,
    height: 24,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectCheckboxChecked: { backgroundColor: colors.danger, borderColor: colors.danger },
  selectCheckmark: { fontSize: 15, lineHeight: 17, fontWeight: '700', color: colors.textOnDark },
  /** The blue "send to the assistant" panel revealed behind a document
   *  card when it's swiped right — square-cornered like the rest of this
   *  app's status tags. A FIXED width (not flex:1, which left its natural
   *  size equal to the whole row's, forcing a near-edge-to-edge drag before
   *  Swipeable would treat it as "open" regardless of leftThreshold) — see
   *  the matching fix and comment on reminders.tsx's swipeDone style. */
  swipeAttach: {
    width: SWIPE_ATTACH_PANEL_WIDTH,
    backgroundColor: colors.blue500,
  },
  /** Fills the panel above so the whole revealed area is one tap target,
   *  not just the label — see SwipeAttachAction's onPress. */
  swipeAttachHit: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
  },
  swipeAttachText: { ...type.small, fontWeight: '700', color: colors.textOnDark, textAlign: 'center' },
  /** Replaces the FAB while selecting — a full-width bar instead of a round
   *  button, same spot Reminders' own multi-select Delete bar uses. */
  bulkDeleteBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.md,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
  },
  bulkDeleteBarPressed: { backgroundColor: colors.surfaceAlt },
  bulkDeleteBarDisabled: { opacity: 0.6 },
  bulkDeleteLabel: { ...type.body, fontSize: 15, fontWeight: '600', color: colors.danger },
  bulkDeleteLabelMuted: { color: colors.textMuted },
  progressWrap: { marginTop: spacing.sm, gap: 4 },
  progressTrack: {
    height: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceRaised,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', backgroundColor: colors.blue500, borderRadius: radius.sm },
  progressLabel: { ...type.small, color: colors.textMuted },
  // A soft-tinted rounded square rather than a solid circle — same
  // treatment every "add" FAB in the app now uses.
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  fabPressed: { backgroundColor: colors.blue200 },
});

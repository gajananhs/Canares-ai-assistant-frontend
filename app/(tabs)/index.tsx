import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  LayoutAnimation,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  UIManager,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import Svg, { Path } from 'react-native-svg';
import Markdown from 'react-native-markdown-display';
import { useFocusEffect, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { agent as agentApi, documents as documentsApi } from '../../src/api/endpoints';
import { ApiError } from '../../src/api/client';
import type {
  AgentApproval,
  AgentMessage,
  AgentRun,
  AgentRunStatus,
  AgentStep,
  AgentStepStatus,
} from '../../src/api/types';
import { entityId } from '../../src/api/types';
import {
  AssistantIcon,
  Body,
  Button,
  Card,
  DocumentsIcon,
  Empty,
  ErrorNote,
  FileExcelIcon,
  FileImageIcon,
  FilePdfIcon,
  FileWordIcon,
  Loading,
  Pill,
  PlusIcon,
  RemindersIcon,
  PhoneIcon,
  SegmentedToggle,
} from '../../src/components/ui';
import { buildUploadForm, humanSize, pickDocument, sizeLimitError } from '../../src/lib/documentUpload';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { useAuth } from '../../src/auth/AuthContext';
import { friendlyError, isTransient } from '../../src/lib/errors';
import { storage, userScopedKey } from '../../src/lib/storage';
import {
  createListener,
  detectSpeech,
  listenErrorText,
  loadVoices,
  VOICE_TONE,
  pickFemaleVoice,
  speak,
  stopSpeaking,
  type Listener,
} from '../../src/lib/speech';
import {
  createNativeListener,
  isPermissionBlockedError,
  nativeListenErrorText,
  nativeSpeak,
  nativeStopSpeaking,
} from '../../src/lib/nativeVoice';
import { openPermissionSettings } from '../../src/lib/permissions';
import { usePoll } from '../../src/lib/usePoll';
import { useApi } from '../../src/lib/useApi';
import { colors, edge, fontFamily, radius, spacing, type } from '../../src/theme';

// Old-architecture Android needs this opt-in before LayoutAnimation (used
// below to animate the composer's rest↔open transition) does anything; a
// no-op everywhere else, including the New Architecture, where it's already
// on and this function may not even exist.
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const THREAD_ID_KEY_BASE = 'canaresai.agentThreadId';
const VOICE_KEY_BASE = 'canaresai.voiceReplies';
/** Matches the telephony agent's language so both sound the same. */
const VOICE_LANG = 'en-IN';
/** The composer's text metrics. The field grows a line at a time, upward
 *  (it is pinned to the bottom of the screen), to about six lines; past
 *  that it scrolls inside itself instead of pushing the thread off screen. */
const INPUT_FONT_SIZE = 16;
const INPUT_LINE_HEIGHT = 22;
const INPUT_MAX_LINES = 6;
/** Height of the composer at rest: one row holding +, the field, mic, send. */
const COMPOSER_REST_HEIGHT = 60;
/** Vertical padding around the text once the composer has opened up.
 *
 *  This must total the same as inputRest's own per-side padding below
 *  ((COMPOSER_REST_HEIGHT - INPUT_LINE_HEIGHT) / 2 each) — see
 *  estimateWrappedLines' own comment (where the composer's measurement
 *  lives) for why: unequal padding here was one of two ways switching
 *  shapes used to change the measured height by itself, with nothing to do
 *  with the text, and flip composerOpen straight back. */
const INPUT_OPEN_PAD_TOP = (COMPOSER_REST_HEIGHT - INPUT_LINE_HEIGHT) / 2;
const INPUT_OPEN_PAD_BOTTOM = (COMPOSER_REST_HEIGHT - INPUT_LINE_HEIGHT) / 2;
/** Horizontal padding once open (see inputOpen) — pulled out to a constant
 *  because the native wrap estimate (estimateWrappedLines) also needs it,
 *  to reckon against the same width the real field will use once open. */
const INPUT_OPEN_PAD_HORIZONTAL = 20;
/** Horizontal room reserved at rest for the + button on one side and the
 *  mic/send buttons on the other (see inputRest) — also the width the web
 *  measurement below wraps text against, so it detects a wrap at the same
 *  point the at-rest field would actually wrap it. */
const INPUT_REST_PAD_LEFT = 56;
const INPUT_REST_PAD_RIGHT = 108;
/** Native only: the button row's own rendered height once open (44 for the
 *  tallest button, the send button, plus the row's own top/bottom padding)
 *  — reserved as blank space at the bottom of the field itself (see
 *  inputOpenNativeControlsGap) so the row can sit pinned there instead of
 *  following the text as a normal sibling. See controlsOpenNative's own
 *  comment for why. */
const CONTROLS_ROW_HEIGHT = 44 + 2 + spacing.sm;

/** Average glyph widths, as a fraction of font size, for the system sans
 *  body font this field uses — bucketed by shape rather than measured per
 *  character, since there's no canvas or native text-measurement module on
 *  this platform to ask directly. These don't need to be exact: they only
 *  have to decide *whether* a run of text still fits a known width, for
 *  estimateWrappedLines below — not lay text out pixel-for-pixel. */
const GLYPH_WIDTH_NARROW = 0.28; // i l j I . , : ; ' " ! | ( ) [ ] { }
const GLYPH_WIDTH_WIDE = 0.86; // m M W @ % # &
const GLYPH_WIDTH_AVERAGE = 0.54; // everything else
const GLYPH_WIDTH_SPACE = 0.3;
const NARROW_GLYPHS = new Set('iljI.,:;\'"!|()[]{}');
const WIDE_GLYPHS = new Set('mMW@%#&');

function glyphWidth(ch: string): number {
  if (ch === ' ') return GLYPH_WIDTH_SPACE * INPUT_FONT_SIZE;
  if (NARROW_GLYPHS.has(ch)) return GLYPH_WIDTH_NARROW * INPUT_FONT_SIZE;
  if (WIDE_GLYPHS.has(ch)) return GLYPH_WIDTH_WIDE * INPUT_FONT_SIZE;
  return GLYPH_WIDTH_AVERAGE * INPUT_FONT_SIZE;
}

function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += glyphWidth(ch);
  return width;
}

/** Native only: estimates how many lines `text` would wrap to at `maxWidth`
 *  — the rest→open wrap signal — by simulating the same greedy word-wrap a
 *  text field does, in plain arithmetic, with no native view involved at
 *  all. Three earlier approaches to this measurement were tried and
 *  dropped:
 *
 *  1. Reading the real TextInput's own `onContentSizeChange`. On Android
 *     that is not pure text height — the underlying EditText carries its
 *     own intrinsic padding on top of whatever the style declares, baked
 *     into `contentSize.height` too, enough on its own to misread one line
 *     as wrapped the instant the first character was typed.
 *  2. Tracking that field's own one-line floor and measuring growth from it
 *     (cancelling the padding out) fixed the above, but exposed that rest
 *     and open applied different padding to the *same* TextInput — so the
 *     instant the composer opened, that was itself a big enough
 *     measured-height change to misread as "back to one line", closing it
 *     again, re-applying rest's padding, and reopening — a loop visible as
 *     the composer flickering continuously while typing. Equalizing that
 *     padding (INPUT_OPEN_PAD_TOP/BOTTOM) stopped it.
 *  3. Even then, a second, independent feedback loop was still there, this
 *     time through *width*: rest reserves much more horizontal padding than
 *     open does (room for the +/mic/send buttons sitting on top of the
 *     field), so the very same text can wrap under rest's narrower width
 *     and fit on one line under open's wider one. Opening made it fit
 *     again, so it closed, so it wrapped again, so it reopened — a second,
 *     narrower flicker band, confirmed by the user measuring it to a
 *     specific character-count range (flickers from ~19 to ~34 characters,
 *     stable below and above that). The fix at the time was an invisible
 *     Text laid out at the fixed open width regardless of which shape was
 *     currently showing, so its measured height never moved as a side
 *     effect of composerOpen flipping — but it was still a second live
 *     view rendering a copy of the user's own text on every keystroke.
 *
 *  This function is what replaced that view: being pure arithmetic over the
 *  text and a width, with nothing read back from any rendered layout, it
 *  cannot feed back into itself the way all three measurements above
 *  did — its answer for a given (text, width) pair never depends on
 *  whichever shape the composer currently happens to be in. */
function estimateWrappedLines(text: string, maxWidth: number): number {
  if (maxWidth <= 0) return 1;
  let lines = 0;
  text.split('\n').forEach((paragraph) => {
    let lineWidth = 0;
    let linesInParagraph = 1;
    paragraph.split(' ').forEach((word, i) => {
      const wordWidth = textWidth(word);
      const spaceWidth = i === 0 ? 0 : GLYPH_WIDTH_SPACE * INPUT_FONT_SIZE;
      if (lineWidth > 0 && lineWidth + spaceWidth + wordWidth > maxWidth) {
        linesInParagraph += 1;
        lineWidth = wordWidth;
      } else {
        lineWidth += spaceWidth + wordWidth;
      }
      // A word wider than the whole line on its own wraps mid-word, the
      // way a text field does, instead of overflowing it.
      while (lineWidth > maxWidth) {
        linesInParagraph += 1;
        lineWidth -= maxWidth;
      }
    });
    lines += linesInParagraph;
  });
  return Math.max(1, lines);
}

/**
 * There is no socket client in this app (see usePoll.ts) — a WhatsApp thread
 * or a reminder list stays current by asking on an interval, not by a push
 * channel. This screen follows the same convention for the agent run's
 * live status instead of adding a new socket.io-client dependency: one more
 * polling loop, suspended exactly like every other one here when the tab
 * isn't visible, rather than a second real-time mechanism alongside the
 * app's existing one.
 */
const RUN_POLL_MS = 2000;

/** Cancels whichever of the two speech engines might be mid-utterance — each is a no-op on the other platform, so calling both is always safe. */
function stopAllSpeaking(): void {
  stopSpeaking();
  nativeStopSpeaking();
}

function newClientKey(): string {
  return `run_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

const ACTIVE_STATUSES: AgentRunStatus[] = ['queued', 'running', 'awaiting_approval'];

function isActiveStatus(status: AgentRunStatus): boolean {
  return ACTIVE_STATUSES.includes(status);
}

function runStatusTone(status: AgentRunStatus): 'neutral' | 'good' | 'warn' | 'bad' {
  switch (status) {
    case 'completed':
      return 'good';
    case 'failed':
    case 'cancelled':
    case 'expired':
      return 'bad';
    case 'queued':
    case 'running':
    case 'awaiting_approval':
    case 'verifying':
      return 'warn';
    default:
      return 'neutral';
  }
}

function runStatusLabel(status: AgentRunStatus): string {
  switch (status) {
    case 'awaiting_approval':
      return 'Paused — needs approval';
    case 'queued':
      return 'Queued';
    case 'running':
      return 'Running';
    case 'verifying':
      return 'Verifying result';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'expired':
      return 'Expired';
    default:
      return status;
  }
}

function stepStatusTone(status: AgentStepStatus): 'neutral' | 'good' | 'warn' | 'bad' {
  switch (status) {
    case 'succeeded':
      return 'good';
    case 'failed':
    case 'failed_verification':
      return 'bad';
    case 'running':
    case 'pending':
      return 'warn';
    case 'outcome_unknown':
      return 'warn';
    default:
      return 'neutral';
  }
}

function riskTone(risk?: string | null): 'neutral' | 'good' | 'warn' | 'bad' {
  if (risk === 'sensitive') return 'bad';
  if (risk === 'write') return 'warn';
  return 'neutral';
}

function terminationLabel(reason?: string | null): string | null {
  if (!reason) return null;
  const map: Record<string, string> = {
    max_steps: 'Stopped — reached the step limit',
    failed_verification: 'Stopped — a result could not be verified',
    timeout: 'Stopped — timed out',
    model_error: 'Stopped — the model failed',
    outcome_unknown: 'Stopped — the outcome of the last action is unknown',
    cancelled_by_user: 'Cancelled by you',
  };
  return map[reason] ?? reason;
}

/** The composer's idle placeholder cycles through these, one at a time. */
const COMPOSER_PLACEHOLDERS = ['Ask me something…', 'Give me a task…', 'How can I help?'];

function when(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString();
}

function argsPreview(args: Record<string, unknown> | null | undefined): string {
  if (!args) return '';
  try {
    const text = JSON.stringify(args);
    return text.length > 160 ? `${text.slice(0, 160)}…` : text;
  } catch {
    return '';
  }
}

const IMAGE_URL_PATTERN = /https?:\/\/\S+?\.(?:png|jpe?g|gif|webp)(?:\?\S*)?/gi;

/** The model sometimes pastes a raw image URL into its own prose (e.g. after a
 *  web.search call) since text is the only way it has to "show" something — this
 *  pulls any such URLs out of a free-text answer so they can be rendered as actual
 *  pictures instead of a plain link. */
function extractImageUrlsFromText(text: string | null | undefined): string[] {
  if (!text) return [];
  const matches = text.match(IMAGE_URL_PATTERN) ?? [];
  return Array.from(new Set(matches)).slice(0, 4);
}

/** web.search's own result shape carries a structured `images` array
 *  ({url, description}[]) independent of whatever the model's prose says — far more
 *  reliable than scraping the model's own answer text, so this is checked first and
 *  used whenever a step is actually a web.search call. */
function extractImageUrlsFromResult(payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return [];
  const images = (payload as { images?: unknown }).images;
  if (!Array.isArray(images)) return [];
  return images
    .map((img) => (img && typeof img === 'object' ? (img as { url?: unknown }).url : null))
    .filter((url): url is string => typeof url === 'string' && url.length > 0)
    .slice(0, 4);
}

/** The model occasionally tries to make a picture "clickable" by wrapping it (or a
 *  whole table of them) in raw HTML `<a>`/`<img>` tags instead of plain markdown.
 *  This renderer (react-native-markdown-display) only understands standard
 *  markdown, not inline HTML, so a tag like that shows up as literal angle-bracket
 *  text sitting right on top of whatever markdown image is inside it — and a GFM
 *  table doesn't give an image cell a reliable row height either, so the picture
 *  spills into the rows below it instead of staying inside its cell. The actual
 *  pictures already render cleanly as their own thumbnail row (see
 *  ImageThumbnails below, which pulls every image URL straight out of the raw
 *  text, HTML included), so the fix is to drop whichever table or raw HTML the
 *  model used to try to show them a second, broken way, rather than attempt to
 *  repair markup this renderer was never going to render well in the first
 *  place. */
function sanitizeAssistantMarkdown(text: string): string {
  const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
  const isSeparatorRow = (line: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
  const lines = text.split('\n');
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isTableRow(line) && i + 1 < lines.length && isSeparatorRow(lines[i + 1])) {
      let j = i + 2;
      const block = [line, lines[i + 1]];
      while (j < lines.length && isTableRow(lines[j])) {
        block.push(lines[j]);
        j++;
      }
      if (/<a[\s>]|<img[\s>]/i.test(block.join('\n'))) {
        i = j; // Drop the whole broken table rather than pass it through.
        continue;
      }
      out.push(...block);
      i = j;
      continue;
    }
    // Any stray HTML tag outside a table: strip just the tag, keeping
    // whatever markdown was inside it (usually a real image or link,
    // which still renders normally once unwrapped).
    out.push(line.replace(/<\/?(?:a|img)(?:\s[^>]*)?>/gi, ''));
    i++;
  }
  return out.join('\n');
}

/** A row of tappable image thumbnails — tapping one opens the full-size image in the
 *  device's browser, since this app has no full-screen image viewer of its own. */
function ImageThumbnails({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return (
    <View style={styles.imageRow}>
      {urls.map((url) => (
        <Pressable key={url} onPress={() => Linking.openURL(url)} accessibilityRole="imagebutton">
          <Image source={{ uri: url }} style={styles.imageThumb} resizeMode="cover" />
        </Pressable>
      ))}
    </View>
  );
}

/** One planned or executed step, shown in both the live chat view and history details. */
function StepRow({ step }: { step: AgentStep }) {
  const isTool = step.type === 'tool_call';
  return (
    <View style={styles.stepRow}>
      <View style={styles.stepHeader}>
        <Text style={styles.stepIndex}>{step.index + 1}</Text>
        <Text style={styles.stepName}>
          {isTool ? (step.toolName ?? 'tool call') : step.type === 'final' ? 'Final answer' : 'Plan'}
        </Text>
        {step.risk ? <Pill text={step.risk} tone={riskTone(step.risk)} /> : null}
        <Pill text={step.status.replace(/_/g, ' ')} tone={stepStatusTone(step.status)} />
      </View>
      {isTool && step.args ? <Text style={styles.stepMeta}>{argsPreview(step.args)}</Text> : null}
      {step.resultSummary ? <Text style={styles.stepResult}>{step.resultSummary}</Text> : null}
      {isTool && step.toolName === 'web.search' ? (
        <ImageThumbnails urls={extractImageUrlsFromResult(step.resultPayload)} />
      ) : null}
      {step.error ? <Text style={styles.stepError}>{step.error}</Text> : null}
      {step.latencyMs != null ? <Text style={styles.stepMeta}>{step.latencyMs} ms</Text> : null}
    </View>
  );
}

/**
 * The plan, the tool-by-tool execution trail, and (while active) the
 * cancel/retry controls for one agent run. Used both inline in the live
 * chat thread and in the history detail panel — same data, same shape.
 */
function RunCard({
  run,
  steps,
  onCancel,
  onRetry,
  busy,
  reconnecting,
}: {
  run: AgentRun;
  steps: AgentStep[];
  onCancel?: () => void;
  onRetry?: () => void;
  busy?: boolean;
  reconnecting?: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const cancelable = isActiveStatus(run.status);
  const retryable = run.status === 'failed';
  const termination = terminationLabel(run.terminationReason);

  return (
    <View style={styles.runCard}>
      <Pressable style={styles.runHeader} onPress={() => setExpanded((v) => !v)} accessibilityRole="button">
        <View style={styles.runHeaderLeft}>
          <Pill text={runStatusLabel(run.status)} tone={runStatusTone(run.status)} />
          {reconnecting ? <Text style={styles.reconnecting}>reconnecting…</Text> : null}
        </View>
        <Text style={styles.runToggle}>{expanded ? 'Hide details ▲' : 'Execution details ▼'}</Text>
      </Pressable>

      {expanded ? (
        <>
          {run.plan?.steps?.length ? (
            <View style={styles.planBlock}>
              <Text style={styles.planLabel}>Plan</Text>
              {run.plan.steps.map((p, i) => (
                <Text key={i} style={styles.planStep}>
                  {i + 1}. {p.description}
                </Text>
              ))}
            </View>
          ) : null}

          {steps.length > 0 ? (
            <View style={styles.stepsBlock}>
              {steps.map((s) => (
                <StepRow key={s._id ?? s.id ?? `${s.runId}:${s.index}`} step={s} />
              ))}
            </View>
          ) : run.status === 'queued' ? (
            <Text style={styles.stepMeta}>Waiting to start…</Text>
          ) : null}

          {termination ? <Text style={styles.terminationText}>{termination}</Text> : null}
          {run.error ? <Text style={styles.stepError}>{run.error}</Text> : null}

          <View style={styles.runMetaRow}>
            {run.stepCount ? <Text style={styles.runMeta}>{run.stepCount} step(s)</Text> : null}
            {run.tokensUsed ? <Text style={styles.runMeta}>{run.tokensUsed} tokens</Text> : null}
            {run.startedAt ? <Text style={styles.runMeta}>started {when(run.startedAt)}</Text> : null}
            {run.finishedAt ? <Text style={styles.runMeta}>finished {when(run.finishedAt)}</Text> : null}
          </View>

          {(cancelable && onCancel) || (retryable && onRetry) ? (
            <View style={styles.runActions}>
              {cancelable && onCancel ? (
                <Button title="Cancel task" variant="danger" size="small" onPress={onCancel} loading={busy} />
              ) : null}
              {retryable && onRetry ? (
                <Button title="Retry" variant="secondary" size="small" onPress={onRetry} loading={busy} />
              ) : null}
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/**
 * The real pause/resume mechanism this backend has: a sensitive or
 * (depending on autonomy) a write step halts the run in `awaiting_approval`
 * until the person approves or rejects it here. There is no separate manual
 * pause endpoint, so this card — not an invented pause button — is what
 * "pause and resume" means for this agent.
 */
function ApprovalCard({
  approval,
  onDecide,
  deciding,
}: {
  approval: AgentApproval;
  onDecide: (decision: 'approve' | 'reject') => void;
  deciding: 'approve' | 'reject' | null;
}) {
  return (
    <View style={styles.approvalCard}>
      <View style={styles.pillRow}>
        <Pill text="Approval needed" tone="warn" />
        <Pill text={approval.risk} tone={riskTone(approval.risk)} />
      </View>
      <Text style={styles.approvalTool}>{approval.toolName}</Text>
      <Text style={styles.approvalSummary}>{approval.summary || argsPreview(approval.args)}</Text>
      <View style={styles.runActions}>
        <Button
          title="Reject"
          variant="danger"
          size="small"
          onPress={() => onDecide('reject')}
          loading={deciding === 'reject'}
          disabled={deciding !== null}
        />
        <Button
          title="Approve & resume"
          size="small"
          onPress={() => onDecide('approve')}
          loading={deciding === 'approve'}
          disabled={deciding !== null}
        />
      </View>
    </View>
  );
}

/** One turn in the conversation: the user's message, or the assistant's with its run trail. */
function MessageBubble({
  message,
  run,
  steps,
  approval,
  onDecide,
  deciding,
  onCancel,
  onRetry,
  busy,
  reconnecting,
  showDetailsToggle,
  onShowDetails,
  canSpeak,
  speakingThis,
  onToggleSpeak,
}: {
  message: AgentMessage;
  run?: AgentRun | null;
  steps?: AgentStep[];
  approval?: AgentApproval | null;
  onDecide?: (decision: 'approve' | 'reject') => void;
  deciding?: 'approve' | 'reject' | null;
  onCancel?: () => void;
  onRetry?: () => void;
  busy?: boolean;
  reconnecting?: boolean;
  showDetailsToggle?: boolean;
  onShowDetails?: () => void;
  canSpeak?: boolean;
  speakingThis?: boolean;
  onToggleSpeak?: () => void;
}) {
  const mine = message.role === 'user';
  return (
    <View style={[styles.bubbleRow, mine ? styles.rowRight : styles.rowLeft]}>
      <View style={[styles.bubble, mine ? styles.userBubble : styles.assistantBubble]}>
        {mine ? (
          <Text style={[styles.bubbleText, styles.userText]}>{message.content}</Text>
        ) : (
          <Markdown style={markdownStyles}>{sanitizeAssistantMarkdown(message.content)}</Markdown>
        )}
        {!mine ? <ImageThumbnails urls={extractImageUrlsFromText(message.content)} /> : null}

        {!mine && approval ? (
          <ApprovalCard approval={approval} onDecide={onDecide!} deciding={deciding ?? null} />
        ) : null}

        {!mine && run ? (
          <RunCard run={run} steps={steps ?? []} onCancel={onCancel} onRetry={onRetry} busy={busy} reconnecting={reconnecting} />
        ) : null}

        {!mine && !run && showDetailsToggle ? (
          <Pressable onPress={onShowDetails} accessibilityRole="button">
            <Text style={styles.showDetails}>Show execution details</Text>
          </Pressable>
        ) : null}

        {!mine && message.content ? (
          <MessageActions
            text={message.content}
            canSpeak={!!canSpeak}
            speakingThis={!!speakingThis}
            onToggleSpeak={onToggleSpeak ?? (() => {})}
          />
        ) : null}
      </View>
    </View>
  );
}

/** Picks a leading glyph for the attachment chip by mime type/extension —
 *  the same choice the Documents tab makes for its own file list, just
 *  working from the picked asset's mime type rather than a stored
 *  DocumentItem (this chip exists before the document record is final). */
function attachmentIcon(mimeType: string | undefined, name: string): React.ReactNode {
  const mime = mimeType ?? '';
  if (mime === 'application/pdf' || /\.pdf$/i.test(name)) return <FilePdfIcon size={18} />;
  if (mime.startsWith('image/')) return <FileImageIcon size={18} />;
  if (mime.includes('word') || /\.(docx?|rtf)$/i.test(name)) return <FileWordIcon size={18} />;
  if (mime.includes('sheet') || mime.includes('csv') || /\.(xlsx?|csv)$/i.test(name)) return <FileExcelIcon size={18} />;
  return <DocumentsIcon size={18} color={colors.textMuted} filled={false} />;
}

/** Up arrow with a medium head and a short tail, drawn rather than typeset. */
function SendArrow() {
  return (
    <View style={styles.arrow}>
      <View style={styles.arrowHead} />
      <View style={styles.arrowShaft} />
    </View>
  );
}

/** A microphone drawn from views; the app carries no icon font. */
function MicGlyph() {
  return (
    <View style={styles.mic}>
      <View style={styles.micCapsule} />
      <View style={styles.micBase} />
      <View style={styles.micStem} />
    </View>
  );
}

/** Resting height of each bar, as a share of the tallest. Uneven on purpose,
 *  so the row reads as a sound wave even in a silent moment. */
const WAVE_BAR_BASE = [0.3, 0.5, 0.75, 1, 0.6, 0.85, 0.45, 0.7, 0.35];
const WAVE_MIN_HEIGHT = 5;
const WAVE_MAX_HEIGHT = 26;

/**
 * The waveform shown inside the composer while the microphone is open, in
 * the place the typed text would otherwise be. Each bar breathes on its own
 * slow loop — so there is visible life even on a phone or browser that
 * cannot report input volume (see onLevel in speech.ts/nativeVoice.ts) —
 * and all of them stretch with `level` (0-1) when the volume is known, so
 * the row visibly jumps as the person speaks.
 */
function MicWave({ level }: { level: number }) {
  const idle = useRef(WAVE_BAR_BASE.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const loops = idle.map((value, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 1, duration: 380 + (i % 4) * 90, useNativeDriver: false }),
          Animated.timing(value, { toValue: 0, duration: 380 + (i % 4) * 90, useNativeDriver: false }),
        ])
      )
    );
    loops.forEach((loop) => loop.start());
    return () => loops.forEach((loop) => loop.stop());
    // idle holds stable Animated.Value refs for the component's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View style={styles.micWave} accessibilityElementsHidden importantForAccessibility="no">
      {idle.map((value, i) => {
        const base = WAVE_BAR_BASE[i];
        // Silent: each bar idles between 35% and 60% of its own resting
        // share. Speaking: `level` lifts every bar toward full height.
        const height = Animated.add(
          value.interpolate({ inputRange: [0, 1], outputRange: [base * 0.35, base * 0.6] }),
          level * base * 0.7
        ).interpolate({ inputRange: [0, 1], outputRange: [WAVE_MIN_HEIGHT, WAVE_MAX_HEIGHT], extrapolate: 'clamp' });
        return <Animated.View key={i} style={[styles.micWaveBar, { height }]} />;
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Small Font Awesome glyphs for the per-message action row below each  */
/* assistant reply — copy and read-aloud are the only two actions here  */
/* that are backed by something real (clipboard, the app's own speech   */
/* engine); there is no thumbs-up/down, share, or regenerate endpoint,   */
/* so unlike a chat product's reference those are left out rather than   */
/* drawn as inert buttons.                                              */
/* ------------------------------------------------------------------ */

function CopyIcon({ size = 15, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M192 0c-35.3 0-64 28.7-64 64l0 256c0 35.3 28.7 64 64 64l192 0c35.3 0 64-28.7 64-64l0-200.6c0-17.4-7.1-34.1-19.7-46.2L370.6 17.8C358.7 6.4 342.8 0 326.3 0L192 0zM64 128c-35.3 0-64 28.7-64 64L0 448c0 35.3 28.7 64 64 64l192 0c35.3 0 64-28.7 64-64l0-16-64 0 0 16-192 0 0-256 16 0 0-64-16 0z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

function CheckIcon({ size = 15, color = colors.successText }: { size?: number; color?: string }) {
  const d =
    'M434.8 70.1c14.3 10.4 17.5 30.4 7.1 44.7l-256 352c-5.5 7.6-14 12.3-23.4 13.1s-18.5-2.7-25.1-9.3l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0l101.5 101.5 234-321.7c10.4-14.3 30.4-17.5 44.7-7.1z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

function VolumeIcon({ size = 16, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M533.6 32.5c-10.3-8.4-25.4-6.8-33.8 3.5s-6.8 25.4 3.5 33.8C557.5 113.8 592 180.8 592 256s-34.5 142.2-88.7 186.3c-10.3 8.4-11.8 23.5-3.5 33.8s23.5 11.8 33.8 3.5C598.5 426.7 640 346.2 640 256S598.5 85.2 533.6 32.5zM473.1 107c-10.3-8.4-25.4-6.8-33.8 3.5s-6.8 25.4 3.5 33.8C475.3 170.7 496 210.9 496 256s-20.7 85.3-53.2 111.8c-10.3 8.4-11.8 23.5-3.5 33.8s23.5 11.8 33.8 3.5c43.2-35.2 70.9-88.9 70.9-149s-27.7-113.8-70.9-149zm-60.5 74.5c-10.3-8.4-25.4-6.8-33.8 3.5s-6.8 25.4 3.5 33.8C393.1 227.6 400 241 400 256s-6.9 28.4-17.7 37.3c-10.3 8.4-11.8 23.5-3.5 33.8s23.5 11.8 33.8 3.5C434.1 312.9 448 286.1 448 256s-13.9-56.9-35.4-74.5zM80 352l48 0 134.1 119.2c6.4 5.7 14.6 8.8 23.1 8.8 19.2 0 34.8-15.6 34.8-34.8l0-378.4c0-19.2-15.6-34.8-34.8-34.8-8.5 0-16.7 3.1-23.1 8.8L128 160 80 160c-26.5 0-48 21.5-48 48l0 96c0 26.5 21.5 48 48 48z';
  return (
    <Svg width={size} height={size} viewBox="0 0 640 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

function StopCircleIcon({ size = 16, color = colors.blue500 }: { size?: number; color?: string }) {
  const d =
    'M256 512a256 256 0 1 0 0-512 256 256 0 1 0 0 512zM192 160l128 0c17.7 0 32 14.3 32 32l0 128c0 17.7-14.3 32-32 32l-128 0c-17.7 0-32-14.3-32-32l0-128c0-17.7 14.3-32 32-32z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/** Markdown styling for assistant replies, in this app's palette and
 *  typeface. The sizes are a reading size — 16 on a 24 line — a step up
 *  from the 13 the rest of the app uses for labels and lists, because a
 *  reply is prose someone reads through, not a row someone scans. */
const markdownStyles = StyleSheet.create({
  body: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '400', color: colors.text },
  heading1: { fontFamily, fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text, marginTop: spacing.md, marginBottom: spacing.xs },
  heading2: { fontFamily, fontSize: 19, lineHeight: 26, fontWeight: '700', color: colors.text, marginTop: spacing.md, marginBottom: spacing.xs },
  heading3: { fontFamily, fontSize: 17, lineHeight: 24, fontWeight: '600', color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  heading4: { fontFamily, fontSize: 16, lineHeight: 24, fontWeight: '600', color: colors.text, marginTop: spacing.xs, marginBottom: 2 },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  paragraph: { marginTop: 0, marginBottom: spacing.md },
  bullet_list: { marginBottom: spacing.sm },
  ordered_list: { marginBottom: spacing.sm },
  list_item: { flexDirection: 'row', marginBottom: 4 },
  bullet_list_icon: { fontFamily, fontSize: 16, lineHeight: 24, color: colors.textMuted, marginRight: spacing.sm },
  ordered_list_icon: { fontFamily, fontSize: 16, lineHeight: 24, color: colors.textMuted, marginRight: spacing.sm },
  link: { color: colors.blue500, textDecorationLine: 'underline' },
  code_inline: {
    ...type.mono,
    fontSize: 13.5,
    lineHeight: 20,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 0,
    paddingHorizontal: 4,
    paddingVertical: 0,
    borderRadius: radius.sm,
  },
  code_block: {
    ...type.mono,
    fontSize: 13.5,
    lineHeight: 20,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  fence: {
    ...type.mono,
    fontSize: 13.5,
    lineHeight: 20,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  blockquote: {
    backgroundColor: 'transparent',
    borderLeftWidth: 3,
    borderLeftColor: colors.border,
    paddingLeft: spacing.sm,
  },
  hr: { backgroundColor: colors.borderSoft, height: 1, marginVertical: spacing.sm },
  table: { ...edge, borderRadius: radius.md },
  th: { fontFamily, fontSize: 14, lineHeight: 20, color: colors.textMuted, fontWeight: '700', padding: spacing.sm },
  td: { fontFamily, fontSize: 14, lineHeight: 20, color: colors.text, padding: spacing.sm },
});

/** Copy, and (only when the platform can speak) read-aloud — the two real
 *  actions available for a finished assistant reply. */
function MessageActions({
  text,
  canSpeak,
  speakingThis,
  onToggleSpeak,
}: {
  text: string;
  canSpeak: boolean;
  speakingThis: boolean;
  onToggleSpeak: () => void;
}) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    try {
      await Clipboard.setStringAsync(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard access denied or unavailable — the button simply does nothing visible */
    }
  }, [text]);

  return (
    <View style={styles.actionRow}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Copy"
        onPress={copy}
        hitSlop={6}
        style={({ pressed }) => [styles.actionButton, pressed && styles.actionButtonPressed]}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Pressable>
      {canSpeak ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={speakingThis ? 'Stop reading aloud' : 'Read aloud'}
          onPress={onToggleSpeak}
          hitSlop={6}
          style={({ pressed }) => [styles.actionButton, pressed && styles.actionButtonPressed]}
        >
          {speakingThis ? <StopCircleIcon /> : <VolumeIcon />}
        </Pressable>
      ) : null}
    </View>
  );
}

/** The three starting points offered on the empty-conversation screen, one
 *  per capability area (schedule, documents, calls) so a first-time tap
 *  shows what the assistant can actually do rather than a generic "ask me
 *  anything". Tapping one sends it immediately, the same as typing it and
 *  pressing send. */
const INTRO_SUGGESTIONS: { prompt: string; label: string; icon: React.ReactNode }[] = [
  {
    prompt: "What's on my schedule today?",
    label: "What's on my schedule today?",
    icon: <RemindersIcon size={18} color={colors.textMuted} />,
  },
  {
    prompt: 'Summarize the document I uploaded last',
    label: 'Summarize my last document',
    icon: <DocumentsIcon size={18} color={colors.textMuted} />,
  },
  {
    prompt: 'Place a call and leave a message for me',
    label: 'Place a call and leave a message',
    icon: <PhoneIcon size={18} color={colors.textMuted} />,
  },
];

export default function Assistant() {
  const { user } = useAuth();
  const firstName = user?.name?.trim().split(/\s+/)[0] ?? '';
  const threadKey = userScopedKey(THREAD_ID_KEY_BASE, user?.id ?? null);
  const voiceKey = userScopedKey(VOICE_KEY_BASE, user?.id ?? null);
  const contentWidth = useContentWidth();
  /** Set when the Documents tab's "swipe a card right" hands this screen an
   *  already-uploaded document to attach — see the effect near
   *  pollAttachmentStatus below, which turns these into the same
   *  `attachment` state `pickAndAttachDocument` would have produced. */
  const attachParams = useLocalSearchParams<{
    attachDocId?: string;
    attachDocName?: string;
    attachDocMime?: string;
    attachDocSize?: string;
    attachDocStatus?: string;
  }>();

  const [mode, setMode] = useState<'chat' | 'history'>('chat');
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threadLoaded, setThreadLoaded] = useState(false);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [threadError, setThreadError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  /** Height of the floating bottom bar (voice status / attachment chip /
   *  error note / composer, whichever are showing), measured from its own
   *  layout. The thread's scroll content is padded by this much so the
   *  last message can scroll all the way up past the bar instead of
   *  stopping where the (now-floating, transparent) bar covers it. */
  const [floatingBarHeight, setFloatingBarHeight] = useState(0);

  // The composer's placeholder, when idle and empty, cycles through a short
  // list of prompts rather than sitting on one fixed line — a small sign of
  // life on an otherwise empty screen. It only advances while nothing else
  // is competing for the field (no draft text, not sending, not listening),
  // so it never changes under someone who has started typing.
  const [placeholderIndex, setPlaceholderIndex] = useState(0);
  /** Web only: the text's natural height, measured from the textarea (see
   *  the layout effect below). A browser textarea does not grow on its own;
   *  Android's multiline field does, so native never reads this. */
  const [webTextHeight, setWebTextHeight] = useState(INPUT_LINE_HEIGHT);
  /** Web only, and only to decide the rest→open transition: the text's
   *  content height measured against the at-rest pill's own (narrower)
   *  width, with no padding of its own — unlike webTextHeight above, which
   *  measures against whichever padding/width the field currently has, and
   *  so isn't a reliable wrap signal (at rest, that padding alone already
   *  exceeds the open/closed threshold for a single line). See the layout
   *  effect below. */
  const [webWrapHeight, setWebWrapHeight] = useState(INPUT_LINE_HEIGHT);
  /** Native only: the composer card's own measured width (see its onLayout
   *  below) — the rest→open wrap estimate (estimateWrappedLines, defined
   *  near the top of this file) needs a width to reckon against. */
  const [composerCardWidth, setComposerCardWidth] = useState(0);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  /** The one document being uploaded/processed from this tab's own "+"
   *  button. Uses the same /documents/upload pipeline and OCR/extraction
   *  worker as the Documents tab — this just surfaces its progress here
   *  instead of sending the person there to watch it. Only one at a time:
   *  picking a new file while another is still uploading or processing
   *  replaces it (and stops polling the old one). */
  const [attachment, setAttachment] = useState<{
    name: string;
    mimeType?: string;
    size?: number;
    status: 'uploading' | 'processing' | 'ready' | 'failed';
    progress: number | null;
    documentId: string | null;
    error: string | null;
  } | null>(null);
  const attachmentPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const attachmentPollingIdRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (attachmentPollRef.current) clearInterval(attachmentPollRef.current);
    },
    []
  );

  function stopAttachmentPoll() {
    if (attachmentPollRef.current) {
      clearInterval(attachmentPollRef.current);
      attachmentPollRef.current = null;
    }
    attachmentPollingIdRef.current = null;
  }

  function pollAttachmentStatus(documentId: string) {
    stopAttachmentPoll();
    attachmentPollingIdRef.current = documentId;
    attachmentPollRef.current = setInterval(async () => {
      try {
        const { status } = await documentsApi.status(documentId);
        if (attachmentPollingIdRef.current !== documentId) return; // superseded by a newer pick
        if (status === 'completed') {
          stopAttachmentPoll();
          setAttachment((cur) => (cur && cur.documentId === documentId ? { ...cur, status: 'ready' } : cur));
        } else if (status === 'failed') {
          stopAttachmentPoll();
          setAttachment((cur) =>
            cur && cur.documentId === documentId
              ? { ...cur, status: 'failed', error: 'Processing failed. Try attaching it again.' }
              : cur
          );
        }
        // 'queued' / 'processing': keep polling.
      } catch {
        // A transient poll failure — try again next tick rather than giving up.
      }
    }, 3000);
  }

  function clearAttachment() {
    stopAttachmentPoll();
    setAttachment(null);
  }

  /** Swiping a document card right, on the Documents tab, lands here with
   *  attachDoc* params carrying a document that's already uploaded (and
   *  possibly already processed) — this turns those into the same
   *  `attachment` state a fresh pick from this screen would produce,
   *  without re-uploading anything. Guarded by a ref (not by clearing the
   *  params) so it fires once per hand-off even though the params stay in
   *  the URL after being read. */
  const consumedAttachDocIdRef = useRef<string | null>(null);
  useEffect(() => {
    const documentId = attachParams.attachDocId;
    if (!documentId || consumedAttachDocIdRef.current === documentId) return;
    consumedAttachDocIdRef.current = documentId;

    const name = attachParams.attachDocName || 'Document';
    const mimeType = attachParams.attachDocMime || undefined;
    const size = attachParams.attachDocSize ? Number(attachParams.attachDocSize) : undefined;
    const status = attachParams.attachDocStatus;

    stopAttachmentPoll();
    if (status === 'completed') {
      setAttachment({ name, mimeType, size, status: 'ready', progress: null, documentId, error: null });
    } else if (status === 'failed') {
      setAttachment({
        name,
        mimeType,
        size,
        status: 'failed',
        progress: null,
        documentId,
        error: 'Processing failed. Try attaching it again.',
      });
    } else {
      setAttachment({ name, mimeType, size, status: 'processing', progress: null, documentId, error: null });
      pollAttachmentStatus(documentId);
    }
    inputRef.current?.focus();
  }, [
    attachParams.attachDocId,
    attachParams.attachDocName,
    attachParams.attachDocMime,
    attachParams.attachDocSize,
    attachParams.attachDocStatus,
  ]);

  /** Picks a file and uploads it right from this composer — same endpoint
   *  and OCR/extraction pipeline the Documents tab uses, just without
   *  leaving this screen to watch it process. Once it's ready, the
   *  assistant's own document tools can already find it by name, the same
   *  way they would if it had been uploaded from the Documents tab. */
  async function pickAndAttachDocument() {
    let asset: Awaited<ReturnType<typeof pickDocument>>;
    try {
      asset = await pickDocument();
    } catch (err) {
      setAttachment({
        name: 'File',
        status: 'failed',
        progress: null,
        documentId: null,
        error:
          err instanceof Error
            ? `Could not open the file picker. (${err.name}: ${err.message})`
            : 'Could not open the file picker.',
      });
      return;
    }
    if (!asset) return; // cancelled

    const sizeError = sizeLimitError(asset);
    if (sizeError) {
      setAttachment({ name: asset.name, mimeType: asset.mimeType, size: asset.size, status: 'failed', progress: null, documentId: null, error: sizeError });
      return;
    }

    const form = buildUploadForm(asset);
    if (!form) {
      setAttachment({
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
        status: 'failed',
        progress: null,
        documentId: null,
        error: 'Could not read the selected file.',
      });
      return;
    }

    stopAttachmentPoll();
    setAttachment({ name: asset.name, mimeType: asset.mimeType, size: asset.size, status: 'uploading', progress: 0, documentId: null, error: null });
    try {
      const doc = await documentsApi.upload(form, (fraction) =>
        setAttachment((cur) => (cur && cur.status === 'uploading' ? { ...cur, progress: fraction } : cur))
      );
      const id = entityId(doc);
      setAttachment({ name: asset.name, mimeType: asset.mimeType, size: asset.size, status: 'processing', progress: null, documentId: id, error: null });
      if (id) pollAttachmentStatus(id);
    } catch (err) {
      const underlying =
        err instanceof ApiError && err.details && typeof err.details === 'object' && 'underlying' in err.details
          ? String((err.details as { underlying?: unknown }).underlying)
          : null;
      const base = err instanceof ApiError ? err.message : 'Upload failed.';
      setAttachment({
        name: asset.name,
        mimeType: asset.mimeType,
        size: asset.size,
        status: 'failed',
        progress: null,
        documentId: null,
        error: underlying ? `${base} (${underlying})` : base,
      });
    }
  }

  const [activeRun, setActiveRun] = useState<AgentRun | null>(null);
  const [activeSteps, setActiveSteps] = useState<AgentStep[]>([]);
  const [activeApproval, setActiveApproval] = useState<AgentApproval | null>(null);
  const [deciding, setDeciding] = useState<'approve' | 'reject' | null>(null);
  const [runBusy, setRunBusy] = useState(false);
  const [pollFailures, setPollFailures] = useState(0);

  // Cache of past runs' plan/step detail, loaded lazily when the user opens
  // "execution details" on an earlier assistant message, or in history.
  const [runCache, setRunCache] = useState<Record<string, { run: AgentRun; steps: AgentStep[] }>>({});
  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);

  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const inputRef = useRef<TextInputInstance | null>(null);
  const draftRef = useRef(draft);

  // Voice. Capability is read from `window`, so it has to wait for the client:
  // deciding it during the static export would not match the first render.
  const [speechReady, setSpeechReady] = useState(false);
  const [canListen, setCanListen] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);

  // Advances the idle composer placeholder every few seconds. It only runs
  // while nothing is competing for the field — no draft text, not sending,
  // not listening, no run in progress — so it never changes under someone
  // mid-sentence.
  const composerIdle = !draft && !sending && !activeRun && !listening;
  useEffect(() => {
    if (!composerIdle) return;
    const timer = setInterval(() => {
      setPlaceholderIndex((i) => (i + 1) % COMPOSER_PLACEHOLDERS.length);
    }, 3000);
    return () => clearInterval(timer);
  }, [composerIdle]);
  /** 0-1 live input level while listening, for the mic-wave indicator — see
   *  onLevel in speech.ts/nativeVoice.ts. Stays 0 where level metering isn't
   *  available; MicWave still animates a baseline pulse in that case. */
  const [micLevel, setMicLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  /** Id of the message currently being read aloud via its own per-message
   *  "read aloud" button — independent of `voiceOn`'s automatic read of a
   *  freshly completed reply. Only one of the two speech engines is ever
   *  actually talking at a time; this just tracks which bubble, if any,
   *  should show "stop" instead of the speaker glyph. */
  const [manualSpeakingId, setManualSpeakingId] = useState<string | null>(null);
  /** Reads replies aloud. Off by default: nobody wants a surprise voice. */
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [voiceNoteBlocked, setVoiceNoteBlocked] = useState(false);
  const listenerRef = useRef<Listener | null>(null);
  const voiceRef = useRef<{ name: string; lang: string } | null>(null);
  /** True while a turn that began with the microphone is in flight. */
  const handsFreeRef = useRef(false);
  /** What to do with the words once listening ends. 'send' (the default,
   *  and what a pause or the Send button means) posts them straight away;
   *  'draft' (the Stop button) drops them into the field to be read over
   *  and edited first. */
  const voiceResultRef = useRef<'send' | 'draft'>('send');
  const spokenIdsRef = useRef<Set<string>>(new Set());
  /** Replies restored from storage are older than this and must stay silent. */
  const openedAtRef = useRef(Date.now());
  /** When the sound was last switched on; earlier replies are not read out. */
  const voiceOnAtRef = useRef(Number.MAX_SAFE_INTEGER);
  const startListeningRef = useRef<() => void>(() => {});
  const sendRef = useRef<(text: string) => void>(() => {});

  // Restore (or start) the conversation on mount.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const storedId = await storage.get(threadKey);
      if (cancelled) return;
      if (storedId) {
        setThreadId(storedId);
        try {
          const detail = await agentApi.getThread(storedId);
          if (!cancelled) setMessages(detail.messages);
        } catch (err) {
          // A thread that was deleted elsewhere, or belongs to another
          // account's leftover cache entry — start fresh rather than stay stuck.
          if (!cancelled) {
            await storage.remove(threadKey);
            setThreadId(null);
          }
        }
      }
      if (!cancelled) setThreadLoaded(true);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threadKey]);

  const refreshThread = useCallback(async () => {
    if (!threadId) return;
    try {
      const detail = await agentApi.getThread(threadId);
      setMessages(detail.messages);
    } catch {
      // Best-effort — the in-flight run's own state is still shown until this succeeds.
    }
  }, [threadId]);

  /** One poll tick: refresh the active run, its steps, and (if paused) the approval. */
  const pollActiveRun = useCallback(async () => {
    if (!activeRun) return;
    const runId = entityId(activeRun);
    try {
      const [freshRun, freshSteps] = await Promise.all([agentApi.getRun(runId), agentApi.getRunSteps(runId)]);
      setPollFailures(0);
      setActiveSteps(freshSteps);

      if (freshRun.status === 'awaiting_approval') {
        try {
          const pending = await agentApi.listApprovals('pending');
          setActiveApproval(pending.find((a) => a.runId === runId) ?? null);
        } catch {
          /* keep whatever approval state we last had; next tick retries */
        }
      } else {
        setActiveApproval(null);
      }

      setActiveRun(freshRun);

      if (!isActiveStatus(freshRun.status) && freshRun.status !== 'verifying') {
        // Terminal: pull the authoritative messages (the assistant's final
        // reply now lives in the thread), but keep the run/step detail
        // around so "execution details" and failure info stay visible.
        setRunCache((prev) => ({ ...prev, [runId]: { run: freshRun, steps: freshSteps } }));
        await refreshThread();
        setActiveRun(null);
        setActiveSteps([]);
        setActiveApproval(null);
      }
    } catch (err) {
      setPollFailures((n) => n + 1);
      if (!isTransient(err)) {
        // A non-transient failure (e.g. the run was deleted, or auth was lost
        // and the global handler is about to sign us out) — stop polling it.
        setSendError(friendlyError(err, 'Lost track of the running task.'));
        setActiveRun(null);
        setActiveSteps([]);
        setActiveApproval(null);
      }
      // Transient (network/timeout/Gemini-busy): say nothing new, keep ticking.
    }
  }, [activeRun, refreshThread]);

  usePoll(pollActiveRun, RUN_POLL_MS, activeRun !== null);

  async function send(text: string) {
    const message = text.trim();
    if (message.length < 1 || sending || activeRun) return;
    setSendError(null);
    setSending(true);
    // Capture before clearing below — the agent needs to know what was attached
    // in this turn, whatever its processing status (even "processing" is useful:
    // it tells the agent to expect it to finish shortly rather than conclude
    // nothing was attached at all).
    const attachedDocumentId = attachment?.documentId ?? undefined;
    // The chip's job ends once the person has gone on to ask something —
    // an upload still in flight keeps showing (and polling) regardless.
    if (attachment && (attachment.status === 'ready' || attachment.status === 'failed')) {
      clearAttachment();
    }
    // Optimistic local echo — refreshThread() replaces this with the
    // backend's stored copy once the run finishes.
    const optimistic: AgentMessage = {
      id: `local-${Date.now()}`,
      threadId: threadId ?? '',
      role: 'user',
      content: message,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    try {
      const result = await agentApi.createRun({
        message,
        threadId: threadId ?? undefined,
        clientKey: newClientKey(),
        mode: 'auto',
        documentIds: attachedDocumentId ? [attachedDocumentId] : undefined,
      });
      if (!threadId) {
        setThreadId(result.threadId);
        await storage.set(threadKey, result.threadId);
      }
      setActiveRun({
        _id: result.runId,
        threadId: result.threadId,
        goal: message,
        status: result.status,
        autonomy: 'ask_sensitive',
        stepCount: 0,
        tokensUsed: 0,
      });
      setActiveSteps([]);
      setActiveApproval(null);
    } catch (err) {
      setSendError(friendlyError(err, 'Could not start the agent on that.'));
      // The optimistic bubble stays — it's what the user actually sent — but
      // without a run attached there is nothing to retry automatically.
      handsFreeRef.current = false;
    } finally {
      setSending(false);
    }
  }

  useEffect(() => {
    sendRef.current = send;
  });

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  /**
   * Enter sends, Shift+Enter inserts a newline. A multiline TextInput never
   * fires onSubmitEditing on web, so this binds the DOM node directly rather
   * than relying on React Native's synthetic key events — which is also the
   * only way to read `isComposing` and avoid sending mid-IME, as happens with
   * Indic, Japanese or Chinese input.
   *
   * The composer is behind the `!threadLoaded` gate, and unmounts entirely
   * when switching to the history tab, so a mount-time effect with no deps
   * would bind to a null ref (or a stale, now-unmounted node) and never
   * retry. Re-running this whenever threadLoaded or mode changes is what
   * actually keeps it attached to the current DOM node.
   */
  useEffect(() => {
    if (Platform.OS !== 'web' || !threadLoaded || mode !== 'chat') return;
    const node = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      // 229 is the legacy signal for "the IME is still composing".
      if (event.isComposing || event.keyCode === 229) return;
      if (event.shiftKey || event.altKey) return; // deliberate newline
      event.preventDefault();
      sendRef.current(draftRef.current);
    };

    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, [threadLoaded, mode]);

  // What the platform can do: feature-detected from the browser on web, but
  // always present on native once expo-speech-recognition/expo-speech are
  // built in — there is nothing there to probe, unlike a browser.
  useEffect(() => {
    let unsubscribeVoices = () => {};
    if (Platform.OS === 'web') {
      const support = detectSpeech();
      setCanListen(support.canListen);
      setCanSpeak(support.canSpeak);
      unsubscribeVoices = loadVoices((voices) => {
        voiceRef.current = pickFemaleVoice(voices, VOICE_LANG);
      });
    } else {
      setCanListen(true);
      setCanSpeak(true);
    }
    setSpeechReady(true);
    return () => {
      unsubscribeVoices();
      stopAllSpeaking();
      listenerRef.current?.abort();
    };
  }, []);

  // "Voice replies" is switched in Settings now, on another tab, while this
  // screen stays mounted behind it — so the saved choice is read again every
  // time this tab comes back into view, not once at start. Turning it on
  // counts from *now*: an older reply already sitting in the thread is never
  // read out just because the switch was flipped.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void storage.get(voiceKey).then((saved) => {
        if (cancelled) return;
        const wantOn = saved === '1';
        setVoiceOn((on) => {
          if (wantOn && !on) voiceOnAtRef.current = Date.now();
          if (!wantOn && on) {
            stopAllSpeaking();
            setSpeaking(false);
            handsFreeRef.current = false;
          }
          return wantOn;
        });
      });
      return () => {
        cancelled = true;
      };
    }, [voiceKey])
  );

  /** Tap to talk; tapping again while listening stops it. */
  const toggleListening = useCallback(() => {
    if (listening) {
      listenerRef.current?.stop();
      return;
    }
    // The microphone would otherwise pick up the assistant's own voice.
    stopAllSpeaking();
    setSpeaking(false);
    setVoiceNote('');
    setVoiceNoteBlocked(false);

    const handlers = {
      lang: VOICE_LANG,
      onResult: (transcript: string) => {
        if (voiceResultRef.current === 'draft') {
          // Stop was pressed: keep the words in the field for editing.
          setDraft((current) => (current.trim() ? `${current.trimEnd()} ${transcript}` : transcript));
          inputRef.current?.focus();
          return;
        }
        handsFreeRef.current = true;
        setDraft('');
        sendRef.current(transcript);
      },
      onError: (code: string) => {
        handsFreeRef.current = false;
        const text = Platform.OS === 'web' ? listenErrorText(code) : nativeListenErrorText(code);
        setVoiceNoteBlocked(Platform.OS !== 'web' && isPermissionBlockedError(code));
        if (text) setVoiceNote(text);
      },
      onEnd: () => {
        setListening(false);
        setMicLevel(0);
      },
      onLevel: (level: number) => setMicLevel(level),
    };
    const listener = Platform.OS === 'web' ? createListener(handlers) : createNativeListener(handlers);

    if (!listener) {
      setVoiceNote('This browser cannot listen. Chrome or Edge can.');
      return;
    }
    listenerRef.current = listener;
    voiceResultRef.current = 'send';
    setListening(true);
    setMicLevel(0);
    listener.start();
  }, [listening]);

  /** Ends listening from one of the composer's two buttons: Stop keeps the
   *  words in the field, Send posts them. */
  const finishListening = useCallback((then: 'send' | 'draft') => {
    voiceResultRef.current = then;
    listenerRef.current?.stop();
  }, []);

  useEffect(() => {
    startListeningRef.current = toggleListening;
  }, [toggleListening]);

  // Reads the agent's final answer aloud once a run completes, then hands the
  // microphone back if the turn started by voice — that is what makes it a
  // conversation rather than dictation. A run's progress (plan/steps) is
  // never read aloud, only the terminal assistant message that lands in
  // `messages` once refreshThread() pulls it in.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    const id = last.id ?? last._id ?? '';
    const at = last.createdAt ? new Date(last.createdAt).getTime() : 0;
    if (at <= openedAtRef.current) return;
    if (spokenIdsRef.current.has(id)) return;
    spokenIdsRef.current.add(id);

    // Replies that predate the switch stay unspoken; turning the sound on is
    // not a request to hear the last answer again.
    const shouldSpeak = voiceOn && canSpeak && at > voiceOnAtRef.current;
    if (!shouldSpeak) {
      handsFreeRef.current = false;
      return;
    }

    setManualSpeakingId(null);
    setSpeaking(true);
    const onEnd = () => {
      setSpeaking(false);
      if (handsFreeRef.current) {
        handsFreeRef.current = false;
        startListeningRef.current();
      }
    };
    if (Platform.OS === 'web') {
      speak(last.content, { lang: VOICE_LANG, voice: voiceRef.current, pitch: VOICE_TONE.pitch, rate: VOICE_TONE.rate, onEnd });
    } else {
      nativeSpeak(last.content, { lang: VOICE_LANG, pitch: VOICE_TONE.pitch, rate: VOICE_TONE.rate, onEnd });
    }
  }, [messages, voiceOn, canSpeak]);

  /** The explicit per-message "read aloud" button — works on any assistant
   *  message, not just the latest, and is independent of the `voiceOn`
   *  auto-read setting. Tapping the same message again stops it. */
  const toggleSpeakMessage = useCallback(
    (id: string, content: string) => {
      if (manualSpeakingId === id) {
        stopAllSpeaking();
        setSpeaking(false);
        setManualSpeakingId(null);
        return;
      }
      stopAllSpeaking();
      setSpeaking(false);
      handsFreeRef.current = false;
      setManualSpeakingId(id);
      const onEnd = () => setManualSpeakingId((cur) => (cur === id ? null : cur));
      if (Platform.OS === 'web') {
        speak(content, { lang: VOICE_LANG, voice: voiceRef.current, pitch: VOICE_TONE.pitch, rate: VOICE_TONE.rate, onEnd });
      } else {
        nativeSpeak(content, { lang: VOICE_LANG, pitch: VOICE_TONE.pitch, rate: VOICE_TONE.rate, onEnd });
      }
    },
    [manualSpeakingId]
  );

  async function decideApproval(decision: 'approve' | 'reject') {
    if (!activeApproval) return;
    setDeciding(decision);
    try {
      await agentApi.decideApproval(entityId(activeApproval), { decision });
      setActiveApproval(null);
      // Next poll tick picks the run back up automatically.
    } catch (err) {
      setSendError(friendlyError(err, 'Could not record that decision.'));
    } finally {
      setDeciding(null);
    }
  }

  async function cancelActiveRun() {
    if (!activeRun) return;
    setRunBusy(true);
    try {
      const updated = await agentApi.cancelRun(entityId(activeRun));
      setActiveRun(updated);
    } catch (err) {
      setSendError(friendlyError(err, 'Could not cancel the task.'));
    } finally {
      setRunBusy(false);
    }
  }

  function startNewConversation() {
    setThreadId(null);
    setMessages([]);
    setActiveRun(null);
    setActiveSteps([]);
    setActiveApproval(null);
    setSendError(null);
    setMode('chat');
    void storage.remove(threadKey);
  }

  async function loadRunDetails(runId: string) {
    setExpandedRunId(runId);
    if (runCache[runId]) return;
    try {
      const [run, steps] = await Promise.all([agentApi.getRun(runId), agentApi.getRunSteps(runId)]);
      setRunCache((prev) => ({ ...prev, [runId]: { run, steps } }));
    } catch (err) {
      setSendError(friendlyError(err, 'Could not load that run.'));
    }
  }

  // The Chat / Task history switch lives in the shared header, centred, where
  // a page title would otherwise be (see AppHeader in _layout.tsx); "start a
  // new conversation" sits at the header's right edge and is always there,
  // so it is in the same place whether the chat is empty, mid-conversation or
  // showing the task history (from which it also returns to the chat).
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: () => (
        <SegmentedToggle
          options={[
            { value: 'chat', label: 'Chat' },
            { value: 'history', label: 'Task history' },
          ]}
          value={mode}
          onChange={setMode}
        />
      ),
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New conversation"
          onPress={startNewConversation}
          hitSlop={4}
          style={({ pressed }) => [styles.newChatButton, pressed && styles.newChatButtonPressed]}
        >
          <PlusIcon size={26} color={colors.text} strokeFactor={0.065} />
        </Pressable>
      ),
    });
    // startNewConversation only touches setters and threadKey.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigation, mode, threadKey]);

  const activeRunId = activeRun ? entityId(activeRun) : null;
  const micDisabled = sending || !!activeRun;
  /**
   * The composer has two shapes. At rest it is one row: +, the field, mic,
   * send — the text fills that single line like any ordinary field,
   * growing character by character but not yet changing the composer's own
   * shape. Only once the text actually wraps to a second line does it open
   * up: the text takes the full width on top and grows upward line by
   * line, with the buttons in a row beneath. Listening always uses the
   * one-row shape, with the waveform where the text would be.
   *
   * The switch is keyed off the field's own measured content height
   * (openOnWrap below) rather than merely "is there any text" — keying it
   * off non-empty text made the composer jump straight to the taller
   * two-row shape on the very first character, before the single line was
   * even full. On Android that jump happened after the OS had already
   * panned the screen to clear the keyboard for the one-row shape's
   * height, so the newly taller composer's top edge ended up repositioned
   * behind the keyboard instead of above it.
   */
  // Reckoned against *rest's* width (narrower — it shares the row with the
  // +/mic/send buttons), the same as the web measurement below, and not
  // open's: rest is what the text is actually confined to right up until
  // the switch happens, so that's the width whose line it should open on
  // filling — not some wider width it hasn't been laid out at yet. Using
  // open's width here instead (as an earlier version of this did) deferred
  // the switch until well past the point the rest-shaped field's fixed
  // one-line height already had no room left for what was typed, which is
  // what made typing past that point feel like it wasn't landing anywhere
  // rather than like the same field growing a line.
  const nativeWrapHeight =
    Platform.OS !== 'web'
      ? estimateWrappedLines(draft, composerCardWidth - INPUT_REST_PAD_LEFT - INPUT_REST_PAD_RIGHT) *
        INPUT_LINE_HEIGHT
      : INPUT_LINE_HEIGHT;
  const openOnWrap = Platform.OS === 'web' ? webWrapHeight : nativeWrapHeight;
  // The `draft.length > 0` guard is a fast-path for the empty case: it
  // keeps the composer in its one-row shape the instant the draft clears
  // (e.g. right after sending), without waiting on the next measurement
  // event to catch up and report the field's now-empty content height.
  const composerOpen = !listening && draft.length > 0 && openOnWrap > INPUT_LINE_HEIGHT * 1.5;

  // Animates the rest↔open switch above (and each added line once open)
  // instead of letting it snap straight to its new size in one frame — the
  // mounted-ref guard just skips arming it for the very first render, where
  // there's nothing yet to transition from. Not needed on web, which has
  // its own separate height handling (webInputHeight below).
  const composerOpenMounted = useRef(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (composerOpenMounted.current) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    } else {
      composerOpenMounted.current = true;
    }
  }, [composerOpen]);

  // Web only: a textarea keeps whatever height it is given, so the text's
  // natural height is measured (by collapsing the box for an instant and
  // reading how far its content runs) each time the text or shape changes.
  // Measuring this way also lets the box shrink again when lines are deleted.
  // This one only matters once already open (sizing the open box to its
  // content) — composerOpen here reflects the padding actually applied at
  // measurement time, which must match for the reading to mean anything.
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !threadLoaded || mode !== 'chat') return;
    const node = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!node || !node.style) return;
    const previous = node.style.height;
    node.style.height = '0px';
    const natural = node.scrollHeight;
    node.style.height = previous;
    setWebTextHeight(natural);
  }, [draft, composerOpen, threadLoaded, mode]);

  // Web only: the rest→open wrap signal (webWrapHeight). Unlike the
  // measurement above, this one must stay valid while still at rest, so it
  // can't read the real node's current padding (at rest, that padding's
  // own height already clears the wrap threshold before any text does —
  // exactly the bug this replaces: a single typed character immediately
  // read as "wrapped"). Instead it forces the field's rest-width padding
  // and zero vertical padding onto the node just long enough to read its
  // pure content height, then restores whatever was there, so the reading
  // never depends on which shape is currently showing.
  useLayoutEffect(() => {
    if (Platform.OS !== 'web' || !threadLoaded || mode !== 'chat') return;
    const node = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!node || !node.style) return;
    const previous = {
      height: node.style.height,
      paddingTop: node.style.paddingTop,
      paddingBottom: node.style.paddingBottom,
      paddingLeft: node.style.paddingLeft,
      paddingRight: node.style.paddingRight,
    };
    node.style.height = '0px';
    node.style.paddingTop = '0px';
    node.style.paddingBottom = '0px';
    node.style.paddingLeft = `${INPUT_REST_PAD_LEFT}px`;
    node.style.paddingRight = `${INPUT_REST_PAD_RIGHT}px`;
    const wrapped = node.scrollHeight;
    node.style.height = previous.height;
    node.style.paddingTop = previous.paddingTop;
    node.style.paddingBottom = previous.paddingBottom;
    node.style.paddingLeft = previous.paddingLeft;
    node.style.paddingRight = previous.paddingRight;
    setWebWrapHeight(wrapped);
  }, [draft, threadLoaded, mode]);

  const openMin = INPUT_LINE_HEIGHT + INPUT_OPEN_PAD_TOP + INPUT_OPEN_PAD_BOTTOM;
  const openMax = INPUT_LINE_HEIGHT * INPUT_MAX_LINES + INPUT_OPEN_PAD_TOP + INPUT_OPEN_PAD_BOTTOM;
  const webInputHeight =
    Platform.OS === 'web' && composerOpen
      ? { height: Math.min(openMax, Math.max(openMin, webTextHeight)) }
      : null;
  const sendDisabled = listening ? false : sending || !!activeRun || draft.trim().length < 1;

  return (
    // Android now handles the keyboard itself (app.config.js sets
    // softwareKeyboardLayoutMode: 'pan'), so this only needs to do anything
    // on iOS — a second, RN-driven shift on top of Android's own was what
    // left the composer sitting partly behind the keyboard while typing.
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      {mode === 'chat' ? (
        !threadLoaded ? (
          <Loading label="Loading your conversation…" />
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              style={styles.thread}
              contentContainerStyle={[styles.threadContent, { paddingBottom: spacing.xl + floatingBarHeight }]}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
            >
              <View style={[styles.threadInner, { maxWidth: contentWidth }]}>
                <ErrorNote message={threadError} />
                {messages.length === 0 && !activeRun ? (
                  <View style={styles.intro}>
                    <View style={styles.introBadge}>
                      <AssistantIcon size={26} color={colors.blue500} />
                    </View>
                    <Text style={styles.introTitle}>
                      Hi{firstName ? ` ${firstName}` : ''}, what's on your mind?
                    </Text>
                    <View style={styles.introSuggestions}>
                      {INTRO_SUGGESTIONS.map((item) => (
                        <Pressable
                          key={item.prompt}
                          onPress={() => send(item.prompt)}
                          accessibilityRole="button"
                          style={({ pressed }) => [styles.suggestionRow, pressed && styles.suggestionRowPressed]}
                        >
                          {item.icon}
                          <Text style={styles.suggestionLabel}>{item.label}</Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ) : (
                  messages.map((message) => {
                    const isLastAssistant =
                      message.role === 'assistant' && message === messages[messages.length - 1];
                    const linkedRunId = message.runId ?? null;
                    const cached = linkedRunId ? runCache[linkedRunId] : null;
                    const msgId = message.id ?? message._id ?? '';
                    return (
                      <MessageBubble
                        key={msgId}
                        message={message}
                        run={cached && expandedRunId === linkedRunId ? cached.run : null}
                        steps={cached && expandedRunId === linkedRunId ? cached.steps : []}
                        showDetailsToggle={!!linkedRunId && expandedRunId !== linkedRunId}
                        onShowDetails={() => linkedRunId && loadRunDetails(linkedRunId)}
                        reconnecting={isLastAssistant && pollFailures >= 2}
                        canSpeak={speechReady && canSpeak}
                        speakingThis={manualSpeakingId === msgId}
                        onToggleSpeak={() => toggleSpeakMessage(msgId, message.content)}
                      />
                    );
                  })
                )}

                {activeRun ? (
                  <View style={[styles.bubbleRow, styles.rowLeft]}>
                    <View style={[styles.bubble, styles.assistantBubble]}>
                      <Text style={styles.bubbleText}>{activeRun.goal}</Text>
                      {activeApproval ? (
                        <ApprovalCard approval={activeApproval} onDecide={decideApproval} deciding={deciding} />
                      ) : null}
                      <RunCard
                        run={activeRun}
                        steps={activeSteps}
                        onCancel={cancelActiveRun}
                        busy={runBusy}
                        reconnecting={pollFailures >= 2}
                      />
                    </View>
                  </View>
                ) : null}
              </View>
            </ScrollView>

            {/* Floats over the thread instead of pushing it up, so the
                composer (and this status/attachment/error stack above it)
                reads as one lifted card rather than a bar that eats into
                the message area. Its own background is transparent (see
                composerCard/composerDock), so the last message can scroll
                up underneath and show through — threadContent's bottom
                padding, set to this view's measured height, is what makes
                that last bit of scrolling possible at all. */}
            <View style={styles.floatingBar} onLayout={(e) => setFloatingBarHeight(e.nativeEvent.layout.height)}>
            {listening || speaking || voiceNote ? (
              <View style={styles.voiceStatus}>
                <Text style={[styles.voiceStatusText, { flexShrink: 1 }]}>
                  {listening
                    ? 'Listening… pause to send, or tap Stop to edit first.'
                    : speaking
                    ? 'Speaking…'
                    : voiceNote}
                </Text>
                {!listening && !speaking && voiceNoteBlocked ? (
                  <Pressable onPress={() => void openPermissionSettings()} hitSlop={8}>
                    <Text style={[styles.voiceStatusText, styles.voiceStatusLink]}>Open Settings</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {attachment ? (
              <View style={styles.attachmentChip}>
                <View style={styles.attachmentIcon}>{attachmentIcon(attachment.mimeType, attachment.name)}</View>
                <View style={styles.attachmentInfo}>
                  <Text style={styles.attachmentName} numberOfLines={1}>
                    {attachment.name}
                  </Text>
                  <Text style={[styles.attachmentStatus, attachment.status === 'failed' && styles.attachmentStatusError]}>
                    {attachment.status === 'uploading'
                      ? `Uploading… ${Math.round((attachment.progress ?? 0) * 100)}%${
                          attachment.size ? ` of ${humanSize(attachment.size)}` : ''
                        }`
                      : attachment.status === 'processing'
                      ? (attachment.mimeType ?? '').startsWith('image/')
                        ? 'Reading the image…'
                        : 'Reading the document…'
                      : attachment.status === 'ready'
                      ? 'Ready — ask me anything about it'
                      : attachment.error ?? 'Something went wrong.'}
                  </Text>
                </View>
                {attachment.status === 'uploading' || attachment.status === 'processing' ? (
                  <ActivityIndicator size="small" color={colors.blue500} />
                ) : (
                  <Pressable accessibilityRole="button" accessibilityLabel="Remove attachment" onPress={clearAttachment} hitSlop={8}>
                    <Text style={styles.attachmentDismiss}>✕</Text>
                  </Pressable>
                )}
              </View>
            ) : null}

            <ErrorNote message={sendError} />

            {/* The composer grows upward as text is added, which shortens the
                thread above it; following each change of its height keeps
                the latest message in view instead of sliding under it. */}
            <View
              style={styles.composerDock}
              onLayout={() => scrollRef.current?.scrollToEnd({ animated: false })}
            >
              <View
                style={styles.composerCard}
                onLayout={
                  Platform.OS === 'web' ? undefined : (e) => setComposerCardWidth(e.nativeEvent.layout.width)
                }
              >
                <TextInput
                  ref={inputRef}
                  style={[
                    styles.input,
                    composerOpen ? styles.inputOpen : styles.inputRest,
                    composerOpen && Platform.OS !== 'web' && styles.inputOpenNativeControlsGap,
                    listening && styles.inputHidden,
                    webInputHeight,
                  ]}
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={listening ? '' : activeRun ? 'Working on it…' : COMPOSER_PLACEHOLDERS[placeholderIndex]}
                  placeholderTextColor={colors.textMuted}
                  multiline
                  maxLength={4000}
                  editable={!sending && !activeRun && !listening}
                  // On a phone the keyboard's Enter key starts a new line —
                  // the field grows upward to hold it — and the arrow button
                  // sends. On web, Enter sends and Shift+Enter is the new
                  // line; that is bound on the DOM node (see the keydown
                  // effect above), since a textarea never submits by itself.
                  submitBehavior="newline"
                />
                {listening ? (
                  <View style={styles.waveSlot}>
                    <MicWave level={micLevel} />
                  </View>
                ) : null}
                <View
                  style={[
                    styles.controls,
                    composerOpen && Platform.OS !== 'web' && styles.controlsOpenNative,
                    !composerOpen && styles.controlsRest,
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Attach a document or image"
                    onPress={pickAndAttachDocument}
                    disabled={attachment?.status === 'uploading' || listening}
                    style={({ pressed }) => [
                      styles.composerButton,
                      (attachment?.status === 'uploading' || listening) && styles.dimmed,
                      pressed && styles.pressed,
                    ]}
                  >
                    <PlusIcon size={22} color={colors.text} />
                  </Pressable>
                  <View style={styles.controlsGap} />
                  {listening ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Stop listening and keep the words to edit"
                      onPress={() => finishListening('draft')}
                      style={({ pressed }) => [styles.composerButton, styles.stopButton, pressed && styles.pressed]}
                    >
                      <View style={styles.stopSquare} />
                    </Pressable>
                  ) : speechReady && canListen ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Speak to the assistant"
                      onPress={toggleListening}
                      disabled={micDisabled}
                      style={({ pressed }) => [
                        styles.composerButton,
                        micDisabled && styles.dimmed,
                        pressed && styles.pressed,
                      ]}
                    >
                      <MicGlyph />
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={listening ? 'Stop listening and send' : 'Send to assistant'}
                    onPress={() => (listening ? finishListening('send') : send(draft))}
                    disabled={sendDisabled}
                    style={({ pressed }) => [
                      styles.sendButton,
                      sendDisabled && styles.dimmed,
                      pressed && styles.pressed,
                    ]}
                  >
                    {sending ? <ActivityIndicator size="small" color={colors.text} /> : <SendArrow />}
                  </Pressable>
                </View>
              </View>
            </View>
            </View>
          </>
        )
      ) : (
        <HistoryPanel
          runCache={runCache}
          setRunCache={setRunCache}
          activeRunId={activeRunId}
          onCancel={async (id) => {
            try {
              await agentApi.cancelRun(id);
            } catch (err) {
              setSendError(friendlyError(err, 'Could not cancel that task.'));
            }
          }}
          onRetry={async (id) => {
            try {
              await agentApi.retryRun(id);
            } catch (err) {
              setSendError(friendlyError(err, 'Could not retry that task.'));
            }
          }}
        />
      )}
    </KeyboardAvoidingView>
  );
}

/** Completed-task history, failure detail, and per-run execution detail. */
function HistoryPanel({
  runCache,
  setRunCache,
  activeRunId,
  onCancel,
  onRetry,
}: {
  runCache: Record<string, { run: AgentRun; steps: AgentStep[] }>;
  setRunCache: React.Dispatch<React.SetStateAction<Record<string, { run: AgentRun; steps: AgentStep[] }>>>;
  activeRunId: string | null;
  onCancel: (runId: string) => Promise<void>;
  onRetry: (runId: string) => Promise<void>;
}) {
  const data = useApi(() => agentApi.listRuns({ limit: 50 }), []);
  const contentWidth = useContentWidth();
  const [openId, setOpenId] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<string | null>(null);

  async function toggle(run: AgentRun) {
    const id = entityId(run);
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (!runCache[id]) {
      try {
        const steps = await agentApi.getRunSteps(id);
        setRunCache((prev) => ({ ...prev, [id]: { run, steps } }));
      } catch {
        /* row still expands; steps just stay empty until a retry succeeds */
      }
    }
  }

  if (data.loading) return <Loading label="Loading task history…" />;

  return (
    <FlatList
      style={styles.root}
      contentContainerStyle={[styles.historyContent, { maxWidth: contentWidth }]}
      data={data.data ?? []}
      keyExtractor={(item) => entityId(item)}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
      ListEmptyComponent={<Empty title="No tasks yet" hint="Send the assistant a goal from the chat tab." />}
      ListHeaderComponent={<ErrorNote message={data.error} />}
      renderItem={({ item }) => {
        const id = entityId(item);
        const open = openId === id;
        const cached = runCache[id];
        const isLive = id === activeRunId;
        return (
          <Card>
            <Pressable onPress={() => toggle(item)} accessibilityRole="button">
              <View style={styles.pillRow}>
                <Pill text={runStatusLabel(item.status)} tone={runStatusTone(item.status)} />
                {isLive ? <Pill text="live" tone="good" /> : null}
              </View>
              <Text style={styles.historyGoal} numberOfLines={open ? undefined : 2}>
                {item.goal}
              </Text>
              <Body muted>{when(item.createdAt)}</Body>
            </Pressable>

            {open ? (
              <RunCard
                run={cached?.run ?? item}
                steps={cached?.steps ?? []}
                onCancel={
                  isActiveStatus(item.status)
                    ? async () => {
                        setRowBusy(id);
                        await onCancel(id);
                        setRowBusy(null);
                        setRunCache((prev) => {
                          const next = { ...prev };
                          delete next[id];
                          return next;
                        });
                      }
                    : undefined
                }
                onRetry={
                  item.status === 'failed'
                    ? async () => {
                        setRowBusy(id);
                        await onRetry(id);
                        setRowBusy(null);
                      }
                    : undefined
                }
                busy={rowBusy === id}
              />
            ) : null}
          </Card>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },

  /** "New conversation", at the header's right edge. */
  newChatButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newChatButtonPressed: { backgroundColor: colors.surfaceRaised },
  pressed: { opacity: 0.7 },
  dimmed: { opacity: 0.4 },

  thread: { flex: 1 },
  threadContent: { padding: spacing.lg, paddingBottom: spacing.xl },
  threadInner: { width: '100%', maxWidth: 720, alignSelf: 'center' },

  /** Pins the status/attachment/error/composer stack to the bottom of the
   *  screen, floating over the thread instead of sitting in flow and
   *  pushing it up — the thread fills the whole space behind it. */
  floatingBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },

  intro: { paddingTop: spacing.xxl * 1.6, paddingBottom: spacing.xxl, alignItems: 'center' },
  introBadge: {
    width: 52,
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.lg,
  },
  introTitle: {
    ...type.h1,
    fontSize: 24,
    lineHeight: 31,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  introSuggestions: { alignSelf: 'stretch', gap: spacing.xs },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
  },
  suggestionRowPressed: { backgroundColor: colors.surfaceRaised },
  suggestionLabel: { ...type.body, fontSize: 15, lineHeight: 21, color: colors.text, flex: 1 },

  bubbleRow: { flexDirection: 'row', marginBottom: spacing.lg, width: '100%' },
  rowLeft: { justifyContent: 'flex-start' },
  rowRight: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '92%',
    flexShrink: 1,
    borderRadius: radius.lg,
  },
  /** The user's own message keeps a light rounded bubble, right-aligned —
   *  a neutral grey (the app's existing "raised surface" tone) rather than
   *  the accent blue, matching how a chat product's own user turn reads:
   *  present but quiet, so the assistant's reply is what draws the eye. */
  userBubble: {
    backgroundColor: colors.surfaceRaised,
    borderBottomRightRadius: radius.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  /** The assistant's reply carries no box at all — no border, no fill,
   *  full width — so it reads as flowing prose rather than a chat bubble,
   *  the one deliberate visual break from this app's usual bordered-card
   *  convention, specific to this screen. */
  assistantBubble: { maxWidth: '100%', paddingVertical: spacing.xs },
  bubbleText: { fontSize: 16, lineHeight: 24, color: colors.text },
  userText: { color: colors.text },
  showDetails: { ...type.small, color: colors.blue500, fontWeight: '600', marginTop: spacing.sm },

  actionRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  actionButton: {
    width: 30,
    height: 30,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionButtonPressed: { backgroundColor: colors.surfaceRaised },

  pillRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginBottom: spacing.xs },

  runCard: {
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
    marginTop: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  runHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  runHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  runToggle: { ...type.small, color: colors.textMuted, fontWeight: '600' },
  reconnecting: { ...type.small, color: colors.warningText },

  planBlock: { gap: 2 },
  planLabel: { ...type.label, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  planStep: { ...type.small, color: colors.text },

  stepsBlock: { gap: spacing.sm },
  stepRow: {
    ...edge,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 2,
  },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' },
  stepIndex: { ...type.label, color: colors.textMuted },
  stepName: { ...type.small, color: colors.text, fontWeight: '600' },
  stepMeta: { ...type.small, color: colors.textMuted },
  stepResult: { ...type.small, color: colors.text },
  stepError: { ...type.small, color: colors.dangerText },

  imageRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  imageThumb: { width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },

  terminationText: { ...type.small, color: colors.warningText },
  runMetaRow: { flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' },
  runMeta: { ...type.small, color: colors.textMuted },
  runActions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', justifyContent: 'flex-end' },

  approvalCard: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginTop: spacing.md,
    gap: spacing.xs,
  },
  approvalTool: { ...type.body, color: colors.text, fontWeight: '600' },
  approvalSummary: { ...type.small, color: colors.text },

  voiceStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xs,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  voiceStatusLink: { textDecorationLine: 'underline', fontWeight: '600' },
  voiceStatusText: { ...type.small, color: colors.blue500 },

  attachmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    maxWidth: 720,
    width: 'auto',
    alignSelf: 'center',
  },
  attachmentIcon: { width: 22, alignItems: 'center' },
  attachmentInfo: { flexShrink: 1 },
  attachmentName: { ...type.small, fontWeight: '600', color: colors.text },
  attachmentStatus: { ...type.small, color: colors.textMuted },
  attachmentStatusError: { color: colors.dangerText },
  attachmentDismiss: { ...type.body, color: colors.textMuted, paddingHorizontal: spacing.xs },

  /** The strip the composer floats in, pinned over the thread (see
   *  floatingBar) rather than reserving its own space below it. */
  composerDock: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: 'transparent',
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  /** The composer card itself: one solid card lifted off the page by a
   *  soft shadow, sitting on top of the thread — only the empty strip
   *  around it (composerDock) stays transparent, so the scrolled-up
   *  thread shows through the gap around the card, not through the card
   *  itself. */
  composerCard: {
    backgroundColor: colors.surface,
    borderRadius: 30,
    minHeight: COMPOSER_REST_HEIGHT,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0px 8px 28px rgba(28, 35, 51, 0.13), 0px 1px 3px rgba(28, 35, 51, 0.08)' } as object)
      : {
          shadowColor: '#1C2333',
          shadowOffset: { width: 0, height: 6 },
          shadowOpacity: 0.14,
          shadowRadius: 14,
          elevation: 8,
        }),
  },
  input: {
    fontSize: INPUT_FONT_SIZE,
    lineHeight: INPUT_LINE_HEIGHT,
    color: colors.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    // Android pads a text field above and below the glyphs by default,
    // which would push the single resting line off centre.
    includeFontPadding: false,
    textAlignVertical: 'top',
    // Web renders this as a <textarea>, which draws the browser's own focus
    // ring outside the rounded card. A focused textarea's outline-style
    // defaults to "auto", which lets the browser pick its own width and
    // ignore outlineWidth: 0 — pinning the style to "solid" stops that.
    ...(Platform.OS === 'web' ? { outlineStyle: 'solid', outlineWidth: 0, resize: 'none' } : null),
  },
  /** At rest: exactly the card's height, the one line centred, with room
   *  left for + on one side and mic + send on the other (those sit on top
   *  of the field, see controlsRest). */
  inputRest: {
    height: COMPOSER_REST_HEIGHT,
    paddingTop: (COMPOSER_REST_HEIGHT - INPUT_LINE_HEIGHT) / 2,
    paddingBottom: (COMPOSER_REST_HEIGHT - INPUT_LINE_HEIGHT) / 2,
    paddingLeft: INPUT_REST_PAD_LEFT,
    paddingRight: INPUT_REST_PAD_RIGHT,
  },
  /** Opened up: the text has the card's full width. On Android the field
   *  sizes itself to its text between these two bounds; on web the height
   *  is set from a measurement (webInputHeight). */
  inputOpen: {
    paddingTop: INPUT_OPEN_PAD_TOP,
    paddingBottom: INPUT_OPEN_PAD_BOTTOM,
    paddingHorizontal: INPUT_OPEN_PAD_HORIZONTAL,
    minHeight: INPUT_LINE_HEIGHT + INPUT_OPEN_PAD_TOP + INPUT_OPEN_PAD_BOTTOM,
    maxHeight: INPUT_LINE_HEIGHT * INPUT_MAX_LINES + INPUT_OPEN_PAD_TOP + INPUT_OPEN_PAD_BOTTOM,
  },
  /** Native only, layered on top of inputOpen (see controlsOpenNative for
   *  why): reserves a blank strip the height of the button row at the
   *  field's own bottom, so growing by a line only ever adds room *above*
   *  that reserved strip — never shifts where the strip itself starts. */
  inputOpenNativeControlsGap: {
    paddingBottom: INPUT_OPEN_PAD_BOTTOM + CONTROLS_ROW_HEIGHT,
    minHeight: INPUT_LINE_HEIGHT + INPUT_OPEN_PAD_TOP + INPUT_OPEN_PAD_BOTTOM + CONTROLS_ROW_HEIGHT,
    maxHeight:
      INPUT_LINE_HEIGHT * INPUT_MAX_LINES + INPUT_OPEN_PAD_TOP + INPUT_OPEN_PAD_BOTTOM + CONTROLS_ROW_HEIGHT,
  },
  /** While listening the field stays mounted (so it keeps its text and
   *  place) but is not shown; the waveform stands in for it. */
  inputHidden: { opacity: 0 },
  /** The button row. Opened up, on web this is still an ordinary row under
   *  the text (controlsOpenNative below overrides it for native). */
  controls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingTop: 2,
    paddingBottom: spacing.sm,
  },
  /** Native only. Left as an ordinary row after the text (as web still has
   *  it), growing the text by a line pushed this row down by a line too —
   *  each new line added as much space *below* the row as above it, which
   *  read as the buttons sinking rather than the text alone growing
   *  upward above a row that stays put. Pinning this row to the card's own
   *  bottom instead, with the text reserving a strip the row's own height
   *  for it (inputOpenNativeControlsGap), means the row's position never
   *  moves at all — only the text above it grows. */
  controlsOpenNative: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: CONTROLS_ROW_HEIGHT,
    paddingTop: 0,
  },
  /** At rest the same row is laid over the field instead, so the field does
   *  not have to move in the tree (which would drop the keyboard) when the
   *  composer changes shape. Touches between the buttons fall through to
   *  the field underneath. */
  controlsRest: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    paddingTop: 0,
    paddingBottom: 0,
    pointerEvents: 'box-none',
  },
  controlsGap: { flex: 1, pointerEvents: 'none' },
  waveSlot: {
    position: 'absolute',
    left: 56,
    right: 108,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    pointerEvents: 'none',
  },
  micWave: { flexDirection: 'row', alignItems: 'center', gap: 3, height: WAVE_MAX_HEIGHT + 2 },
  micWaveBar: { width: 3, borderRadius: 2, backgroundColor: colors.text },
  composerButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stopButton: { backgroundColor: colors.surfaceRaised },
  stopSquare: { width: 12, height: 12, borderRadius: 3, backgroundColor: colors.text },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.blue200,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrow: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center' },
  arrowHead: {
    position: 'absolute',
    top: 6,
    width: 11,
    height: 11,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: colors.text,
    borderTopLeftRadius: 2,
    transform: [{ rotate: '45deg' }],
  },
  arrowShaft: {
    position: 'absolute',
    top: 6,
    width: 2.5,
    height: 11,
    borderRadius: 2,
    backgroundColor: colors.text,
  },

  mic: { width: 22, height: 22, alignItems: 'center', justifyContent: 'flex-start' },
  micCapsule: {
    width: 9,
    height: 12,
    borderRadius: 4.5,
    backgroundColor: colors.text,
  },
  micBase: {
    marginTop: -5,
    width: 15,
    height: 9,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.text,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  micStem: { width: 2, height: 4, backgroundColor: colors.text },

  historyContent: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  historyGoal: { ...type.body, color: colors.text, fontWeight: '600', marginBottom: 2 },
});

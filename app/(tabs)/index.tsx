import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Markdown from 'react-native-markdown-display';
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
} from '../../src/components/ui';
import { buildUploadForm, humanSize, pickDocument, sizeLimitError } from '../../src/lib/documentUpload';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { DashboardSummary } from '../../src/components/DashboardSummary';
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
import { colors, edge, radius, shadow, spacing, type } from '../../src/theme';

const THREAD_ID_KEY_BASE = 'canaresai.agentThreadId';
const VOICE_KEY_BASE = 'canaresai.voiceReplies';
/** Matches the telephony agent's language so both sound the same. */
const VOICE_LANG = 'en-IN';
/** The composer input's height range — one line's worth up to about six,
 *  beyond which it scrolls internally instead of pushing the thread around. */
const INPUT_MIN_HEIGHT = 34;
const INPUT_MAX_HEIGHT = 140;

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
          <Markdown style={markdownStyles}>{message.content}</Markdown>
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
function MicGlyph({ listening }: { listening: boolean }) {
  return (
    <View style={styles.mic}>
      <View style={[styles.micCapsule, listening && styles.micCapsuleActive]} />
      <View style={[styles.micBase, listening && styles.micBaseActive]} />
      <View style={[styles.micStem, listening && styles.micBaseActive]} />
    </View>
  );
}

/** Per-bar baseline heights (before the live level is added), so the five
 *  bars read as an uneven waveform rather than a flat row even at silence. */
const WAVE_BAR_BASE = [0.35, 0.6, 0.9, 0.55, 0.3];

/**
 * A small animated "listening" waveform: five bars that always idle-pulse
 * (so there's visible life even where `level` never arrives — not every
 * platform/browser can meter input, see onLevel in speech.ts/nativeVoice.ts)
 * and additionally stretch toward `level` (0-1, live input volume) when it
 * does. Mounted only while actually listening — see its call site.
 */
function MicWave({ level }: { level: number }) {
  const idle = useRef(WAVE_BAR_BASE.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const loops = idle.map((value, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(value, { toValue: 1, duration: 420 + i * 70, useNativeDriver: false }),
          Animated.timing(value, { toValue: 0, duration: 420 + i * 70, useNativeDriver: false }),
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
        const height = Animated.add(
          value.interpolate({ inputRange: [0, 1], outputRange: [base * 0.5, base] }),
          level * 0.6
        ).interpolate({ inputRange: [0, 1.3], outputRange: [4, 22], extrapolate: 'clamp' });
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

/** Markdown styling for assistant replies, built from this app's own type
 *  scale and palette rather than the library's defaults, so a reply reads
 *  like the rest of the app (headings, bold, lists, links, code, tables). */
const markdownStyles = StyleSheet.create({
  body: { ...type.body, color: colors.text },
  heading1: { ...type.h1, color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  heading2: { ...type.h2, color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  heading3: { ...type.h3, color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  heading4: { ...type.h3, color: colors.text, marginTop: spacing.xs, marginBottom: 2 },
  strong: { fontWeight: '700' },
  em: { fontStyle: 'italic' },
  paragraph: { marginTop: 0, marginBottom: spacing.sm },
  bullet_list: { marginBottom: spacing.sm },
  ordered_list: { marginBottom: spacing.sm },
  list_item: { flexDirection: 'row', marginBottom: 2 },
  bullet_list_icon: { ...type.body, color: colors.textMuted, marginRight: spacing.xs },
  ordered_list_icon: { ...type.body, color: colors.textMuted, marginRight: spacing.xs },
  link: { color: colors.blue500, textDecorationLine: 'underline' },
  code_inline: {
    ...type.mono,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: 4,
    borderRadius: radius.sm,
  },
  code_block: {
    ...type.mono,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  fence: {
    ...type.mono,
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
  th: { ...type.small, color: colors.textMuted, fontWeight: '700', padding: spacing.xs },
  td: { ...type.small, color: colors.text, padding: spacing.xs },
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

export default function Assistant() {
  const { user } = useAuth();
  const threadKey = userScopedKey(THREAD_ID_KEY_BASE, user?.id ?? null);
  const voiceKey = userScopedKey(VOICE_KEY_BASE, user?.id ?? null);
  const contentWidth = useContentWidth();

  const [mode, setMode] = useState<'chat' | 'history'>('chat');
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threadLoaded, setThreadLoaded] = useState(false);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [threadError, setThreadError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  /** Tracks the input's content height so it grows with longer messages
   *  (clamped in the render below) instead of staying pinned to one row. */
  const [inputHeight, setInputHeight] = useState(INPUT_MIN_HEIGHT);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  /** The one real stand-in for a reference chat product's "Think" control:
   *  the agent API already accepts `mode: 'plan_only'`, which has the
   *  assistant stop after planning instead of carrying out the steps. Off
   *  (plain `auto`) by default, same as before this existed. */
  const [planOnly, setPlanOnly] = useState(false);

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
        mode: planOnly ? 'plan_only' : 'auto',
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
    // Every clearing path (send, voice dictation) sets draft back to '' —
    // catching it here, rather than resetting inputHeight at each call site,
    // means the box always snaps back to one line once it's actually empty.
    if (draft === '') setInputHeight(INPUT_MIN_HEIGHT);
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

    // Restore the sound preference, but treat it as switched on *now* so an
    // old reply sitting in the restored thread is never read out on load.
    void storage.get(voiceKey).then((saved) => {
      if (saved === '1') {
        voiceOnAtRef.current = Date.now();
        setVoiceOn(true);
      }
    });
    return () => {
      unsubscribeVoices();
      stopAllSpeaking();
      listenerRef.current?.abort();
    };
  }, [voiceKey]);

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
    setListening(true);
    setMicLevel(0);
    listener.start();
  }, [listening]);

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

  const toggleVoice = useCallback(() => {
    setVoiceOn((on) => {
      if (on) {
        stopAllSpeaking();
        setSpeaking(false);
        handsFreeRef.current = false;
      } else {
        voiceOnAtRef.current = Date.now();
      }
      void storage.set(voiceKey, on ? '0' : '1');
      return !on;
    });
  }, [voiceKey]);

/** The explicit per-message "read aloud" button — works on any assistant
   *  message, not just the latest, and is independent of the `voiceOn`
   *  auto-read toggle. Tapping the same message again stops it. */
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

  const activeRunId = activeRun ? entityId(activeRun) : null;
  const micDisabled = sending || !!activeRun;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
    >
      <View style={styles.modeRow}>
        <View style={styles.modeSegmented}>
          <Pressable onPress={() => setMode('chat')} style={[styles.modeTab, mode === 'chat' && styles.modeTabActive]}>
            <Text style={[styles.modeTabText, mode === 'chat' && styles.modeTabTextActive]}>Chat</Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('history')}
            style={[styles.modeTab, mode === 'history' && styles.modeTabActive]}
          >
            <Text style={[styles.modeTabText, mode === 'history' && styles.modeTabTextActive]}>Task history</Text>
          </Pressable>
        </View>
        {mode === 'chat' && messages.length > 0 ? (
          <Pressable onPress={startNewConversation} style={styles.newChatButton} accessibilityRole="button">
            <Text style={styles.newChatText}>New conversation</Text>
          </Pressable>
        ) : null}
      </View>

      {mode === 'chat' ? (
        !threadLoaded ? (
          <Loading label="Loading your conversation…" />
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              style={styles.thread}
              contentContainerStyle={styles.threadContent}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
            >
              <View style={[styles.threadInner, { maxWidth: contentWidth }]}>
                <ErrorNote message={threadError} />
                {messages.length === 0 && !activeRun ? (
                  <View style={styles.intro}>
                    <DashboardSummary />
                    <Text style={styles.introTitle}>Canares AI Assistant</Text>
                    <Text style={styles.introBody}>
                      Ask about your schedule, leave a message, or give it a goal in plain words — it plans the
                      steps, calls the tools it needs (calendar, reminders, documents, OCR, calls, WhatsApp), and
                      pauses for your approval before any sensitive action.
                    </Text>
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

            {listening || speaking || voiceNote ? (
              <View style={styles.voiceStatus}>
                {listening ? <MicWave level={micLevel} /> : null}
                <Text style={[styles.voiceStatusText, { flexShrink: 1 }]}>
                  {listening ? 'Listening…' : speaking ? 'Speaking…' : voiceNote}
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
                      ? 'Extracting text (OCR)…'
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

            <View style={styles.composer}>
              <View style={styles.composerPill}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Attach a document"
                  onPress={pickAndAttachDocument}
                  disabled={attachment?.status === 'uploading'}
                  style={({ pressed }) => [
                    styles.composerIconButton,
                    attachment?.status === 'uploading' && styles.sendDisabled,
                    pressed && styles.sendPressed,
                  ]}
                >
                  <PlusIcon size={16} color={colors.textMuted} />
                </Pressable>
                <Pressable
                  accessibilityRole="switch"
                  accessibilityState={{ checked: planOnly }}
                  accessibilityLabel="Plan only — stop after planning, without carrying out the steps"
                  onPress={() => setPlanOnly((v) => !v)}
                  disabled={!!activeRun}
                  style={({ pressed }) => [
                    styles.planChip,
                    planOnly && styles.planChipOn,
                    pressed && styles.sendPressed,
                  ]}
                >
                  <Text style={[styles.planChipText, planOnly && styles.planChipTextOn]}>Plan only</Text>
                </Pressable>
                <TextInput
                  ref={inputRef}
                  style={[styles.input, { height: Math.min(INPUT_MAX_HEIGHT, Math.max(INPUT_MIN_HEIGHT, inputHeight)) }]}
                  value={draft}
                  onChangeText={setDraft}
                  // One row at rest, growing with the content up to
                  // INPUT_MAX_HEIGHT (clamped above) — contentSize.height is
                  // the textarea's natural scrollHeight, so this is the
                  // cross-platform way to get a chat-style auto-expanding box
                  // instead of pinning it to a fixed row count.
                  onContentSizeChange={(e) => setInputHeight(e.nativeEvent.contentSize.height)}
                  placeholder={activeRun ? 'Working on it…' : 'Ask me anything…'}
                  placeholderTextColor={colors.textMuted}
                  multiline
                  maxLength={4000}
                  editable={!sending && !activeRun}
                  onSubmitEditing={() => send(draft)}
                  blurOnSubmit={false}
                  returnKeyType="send"
                  submitBehavior="submit"
                />
                {speechReady && canListen ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={listening ? 'Stop listening' : 'Speak to the assistant'}
                    onPress={toggleListening}
                    disabled={micDisabled}
                    style={({ pressed }) => [
                      styles.composerIconButton,
                      listening && styles.micListening,
                      micDisabled && styles.sendDisabled,
                      pressed && styles.sendPressed,
                    ]}
                  >
                    <MicGlyph listening={listening} />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Send to assistant"
                onPress={() => send(draft)}
                disabled={sending || !!activeRun || draft.trim().length < 1}
                style={({ pressed }) => [
                  styles.sendButton,
                  (sending || !!activeRun || draft.trim().length < 1) && styles.sendDisabled,
                  pressed && styles.sendPressed,
                ]}
              >
                {sending ? <ActivityIndicator size="small" color={colors.textOnDark} /> : <SendArrow />}
              </Pressable>
            </View>

            {Platform.OS === 'web' || (speechReady && canSpeak) ? (
              <View style={styles.footerRow}>
                {Platform.OS === 'web' ? (
                  <Text style={styles.hint}>Enter to send · Shift+Enter for a new line</Text>
                ) : (
                  <View />
                )}
                {speechReady && canSpeak ? (
                  <Pressable onPress={toggleVoice} accessibilityRole="switch" accessibilityState={{ checked: voiceOn }}>
                    <Text style={[styles.voiceToggle, voiceOn && styles.voiceToggleOn]}>
                      {voiceOn ? 'Voice replies on' : 'Voice replies off'}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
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
  root: { flex: 1, backgroundColor: colors.surfaceAlt },

  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surfaceSunken,
  },
  /** Chat/Task history toggle, styled after the same light pill-track
   *  pattern used for the Calls screen's own All/Missed segmented
   *  control — a raised, surface-colored active segment on a muted
   *  track, rather than a flat tinted tab. */
  modeSegmented: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    padding: 3,
  },
  modeTab: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  modeTabActive: { backgroundColor: colors.surface, ...shadow.tiny },
  modeTabText: { ...type.small, color: colors.textMuted, fontWeight: '600' },
  modeTabTextActive: { color: colors.text },
  newChatButton: { marginLeft: 'auto' },
  newChatText: { ...type.small, color: colors.textMuted },

  thread: { flex: 1 },
  threadContent: { padding: spacing.lg, paddingBottom: spacing.xl },
  threadInner: { width: '100%', maxWidth: 720, alignSelf: 'center' },

  intro: { paddingVertical: spacing.xxl, gap: spacing.sm },
  introTitle: { ...type.h1, color: colors.text },
  introBody: { ...type.body, color: colors.textMuted },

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
  bubbleText: { ...type.body, color: colors.text },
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
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xs,
  },
  voiceStatusLink: { textDecorationLine: 'underline', fontWeight: '600' },
  voiceStatusText: { ...type.small, color: colors.blue500 },
  micWave: { flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 22 },
  micWaveBar: { width: 3, borderRadius: 2, backgroundColor: colors.blue500 },

  attachmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    marginHorizontal: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: radius.md,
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
  composer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    // Matches the chat thread's own background (styles.root) so the composer
    // bar blends into the page instead of sitting on a visibly different
    // panel — the input pill below is what's meant to stand out, not this.
    backgroundColor: colors.surfaceAlt,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  /** One continuous rounded bar holding the attach, text, and mic controls
   *  — a leading icon, free-flowing placeholder text, and a trailing icon,
   *  all on a single pill surface rather than separate boxed inputs. The
   *  send button stays outside as its own filled circle, the one accent
   *  element on the bar. */
  composerPill: {
    ...edge,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    // White, not the usual surfaceRaised input tint, so the typing area reads
    // as a clean white field against the composer bar's page-matched background.
    backgroundColor: colors.surface,
    paddingLeft: spacing.xs,
    paddingRight: 4,
    paddingVertical: 4,
  },
  composerIconButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** A small toggle chip living inside the composer pill, same spot a
   *  reference chat product gives its own reasoning-depth control — this
   *  one switches the agent's real `mode: 'plan_only'` option instead. */
  planChip: {
    paddingHorizontal: spacing.sm,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  planChipOn: { backgroundColor: colors.blue100 },
  planChipText: { ...type.label, color: colors.textMuted, fontWeight: '600' },
  planChipTextOn: { color: colors.blue500 },
  input: {
    flex: 1,
    paddingHorizontal: spacing.sm,
    // A plain HTML <textarea> defaults to 2 visible rows when no "rows"
    // attribute is set, so on web this box rendered noticeably taller
    // than the 34px icon buttons beside it, with its single line of
    // placeholder text sitting near the top instead of centered.
    // paddingVertical + lineHeight below are chosen to sum to exactly the
    // icon buttons' 34px (8 + 18 + 8) at rest, so one line is centered the
    // same way the icon glyphs are; the actual height (one line up to
    // INPUT_MAX_HEIGHT) is set inline from inputHeight/onContentSizeChange
    // above, not fixed here, so the box grows with longer messages.
    paddingVertical: 8,
    fontSize: 13,
    lineHeight: 18,
    color: colors.text,
    backgroundColor: 'transparent',
    borderWidth: 0,
    // Web renders TextInput as a plain <textarea>, which gets the
    // browser's own focus ring on click/tap — a dark rectangle drawn
    // outside our rounded pill, making the input look like a separate
    // box breaking out of the composer instead of living inside it.
    // The browser defaults a focused textarea's outline-style to
    // "auto", and per spec that tells it to pick its own native ring
    // width — so outlineWidth: 0 alone is ignored. Pinning the style
    // to "solid" (still 0-width) stops it from overriding the width.
    ...(Platform.OS === 'web' ? { outlineStyle: 'solid', outlineWidth: 0 } : null),
  },
  sendButton: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.blue500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  sendPressed: { opacity: 0.85 },
  arrow: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  arrowHead: {
    position: 'absolute',
    top: 5,
    width: 11,
    height: 11,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderColor: colors.surfaceAlt,
    borderTopLeftRadius: 2,
    transform: [{ rotate: '45deg' }],
  },
  arrowShaft: {
    position: 'absolute',
    top: 5,
    width: 2.5,
    height: 10,
    borderRadius: 2,
    backgroundColor: colors.surfaceAlt,
  },

  micListening: { backgroundColor: colors.blue500, borderRadius: radius.pill },
  mic: { width: 20, height: 20, alignItems: 'center', justifyContent: 'flex-start' },
  micCapsule: {
    width: 8,
    height: 11,
    borderRadius: 4,
    backgroundColor: colors.textMuted,
  },
  micCapsuleActive: { backgroundColor: colors.surfaceAlt },
  micBase: {
    marginTop: 1,
    width: 14,
    height: 5,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.textMuted,
    borderBottomLeftRadius: 7,
    borderBottomRightRadius: 7,
  },
  micBaseActive: { borderColor: colors.surfaceAlt, backgroundColor: 'transparent' },
  micStem: { width: 2, height: 3, backgroundColor: colors.textMuted },

  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    // Matches the composer bar above it (styles.composer) and the chat
    // thread behind both, so the whole bottom area reads as one surface.
    backgroundColor: colors.surfaceAlt,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  voiceToggle: { ...type.small, color: colors.textMuted },
  voiceToggleOn: { color: colors.blue500, fontWeight: '600' },
  hint: { ...type.label, color: colors.textMuted },

  historyContent: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  historyGoal: { ...type.body, color: colors.text, fontWeight: '600', marginBottom: 2 },
});

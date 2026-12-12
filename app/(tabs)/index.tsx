import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import * as DocumentPicker from 'expo-document-picker';
import {
  CalendarDays,
  Clock3,
  FileSearch,
  Mic,
  MessageCircle,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  Square,
} from 'lucide-react-native';
import { agent as agentApi, documents as documentsApi } from '../../src/api/endpoints';
import type {
  AgentApproval,
  AgentMessage,
  AgentRun,
  AgentRunStatus,
  AgentStep,
  AgentStepStatus,
} from '../../src/api/types';
import { entityId } from '../../src/api/types';
import { Body, Button, Card, Empty, ErrorNote, Loading, Pill } from '../../src/components/ui';
import { Markdown } from '../../src/components/Markdown';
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
import { usePoll } from '../../src/lib/usePoll';
import { useApi } from '../../src/lib/useApi';
import { colors, edge, radius, spacing, type } from '../../src/theme';

const THREAD_ID_KEY_BASE = 'canaresai.agentThreadId';
const VOICE_KEY_BASE = 'canaresai.voiceReplies';
/** Matches the telephony agent's language so both sound the same. */
const VOICE_LANG = 'en-IN';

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
}) {
  const mine = message.role === 'user';
  return (
    <View style={[styles.bubbleRow, mine ? styles.rowRight : styles.rowLeft]}>
      <View style={[styles.bubble, mine ? styles.userBubble : styles.assistantBubble]}>
        {mine ? (
          <Text style={[styles.bubbleText, styles.userText]}>{message.content}</Text>
        ) : (
          <Markdown text={message.content} />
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
      </View>
    </View>
  );
}

/** Three beating dots — shown while a run is queued/running with no step detail yet. */
function ThinkingDots() {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setTick((t) => (t + 1) % 3), 420);
    return () => clearInterval(id);
  }, []);
  return (
    <View style={styles.thinkingRow}>
      {[0, 1, 2].map((d) => (
        <View key={d} style={[styles.thinkingDot, tick === d && styles.thinkingDotActive]} />
      ))}
    </View>
  );
}

const SUGGESTED_PROMPTS = [
  { icon: CalendarDays, label: 'Schedule something', prompt: 'Schedule a meeting for tomorrow at 10am' },
  { icon: Clock3, label: 'Set a reminder', prompt: 'Remind me to call the vendor this afternoon' },
  { icon: FileSearch, label: 'Ask about a document', prompt: 'Summarize the document I uploaded' },
  { icon: Sparkles, label: "What's new today", prompt: 'Give me a quick summary of today — calls, reminders and events' },
] as const;

function WelcomeScreen({ name, onPick }: { name?: string | null; onPick: (prompt: string) => void }) {
  return (
    <View style={styles.welcome}>
      <View style={styles.welcomeMark}>
        <Sparkles color={colors.accent} size={26} />
      </View>
      <Text style={styles.welcomeTitle}>{name ? `Hi ${name.split(' ')[0]}, what can I do?` : 'What can I do for you?'}</Text>
      <Text style={styles.welcomeBody}>
        Ask about your schedule, leave a message, or give it a goal in plain words — it plans the steps, calls the
        tools it needs, and pauses for your approval before anything sensitive.
      </Text>
      <View style={styles.promptGrid}>
        {SUGGESTED_PROMPTS.map((p) => (
          <Pressable
            key={p.label}
            onPress={() => onPick(p.prompt)}
            style={({ pressed, hovered }: any) => [styles.promptCard, (pressed || hovered) && styles.promptCardHover]}
          >
            <p.icon color={colors.accent} size={17} />
            <Text style={styles.promptLabel}>{p.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export default function Assistant() {
  const { user } = useAuth();
  const threadKey = userScopedKey(THREAD_ID_KEY_BASE, user?.id ?? null);
  const voiceKey = userScopedKey(VOICE_KEY_BASE, user?.id ?? null);

  const [mode, setMode] = useState<'chat' | 'history'>('chat');
  const [threadId, setThreadId] = useState<string | null>(null);
  const [threadLoaded, setThreadLoaded] = useState(false);
  const [messages, setMessages] = useState<AgentMessage[]>([]);
  const [threadError, setThreadError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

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
  const [speaking, setSpeaking] = useState(false);
  /** Reads replies aloud. Off by default: nobody wants a surprise voice. */
  const [voiceOn, setVoiceOn] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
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

  // What the browser can do is only knowable on the client.
  useEffect(() => {
    const support = detectSpeech();
    setCanListen(support.canListen);
    setCanSpeak(support.canSpeak);
    setSpeechReady(true);
    const unsubscribe = loadVoices((voices) => {
      voiceRef.current = pickFemaleVoice(voices, VOICE_LANG);
    });

    // Restore the sound preference, but treat it as switched on *now* so an
    // old reply sitting in the restored thread is never read out on load.
    void storage.get(voiceKey).then((saved) => {
      if (saved === '1') {
        voiceOnAtRef.current = Date.now();
        setVoiceOn(true);
      }
    });
    return () => {
      unsubscribe();
      stopSpeaking();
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
    stopSpeaking();
    setSpeaking(false);
    setVoiceNote('');

    const listener = createListener({
      lang: VOICE_LANG,
      onResult: (transcript) => {
        handsFreeRef.current = true;
        setDraft('');
        sendRef.current(transcript);
      },
      onError: (code) => {
        handsFreeRef.current = false;
        const text = listenErrorText(code);
        if (text) setVoiceNote(text);
      },
      onEnd: () => setListening(false),
    });

    if (!listener) {
      setVoiceNote('This browser cannot listen. Chrome or Edge can.');
      return;
    }
    listenerRef.current = listener;
    setListening(true);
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

    setSpeaking(true);
    speak(last.content, {
      lang: VOICE_LANG,
      voice: voiceRef.current,
      pitch: VOICE_TONE.pitch,
      rate: VOICE_TONE.rate,
      onEnd: () => {
        setSpeaking(false);
        if (handsFreeRef.current) {
          handsFreeRef.current = false;
          startListeningRef.current();
        }
      },
    });
  }, [messages, voiceOn, canSpeak]);

  const toggleVoice = useCallback(() => {
    setVoiceOn((on) => {
      if (on) {
        stopSpeaking();
        setSpeaking(false);
        handsFreeRef.current = false;
      } else {
        voiceOnAtRef.current = Date.now();
      }
      void storage.set(voiceKey, on ? '0' : '1');
      return !on;
    });
  }, [voiceKey]);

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

  const [attaching, setAttaching] = useState(false);

  /** Picks a file, uploads it to the document library, then drops a reference
   *  into the draft so the next message can ask the documents specialist
   *  about it by name — there is no separate "attach to this message" API. */
  async function attachFile() {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (picked.canceled || !picked.assets?.length) return;
      const asset = picked.assets[0];
      const form = new FormData();
      if (Platform.OS === 'web') {
        const file = (asset as unknown as { file?: File }).file;
        if (!file) {
          setSendError('Could not read the selected file.');
          return;
        }
        form.append('file', file, asset.name);
      } else {
        form.append('file', {
          uri: asset.uri,
          name: asset.name,
          type: asset.mimeType ?? 'application/octet-stream',
        } as unknown as Blob);
      }
      setAttaching(true);
      await documentsApi.upload(form);
      setDraft((d) => (d ? `${d}\n` : '') + `About the document I just uploaded, "${asset.name}": `);
      inputRef.current?.focus();
    } catch (err) {
      setSendError(friendlyError(err, 'Could not upload that file.'));
    } finally {
      setAttaching(false);
    }
  }

  const activeRunId = activeRun ? entityId(activeRun) : null;
  const micDisabled = sending || !!activeRun;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.modeRow}>
        <Pressable onPress={() => setMode('chat')} style={[styles.modeTab, mode === 'chat' && styles.modeTabActive]}>
          <MessageCircle size={15} color={mode === 'chat' ? colors.accent : colors.textMuted} />
          <Text style={[styles.modeTabText, mode === 'chat' && styles.modeTabTextActive]}>Chat</Text>
        </Pressable>
        <Pressable
          onPress={() => setMode('history')}
          style={[styles.modeTab, mode === 'history' && styles.modeTabActive]}
        >
          <Clock3 size={15} color={mode === 'history' ? colors.accent : colors.textMuted} />
          <Text style={[styles.modeTabText, mode === 'history' && styles.modeTabTextActive]}>Task history</Text>
        </Pressable>
        {mode === 'chat' && messages.length > 0 ? (
          <Pressable onPress={startNewConversation} style={styles.newChatButton} accessibilityRole="button">
            <Plus size={14} color={colors.textMuted} />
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
              <View style={styles.threadInner}>
                <ErrorNote message={threadError} />
                {messages.length === 0 && !activeRun ? (
                  <WelcomeScreen
                    name={user?.name}
                    onPick={(prompt) => {
                      setDraft(prompt);
                      send(prompt);
                    }}
                  />
                ) : (
                  messages.map((message) => {
                    const isLastAssistant =
                      message.role === 'assistant' && message === messages[messages.length - 1];
                    const linkedRunId = message.runId ?? null;
                    const cached = linkedRunId ? runCache[linkedRunId] : null;
                    return (
                      <MessageBubble
                        key={message.id ?? message._id}
                        message={message}
                        run={cached && expandedRunId === linkedRunId ? cached.run : null}
                        steps={cached && expandedRunId === linkedRunId ? cached.steps : []}
                        showDetailsToggle={!!linkedRunId && expandedRunId !== linkedRunId}
                        onShowDetails={() => linkedRunId && loadRunDetails(linkedRunId)}
                        reconnecting={isLastAssistant && pollFailures >= 2}
                      />
                    );
                  })
                )}

                {activeRun ? (
                  <View style={[styles.bubbleRow, styles.rowLeft]}>
                    <View style={[styles.bubble, styles.assistantBubble]}>
                      {activeSteps.length === 0 && !activeApproval ? <ThinkingDots /> : null}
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
                <Text style={styles.voiceStatusText}>
                  {listening ? 'Listening…' : speaking ? 'Speaking…' : voiceNote}
                </Text>
              </View>
            ) : null}

            <ErrorNote message={sendError} />

            <View style={styles.composer}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Attach a document"
                onPress={attachFile}
                disabled={attaching || sending || !!activeRun}
                style={({ pressed }) => [
                  styles.micButton,
                  (attaching || sending || !!activeRun) && styles.sendDisabled,
                  pressed && styles.sendPressed,
                ]}
              >
                {attaching ? <ActivityIndicator size="small" color={colors.textMuted} /> : <Paperclip size={17} color={colors.textMuted} />}
              </Pressable>
              <TextInput
                ref={inputRef}
                style={styles.input}
                value={draft}
                onChangeText={setDraft}
                placeholder={activeRun ? 'Working on it…' : 'Ask me anything, or tell me what to do'}
                placeholderTextColor={colors.textFaint}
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
                    styles.micButton,
                    listening && styles.micListening,
                    micDisabled && styles.sendDisabled,
                    pressed && styles.sendPressed,
                  ]}
                >
                  {listening ? <Square size={15} color={colors.onAccent} fill={colors.onAccent} /> : <Mic size={17} color={colors.textMuted} />}
                </Pressable>
              ) : null}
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
                {sending ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Send size={16} color={colors.onAccent} />}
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
      contentContainerStyle={styles.historyContent}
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
  modeTab: { paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.pill },
  modeTabActive: { backgroundColor: colors.blue100 },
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

  welcome: { paddingVertical: spacing.xxl, alignItems: 'center', gap: spacing.sm },
  welcomeMark: {
    width: 52,
    height: 52,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  welcomeTitle: { ...type.h1, color: colors.text, textAlign: 'center' },
  welcomeBody: { ...type.body, color: colors.textMuted, textAlign: 'center', maxWidth: 480 },
  promptGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center', marginTop: spacing.md },
  promptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
  },
  promptCardHover: { backgroundColor: colors.cardHover, borderColor: colors.borderStrong },
  promptLabel: { ...type.small, color: colors.text, fontWeight: '600' },

  thinkingRow: { flexDirection: 'row', gap: 5, paddingVertical: 4 },
  thinkingDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.borderStrong },
  thinkingDotActive: { backgroundColor: colors.accent },

  bubbleRow: { flexDirection: 'row', marginBottom: spacing.sm, width: '100%' },
  rowLeft: { justifyContent: 'flex-start' },
  rowRight: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '92%',
    flexShrink: 1,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  userBubble: { backgroundColor: colors.accent, borderBottomRightRadius: radius.sm },
  assistantBubble: { ...edge, backgroundColor: colors.card, borderBottomLeftRadius: radius.sm },
  bubbleText: { ...type.body, color: colors.text },
  userText: { color: colors.onAccent },
  showDetails: { ...type.small, color: colors.blue500, fontWeight: '600', marginTop: spacing.sm },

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

  voiceStatus: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  voiceStatusText: { ...type.small, color: colors.blue500 },

  composer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surfaceSunken,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  input: {
    ...edge,
    flex: 1,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 13,
    color: colors.text,
    maxHeight: 120,
    backgroundColor: colors.surfaceRaised,
  },
  sendButton: {
    ...edge,
    width: 38,
    height: 38,
    borderRadius: radius.lg,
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

  micButton: {
    ...edge,
    width: 38,
    height: 38,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  micListening: { backgroundColor: colors.blue500 },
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
    backgroundColor: colors.surfaceSunken,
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

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { ApiError } from '../../src/api/client';
import { calendar, callSettings, calls, health, reminders, whatsapp } from '../../src/api/endpoints';
import type { AssistReply, ParsedReminder } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import {
  addMinutes,
  DEFAULT_EVENT_MINUTES,
  detectAction,
  formatWhen,
  type ActionKind,
} from '../../src/lib/assistantActions';
import { friendlyError, isTransient } from '../../src/lib/errors';
import { parseLocalDateTime } from '../../src/lib/timeParse';
import { parseWhatsappRequest } from '../../src/lib/whatsappIntent';
import { describeTargetProblem, resolveWhatsappTarget } from '../../src/lib/whatsappTarget';
import { storage, userScopedKey } from '../../src/lib/storage';
import {
  createListener,
  detectSpeech,
  listenErrorText,
  loadVoices,
  pickVoice,
  speak,
  stopSpeaking,
  type Listener,
} from '../../src/lib/speech';
import { colors, radius, spacing, type } from '../../src/theme';

/** A side-effecting step the assistant is offering to take. */
interface Proposal {
  kind: ActionKind;
  title: string;
  /** ISO start, when the backend's parser found one. */
  startAtUtc?: string;
  recurrenceRule?: ParsedReminder['recurrenceRule'];
  /** True when the time came from local parsing rather than the backend model. */
  parsedLocally?: boolean;
  /** Set once carried out or dismissed, so the card stops offering it. */
  resolved?: 'done' | 'dismissed' | 'failed';
  resultText?: string;
  /** WhatsApp only: the resolved recipient and the text that would go out. */
  phone?: string;
  displayName?: string;
  body?: string;
  /** Set when the message cannot be sent as asked, with the reason already in words. */
  blockedReason?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  at: number;
  reply?: AssistReply;
  proposal?: Proposal;
}

const HISTORY_KEY_BASE = 'canaresai.chatHistory';
const HISTORY_LIMIT = 60;

const SUGGESTIONS = [
  'Am I free on Friday afternoon?',
  'Remind me to call the vendor tomorrow at 4pm',
  'Schedule a meeting with Ramji on Monday at 11am',
];

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Turns the user's words into something actionable. The date and title come
 * from the backend's own Gemini parser (/reminders/parse) so the chat and the
 * Reminders tab read times identically.
 */
async function buildProposal(utterance: string, reply: AssistReply): Promise<Proposal | undefined> {
  const action = detectAction(utterance, reply);
  if (!action) return undefined;

  if (action.kind === 'email') {
    return {
      kind: 'email',
      title: utterance,
      resolved: 'failed',
      resultText:
        'Sending email is not available — the backend has no endpoint for it. It only sends verification and password-reset mail.',
    };
  }

  if (action.kind === 'whatsapp') {
    return buildWhatsappProposal(utterance);
  }

  if (action.kind === 'call') {
    return { kind: 'call', title: utterance };
  }

  // Reminder or event: both need a time. The backend's parser is better at
  // odd phrasings, but it runs on Gemini — so when that is rate-limited or
  // down, fall back to parsing locally rather than refusing to schedule.
  try {
    const parsed = await reminders.parse(utterance, deviceTimezone());
    if (parsed?.scheduledAtUtc) {
      return {
        kind: action.kind,
        title: parsed.title?.trim() || utterance,
        startAtUtc: parsed.scheduledAtUtc,
        recurrenceRule: parsed.recurrenceRule ?? 'none',
      };
    }
  } catch {
    // Fall through to the local parser.
  }

  return proposeFromLocalParse(utterance, action.kind);
}

/**
 * Works out who a WhatsApp request is for and whether it can actually be
 * sent, before offering the button. The recipient is matched against the
 * account's existing threads, which is also the only way to know whether
 * Meta's 24-hour window is still open — free text outside it is refused by
 * the Cloud API, so there is no point offering a button that cannot work.
 */
async function buildWhatsappProposal(utterance: string): Promise<Proposal> {
  const request = parseWhatsappRequest(utterance);

  let conversations: Awaited<ReturnType<typeof whatsapp.conversations>> = [];
  try {
    conversations = await whatsapp.conversations();
  } catch {
    // An unreachable list is not a reason to refuse: fall through and let the
    // resolver work with what it has. A number the user typed in full can
    // still be checked by the server when they press send.
  }

  const target = resolveWhatsappTarget(request, conversations);
  const problem = describeTargetProblem(target);

  return {
    kind: 'whatsapp',
    title: request.body || utterance,
    phone: target.phone,
    displayName: target.displayName,
    body: request.body,
    blockedReason: problem,
    resolved: problem ? 'failed' : undefined,
    resultText: problem,
  };
}

/** Builds a proposal from client-side parsing alone. No network, no model. */
function proposeFromLocalParse(utterance: string, kind: ActionKind): Proposal | undefined {
  if (kind === 'email') {
    return {
      kind: 'email',
      title: utterance,
      resolved: 'failed',
      resultText:
        'Sending email is not available — the backend has no endpoint for it.',
    };
  }
  if (kind === 'call') return { kind: 'call', title: utterance };
  if (kind === 'whatsapp') {
    // Sending needs the thread list to check the 24-hour window, and this
    // path runs precisely when the backend could not be reached.
    return {
      kind: 'whatsapp',
      title: utterance,
      resolved: 'failed',
      resultText: 'Could not reach WhatsApp to check the thread. Try again, or send it from the WhatsApp tab.',
    };
  }

  const local = parseLocalDateTime(utterance);
  if (!local) return undefined;

  return {
    kind,
    title: local.title,
    startAtUtc: local.date.toISOString(),
    recurrenceRule: local.recurrence,
    parsedLocally: true,
  };
}

const VOICE_KEY_BASE = 'canaresai.voiceReplies';

/** Matches the telephony agent's language so both sound the same. */
const VOICE_LANG = 'en-IN';

export default function Assistant() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  /** Set once a send has been waiting long enough to look stuck. */
  const [slow, setSlow] = useState(false);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const draftRef = useRef(draft);
  const sendRef = useRef<(text: string) => void>(() => {});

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

  /**
   * Keyed by account. The thread stays on the device, but one browser can be
   * used by two people, and the second must not open the first one's chat.
   */
  const historyKey = userScopedKey(HISTORY_KEY_BASE, user?.id ?? null);
  const voiceKey = userScopedKey(VOICE_KEY_BASE, user?.id ?? null);

  // Restore the thread so switching tabs or reloading doesn't lose it.
  // Re-runs when the account changes: signing in as someone else must clear
  // what is on screen, not just change where the next save goes.
  useEffect(() => {
    let cancelled = false;
    setMessages([]);
    (async () => {
      const raw = await storage.get(historyKey);
      if (!raw || cancelled) return;
      try {
        const parsed = JSON.parse(raw) as ChatMessage[];
        if (Array.isArray(parsed)) setMessages(parsed);
      } catch {
        /* corrupt history is simply dropped */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [historyKey]);

  // Surface a missing Gemini key rather than letting every send fail blankly.
  useEffect(() => {
    let cancelled = false;
    health
      .check()
      .then((h) => {
        if (!cancelled) setGeminiReady(Boolean(h.dependencies?.geminiConfigured));
      })
      .catch(() => {
        if (!cancelled) setGeminiReady(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const persist = useCallback((next: ChatMessage[]) => {
    void storage.set(historyKey, JSON.stringify(next.slice(-HISTORY_LIMIT)));
  }, []);

  const append = useCallback(
    (message: ChatMessage) => {
      setMessages((prev) => {
        const next = [...prev, message];
        persist(next);
        return next;
      });
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    },
    [persist]
  );

  /** Updates one message in place — used when a proposal is acted on. */
  const updateMessage = useCallback(
    (id: string, patch: Partial<ChatMessage>) => {
      setMessages((prev) => {
        const next = prev.map((m) => (m.id === id ? { ...m, ...patch } : m));
        persist(next);
        return next;
      });
    },
    [persist]
  );

  const send = useCallback(
    async (text: string) => {
      const utterance = text.trim();
      if (utterance.length < 2 || sending) return;

      append({ id: newId(), role: 'user', text: utterance, at: Date.now() });
      setDraft('');
      setSending(true);
      const slowTimer = setTimeout(() => setSlow(true), 8_000);

      try {
        let reply: AssistReply;
        try {
          reply = await callSettings.assist(utterance, deviceTimezone());
        } catch (err) {
          // A sleeping Render instance times out the request that wakes it,
          // and Gemini returns 503 under load. Either is worth one retry.
          if (isTransient(err)) {
            await new Promise((r) => setTimeout(r, 1500));
            reply = await callSettings.assist(utterance, deviceTimezone());
          } else {
            throw err;
          }
        }

        const proposal = await buildProposal(utterance, reply);

        append({
          id: newId(),
          role: 'assistant',
          text: reply.responseText || 'No reply came back.',
          at: Date.now(),
          reply,
          proposal,
        });
      } catch (err) {
        // The assistant itself is unavailable, but the request may still be a
        // schedulable one. Parse it here so a quota-limited model does not
        // block the user from setting a reminder.
        const action = detectAction(utterance, null);
        const fallback = action ? proposeFromLocalParse(utterance, action.kind) : undefined;

        append({
          id: newId(),
          role: 'system',
          text: friendlyError(err, 'Could not reach the assistant. Try again.'),
          at: Date.now(),
        });

        if (fallback) {
          append({
            id: newId(),
            role: 'assistant',
            text: 'I could not reach the assistant, but I read a date and time in that. You can still schedule it:',
            at: Date.now(),
            proposal: fallback,
          });
        }
      } finally {
        clearTimeout(slowTimer);
        setSlow(false);
        setSending(false);
      }
    },
    [append, sending]
  );

  const startListeningRef = useRef<() => void>(() => {});

  // What the browser can do is only knowable on the client.
  useEffect(() => {
    const support = detectSpeech();
    setCanListen(support.canListen);
    setCanSpeak(support.canSpeak);
    setSpeechReady(true);
    const unsubscribe = loadVoices((voices) => {
      voiceRef.current = pickVoice(voices, VOICE_LANG);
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

  // Reads each new reply aloud, then hands the microphone back when the turn
  // started by voice — that is what makes it a conversation rather than dictation.
  // Runs for every new reply, not only when speaking: a turn that finishes with
  // the sound off still has to release the microphone, or the next thing the
  // user does is be listened to without asking.
  useEffect(() => {
    const last = messages[messages.length - 1];
    if (!last || last.role !== 'assistant') return;
    if (last.at <= openedAtRef.current) return;
    if (spokenIdsRef.current.has(last.id)) return;
    spokenIdsRef.current.add(last.id);

    // Replies that predate the switch stay unspoken; turning the sound on is
    // not a request to hear the last answer again.
    const shouldSpeak = voiceOn && canSpeak && last.at > voiceOnAtRef.current;
    if (!shouldSpeak) {
      handsFreeRef.current = false;
      return;
    }

    setSpeaking(true);
    speak(last.text, {
      lang: VOICE_LANG,
      voice: voiceRef.current,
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

  /** Runs a confirmed proposal against the backend. */
  const runProposal = useCallback(
    async (messageId: string, proposal: Proposal, as: 'reminder' | 'event') => {
      updateMessage(messageId, { proposal: { ...proposal, resultText: 'Working…' } });
      try {
        if (as === 'reminder') {
          if (!proposal.startAtUtc) throw new ApiError(0, 'NO_TIME', 'No time was understood.');
          await reminders.create({
            title: proposal.title,
            scheduledAtUtc: proposal.startAtUtc,
            timezone: deviceTimezone(),
            recurrenceRule: proposal.recurrenceRule ?? 'none',
            rawNaturalText: proposal.title,
          });
          updateMessage(messageId, {
            proposal: { ...proposal, resolved: 'done', resultText: 'Reminder created. See the Reminders tab.' },
          });
          return;
        }

        if (!proposal.startAtUtc) throw new ApiError(0, 'NO_TIME', 'No time was understood.');
        const start = new Date(proposal.startAtUtc);
        const result = await calendar.createEvent({
          title: proposal.title,
          startAt: start.toISOString(),
          endAt: addMinutes(start, DEFAULT_EVENT_MINUTES).toISOString(),
          timezone: deviceTimezone(),
        });

        // Saved locally either way; say so plainly when it did not reach
        // Google, because the user will go looking for it on their phone.
        const reachedGoogle = result?.pushedToGoogle === true;
        updateMessage(messageId, {
          proposal: {
            ...proposal,
            resolved: 'done',
            resultText: reachedGoogle
              ? 'Event added and pushed to Google Calendar.'
              : `Event added here, but it did not reach Google Calendar${
                  result?.pushError ? ` (${result.pushError})` : ' — no calendar connected'
                }. It will not show on your other devices.`,
          },
        });
      } catch (err) {
        updateMessage(messageId, {
          proposal: { ...proposal, resolved: 'failed', resultText: friendlyError(err, 'Could not save it.') },
        });
      }
    },
    [updateMessage]
  );

  /** Runs the AI call assistant against the text. Not a real outbound call. */
  const runCallSimulation = useCallback(
    async (messageId: string, proposal: Proposal) => {
      updateMessage(messageId, { proposal: { ...proposal, resultText: 'Running…' } });
      try {
        const call = await calls.simulate({
          callerNumber: '+10000000000',
          utterance: proposal.title,
        });
        updateMessage(messageId, {
          proposal: {
            ...proposal,
            resolved: 'done',
            resultText: call.summary
              ? `Simulated. ${call.summary}`
              : 'Simulated. See the Calls tab for the entry.',
          },
        });
      } catch (err) {
        updateMessage(messageId, {
          proposal: { ...proposal, resolved: 'failed', resultText: friendlyError(err, 'Simulation failed.') },
        });
      }
    },
    [updateMessage]
  );

  /** Sends a confirmed WhatsApp message through the backend's Cloud API route. */
  const runWhatsappSend = useCallback(
    async (messageId: string, proposal: Proposal) => {
      if (!proposal.phone || !proposal.body) return;
      updateMessage(messageId, { proposal: { ...proposal, resultText: 'Sending…' } });
      try {
        await whatsapp.send({ to: proposal.phone, body: proposal.body });
        updateMessage(messageId, {
          proposal: {
            ...proposal,
            resolved: 'done',
            resultText: `Sent to ${proposal.displayName || proposal.phone}. See the WhatsApp tab.`,
          },
        });
      } catch (err) {
        updateMessage(messageId, {
          proposal: {
            ...proposal,
            resolved: 'failed',
            resultText: friendlyError(err, 'WhatsApp did not accept the message.'),
          },
        });
      }
    },
    [updateMessage]
  );

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  /**
   * Enter sends, Shift+Enter inserts a newline. A multiline TextInput never
   * fires onSubmitEditing on web, so this binds the DOM node directly rather
   * than relying on React Native's synthetic key events — which is also the
   * only way to read `isComposing` and avoid sending mid-IME, as happens with
   * Indic, Japanese or Chinese input.
   */
  useEffect(() => {
    if (Platform.OS !== 'web') return;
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
  }, []);

  function clearThread() {
    setMessages([]);
    void storage.remove(historyKey);
  }

  const firstName = user?.name?.split(' ')[0] ?? 'there';

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.thread}
        contentContainerStyle={styles.threadContent}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
      >
        <View style={styles.threadInner}>
        {geminiReady === false ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              The backend has no Gemini API key configured, so replies will fail.
            </Text>
          </View>
        ) : null}

        {messages.length === 0 ? (
          <View style={styles.intro}>
            <Text style={styles.introTitle}>Hello, {firstName}</Text>
            <Text style={styles.introBody}>
              Ask about your schedule, leave a message, or set a reminder in plain words.
            </Text>
            <View style={styles.suggestions}>
              {SUGGESTIONS.map((suggestion) => (
                <Pressable
                  key={suggestion}
                  style={styles.suggestion}
                  onPress={() => send(suggestion)}
                  accessibilityRole="button"
                >
                  <Text style={styles.suggestionText}>{suggestion}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          messages.map((message) => (
            <Bubble
              key={message.id}
              message={message}
              onConfirm={(as) => message.proposal && runProposal(message.id, message.proposal, as)}
              onSimulateCall={() =>
                message.proposal && runCallSimulation(message.id, message.proposal)
              }
              onSendWhatsapp={() =>
                message.proposal && runWhatsappSend(message.id, message.proposal)
              }
              onDismiss={() =>
                message.proposal &&
                updateMessage(message.id, {
                  proposal: { ...message.proposal, resolved: 'dismissed' },
                })
              }
            />
          ))
        )}

        {sending ? (
          <View style={[styles.bubble, styles.assistantBubble, styles.typing]}>
            <ActivityIndicator size="small" color={colors.blue500} />
            <Text style={styles.typingText}>
              {slow ? 'Still working — the server may be waking up…' : 'Thinking…'}
            </Text>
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

      <View style={styles.composer}>
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder="Message the assistant"
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={2000}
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
            disabled={sending}
            style={({ pressed }) => [
              styles.micButton,
              listening && styles.micListening,
              sending && styles.sendDisabled,
              pressed && styles.sendPressed,
            ]}
          >
            <MicGlyph listening={listening} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send message"
          onPress={() => send(draft)}
          disabled={sending || draft.trim().length < 2}
          style={({ pressed }) => [
            styles.sendButton,
            (sending || draft.trim().length < 2) && styles.sendDisabled,
            pressed && styles.sendPressed,
          ]}
        >
          <SendArrow />
        </Pressable>
      </View>

      <View style={styles.footerRow}>
        {speechReady && canSpeak ? (
          <Pressable onPress={toggleVoice} accessibilityRole="switch" accessibilityState={{ checked: voiceOn }}>
            <Text style={[styles.voiceToggle, voiceOn && styles.voiceToggleOn]}>
              {voiceOn ? 'Voice replies on' : 'Voice replies off'}
            </Text>
          </Pressable>
        ) : null}
        {Platform.OS === 'web' ? (
          <Text style={styles.hint}>Enter to send · Shift+Enter for a new line</Text>
        ) : null}
        {messages.length > 0 ? (
          <Pressable onPress={clearThread} accessibilityRole="button">
            <Text style={styles.clearText}>Clear conversation</Text>
          </Pressable>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({
  message,
  onConfirm,
  onSimulateCall,
  onSendWhatsapp,
  onDismiss,
}: {
  message: ChatMessage;
  onConfirm: (as: 'reminder' | 'event') => void;
  onSimulateCall: () => void;
  onSendWhatsapp: () => void;
  onDismiss: () => void;
}) {
  if (message.role === 'system') {
    return (
      <View style={[styles.bubble, styles.systemBubble]}>
        <Text style={styles.systemText}>{message.text}</Text>
      </View>
    );
  }

  const mine = message.role === 'user';
  const reply = message.reply;
  // Only worth showing when the model actually settled on something.
  const showMeta = !mine && reply && (reply.intent || reply.proposedAction !== 'none');
  // The classified intent and the chosen action are usually the same string;
  // showing both just repeats it.
  const actionIsDistinct =
    !!reply &&
    reply.proposedAction !== 'none' &&
    reply.proposedAction !== reply.intent;
  const policyTone =
    reply?.policy?.status === 'executed'
      ? ('good' as const)
      : reply?.policy?.status === 'blocked'
        ? ('bad' as const)
        : ('warn' as const);

  return (
    <View style={[styles.bubbleRow, mine ? styles.rowRight : styles.rowLeft]}>
      <View style={[styles.bubble, mine ? styles.userBubble : styles.assistantBubble]}>
        <Text style={[styles.bubbleText, mine && styles.userText]}>{message.text}</Text>

        {showMeta ? (
          <View style={styles.metaRow}>
            {reply.intent ? (
              <Meta
                label={reply.intent.replace(/_/g, ' ')}
                tone={actionIsDistinct || reply.proposedAction === 'none' ? 'neutral' : policyTone}
              />
            ) : null}
            {typeof reply.confidence === 'number' ? (
              <Meta label={`${Math.round(reply.confidence * 100)}%`} />
            ) : null}
            {actionIsDistinct ? (
              <Meta label={reply.proposedAction.replace(/_/g, ' ')} tone={policyTone} />
            ) : null}
          </View>
        ) : null}

        {!mine && reply?.policy && reply.policy.status !== 'none' && reply.policy.status !== 'executed' ? (
          <Text style={styles.policyNote}>{reply.policy.reason}</Text>
        ) : null}

        {!mine && message.proposal ? (
          <ProposalCard
            proposal={message.proposal}
            onConfirm={onConfirm}
            onSimulateCall={onSimulateCall}
            onSendWhatsapp={onSendWhatsapp}
            onDismiss={onDismiss}
          />
        ) : null}
      </View>
    </View>
  );
}

/**
 * Nothing is written to the backend until the user presses a button here:
 * a model's reading of "tomorrow at 4" is a suggestion, not an instruction.
 */
function ProposalCard({
  proposal,
  onConfirm,
  onSimulateCall,
  onSendWhatsapp,
  onDismiss,
}: {
  proposal: Proposal;
  onConfirm: (as: 'reminder' | 'event') => void;
  onSimulateCall: () => void;
  onSendWhatsapp: () => void;
  onDismiss: () => void;
}) {
  const when = proposal.startAtUtc ? new Date(proposal.startAtUtc) : null;
  const settled = proposal.resolved === 'done' || proposal.resolved === 'dismissed';

  if (proposal.kind === 'whatsapp') {
    const sendable = Boolean(proposal.phone && proposal.body) && !proposal.blockedReason;
    return (
      <View style={[styles.proposal, !sendable && styles.proposalMuted]}>
        <Text style={styles.proposalLabel}>WhatsApp</Text>
        {proposal.phone ? (
          <Text style={styles.proposalWhen}>
            To {proposal.displayName ? `${proposal.displayName} · ` : ''}+{proposal.phone}
          </Text>
        ) : null}
        {proposal.body ? <Text style={styles.proposalTitle}>{proposal.body}</Text> : null}
        {proposal.resultText ? <Text style={styles.proposalNote}>{proposal.resultText}</Text> : null}
        {sendable && !settled ? (
          <View style={styles.proposalActions}>
            <ProposalButton label="Send on WhatsApp" primary onPress={onSendWhatsapp} />
            <ProposalButton label="Dismiss" onPress={onDismiss} />
          </View>
        ) : null}
      </View>
    );
  }

  if (proposal.kind === 'email') {
    return (
      <View style={[styles.proposal, styles.proposalMuted]}>
        <Text style={styles.proposalLabel}>Email</Text>
        <Text style={styles.proposalNote}>{proposal.resultText}</Text>
      </View>
    );
  }

  return (
    <View style={styles.proposal}>
      <Text style={styles.proposalLabel}>
        {proposal.kind === 'call' ? 'Call assistant' : 'Suggested'}
      </Text>
      <Text style={styles.proposalTitle}>{proposal.title}</Text>
      {when && !Number.isNaN(when.getTime()) ? (
        <Text style={styles.proposalWhen}>
          {formatWhen(when)}
          {proposal.recurrenceRule && proposal.recurrenceRule !== 'none'
            ? ` · ${proposal.recurrenceRule}`
            : ''}
        </Text>
      ) : null}

      {proposal.parsedLocally && !settled ? (
        <Text style={styles.proposalNote}>Time read on this device — check it before saving.</Text>
      ) : null}

      {proposal.resultText ? <Text style={styles.proposalNote}>{proposal.resultText}</Text> : null}

      {settled ? null : (
        <View style={styles.proposalActions}>
          {proposal.kind === 'call' ? (
            <ProposalButton label="Run simulation" onPress={onSimulateCall} primary />
          ) : (
            <>
              <ProposalButton
                label="Add reminder"
                onPress={() => onConfirm('reminder')}
                primary={proposal.kind === 'reminder'}
              />
              <ProposalButton
                label="Add to calendar"
                onPress={() => onConfirm('event')}
                primary={proposal.kind === 'event'}
              />
            </>
          )}
          <ProposalButton label="Dismiss" onPress={onDismiss} />
        </View>
      )}

      {proposal.kind === 'call' && !settled ? (
        <Text style={styles.proposalNote}>
          This runs the AI call assistant against your text. The backend cannot place real calls.
        </Text>
      ) : null}
    </View>
  );
}

function ProposalButton({
  label,
  onPress,
  primary,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.proposalButton,
        primary && styles.proposalButtonPrimary,
        pressed && styles.sendPressed,
      ]}
    >
      <Text style={[styles.proposalButtonText, primary && styles.proposalButtonTextPrimary]}>
        {label}
      </Text>
    </Pressable>
  );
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

function Meta({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'good' | 'warn' | 'bad' }) {
  return (
    <View
      style={[
        styles.meta,
        tone === 'good' && styles.metaGood,
        tone === 'warn' && styles.metaWarn,
        tone === 'bad' && styles.metaBad,
      ]}
    >
      <Text style={styles.metaText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  thread: { flex: 1 },
  threadContent: { padding: spacing.lg, paddingBottom: spacing.xl },
  threadInner: { width: '100%', maxWidth: 720, alignSelf: 'center' },

  banner: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bannerText: { ...type.small, color: colors.warningText },

  intro: { paddingVertical: spacing.xxl, gap: spacing.sm },
  introTitle: { ...type.h1, color: colors.text },
  introBody: { ...type.body, color: colors.textMuted, marginBottom: spacing.lg },
  suggestions: { gap: spacing.sm },
  suggestion: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  suggestionText: { ...type.body, color: colors.text },

  bubbleRow: { flexDirection: 'row', marginBottom: spacing.sm, width: '100%' },
  rowLeft: { justifyContent: 'flex-start' },
  rowRight: { justifyContent: 'flex-end' },
  bubble: {
    maxWidth: '85%',
    flexShrink: 1,
    borderRadius: radius.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  userBubble: { backgroundColor: colors.blue100, borderBottomRightRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  bubbleMeta: { ...type.label, color: colors.textMuted },
  assistantBubble: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderBottomLeftRadius: radius.sm,
  },
  systemBubble: {
    backgroundColor: colors.dangerSoft,
    alignSelf: 'center',
    maxWidth: '95%',
    marginBottom: spacing.sm,
  },
  systemText: { ...type.small, color: colors.dangerText },
  bubbleText: { ...type.body, color: colors.text },
  userText: { color: colors.text },

  metaRow: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap', marginTop: spacing.sm },
  meta: { backgroundColor: colors.blue100, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  metaGood: { backgroundColor: colors.successSoft },
  metaWarn: { backgroundColor: colors.warningSoft },
  metaBad: { backgroundColor: colors.dangerSoft },
  metaText: { ...type.label, color: colors.text, textTransform: 'capitalize' },
  policyNote: { ...type.small, color: colors.textMuted, marginTop: spacing.xs },

  typing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start' },
  typingText: { ...type.small, color: colors.textMuted },

  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    padding: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
    backgroundColor: colors.surfaceSunken,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    fontSize: 15,
    color: colors.text,
    maxHeight: 120,
    backgroundColor: colors.surfaceRaised,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.blue400,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  micButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
  },
  micListening: { backgroundColor: colors.blue400, borderColor: colors.blue500 },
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
  voiceStatus: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs },
  voiceStatusText: { ...type.small, color: colors.blue500 },
  voiceToggle: { ...type.small, color: colors.textMuted },
  voiceToggleOn: { color: colors.blue500, fontWeight: '600' },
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

  proposal: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.borderSoft,
    paddingTop: spacing.md,
    gap: spacing.xs,
  },
  proposalMuted: { opacity: 0.9 },
  proposalLabel: { ...type.label, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6 },
  proposalTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  proposalWhen: { ...type.small, color: colors.textMuted },
  proposalNote: { ...type.small, color: colors.textMuted },
  proposalActions: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginTop: spacing.sm },
  proposalButton: {
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surfaceRaised,
  },
  proposalButtonPrimary: { backgroundColor: colors.blue500, borderColor: colors.blue500 },
  proposalButtonText: { ...type.small, color: colors.text, fontWeight: '600' },
  proposalButtonTextPrimary: { color: colors.textOnDark },

  footerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surfaceSunken,
  },
  hint: { ...type.label, color: colors.textMuted },
  clearText: { ...type.small, color: colors.textMuted },
});

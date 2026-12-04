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
} from 'react-native';
import { ApiError } from '../../src/api/client';
import { callSettings, health } from '../../src/api/endpoints';
import type { AssistReply } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import { storage } from '../../src/lib/storage';
import { colors, radius, spacing, type } from '../../src/theme';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  text: string;
  at: number;
  reply?: AssistReply;
}

const HISTORY_KEY = 'canaresai.chatHistory';
const HISTORY_LIMIT = 60;

const SUGGESTIONS = [
  'Am I free on Friday afternoon?',
  'Remind me to call the vendor at 4pm',
  'Take a message about the QUICKAIR quote',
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

export default function Assistant() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  /** Set once a send has been waiting long enough to look stuck. */
  const [slow, setSlow] = useState(false);
  const [geminiReady, setGeminiReady] = useState<boolean | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // Restore the thread so switching tabs or reloading doesn't lose it.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await storage.get(HISTORY_KEY);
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
  }, []);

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

  const persist = useCallback((next: ChatMessage[]) => {
    void storage.set(HISTORY_KEY, JSON.stringify(next.slice(-HISTORY_LIMIT)));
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
          // A sleeping Render instance times out the request that wakes it;
          // the next one usually lands. Retry once, silently.
          if (err instanceof ApiError && (err.code === 'TIMEOUT' || err.code === 'NETWORK_ERROR')) {
            reply = await callSettings.assist(utterance, deviceTimezone());
          } else {
            throw err;
          }
        }

        append({
          id: newId(),
          role: 'assistant',
          text: reply.responseText || 'No reply came back.',
          at: Date.now(),
          reply,
        });
      } catch (err) {
        append({
          id: newId(),
          role: 'system',
          text:
            err instanceof ApiError
              ? err.message
              : 'Could not reach the assistant. Check your connection and try again.',
          at: Date.now(),
        });
      } finally {
        clearTimeout(slowTimer);
        setSlow(false);
        setSending(false);
      }
    },
    [append, sending]
  );

  function clearThread() {
    setMessages([]);
    void storage.remove(HISTORY_KEY);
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
          messages.map((message) => <Bubble key={message.id} message={message} />)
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

      <View style={styles.composer}>
        <TextInput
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
        />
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
          <Text style={styles.sendText}>↑</Text>
        </Pressable>
      </View>

      {messages.length > 0 ? (
        <Pressable onPress={clearThread} style={styles.clear} accessibilityRole="button">
          <Text style={styles.clearText}>Clear conversation</Text>
        </Pressable>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function Bubble({ message }: { message: ChatMessage }) {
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
      </View>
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
    backgroundColor: '#FBF0D7',
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  bannerText: { ...type.small, color: '#7A5600' },

  intro: { paddingVertical: spacing.xxl, gap: spacing.sm },
  introTitle: { ...type.h1, color: colors.text },
  introBody: { ...type.body, color: colors.textMuted, marginBottom: spacing.lg },
  suggestions: { gap: spacing.sm },
  suggestion: {
    borderWidth: 1,
    borderColor: colors.borderSoft,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  suggestionText: { ...type.body, color: colors.blue500 },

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
  userBubble: { backgroundColor: colors.blue500, borderBottomRightRadius: radius.sm },
  assistantBubble: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSoft,
    borderBottomLeftRadius: radius.sm,
  },
  systemBubble: { backgroundColor: '#FBE2E1', alignSelf: 'center', maxWidth: '95%', marginBottom: spacing.sm },
  systemText: { ...type.small, color: '#8C2420' },
  bubbleText: { ...type.body, color: colors.text },
  userText: { color: colors.textOnDark },

  metaRow: { flexDirection: 'row', gap: spacing.xs, flexWrap: 'wrap', marginTop: spacing.sm },
  meta: { backgroundColor: colors.blue100, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  metaGood: { backgroundColor: '#DFF3E9' },
  metaWarn: { backgroundColor: '#FBF0D7' },
  metaBad: { backgroundColor: '#FBE2E1' },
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
    backgroundColor: colors.surface,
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
    backgroundColor: colors.surfaceAlt,
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.blue500,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  sendPressed: { opacity: 0.85 },
  sendText: { color: colors.textOnDark, fontSize: 20, fontWeight: '700', lineHeight: 24 },

  clear: { alignItems: 'center', paddingBottom: spacing.sm, backgroundColor: colors.surface },
  clearText: { ...type.small, color: colors.textMuted },
});

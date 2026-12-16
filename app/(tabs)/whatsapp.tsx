import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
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
import { ApiError } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { whatsapp } from '../../src/api/endpoints';
import { entityId, type WhatsappConversation, type WhatsappMessage } from '../../src/api/types';
import { Body, Button, Card, Dialog, Empty, ErrorNote, H2, IconTile, Loading, Pill } from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { whatsappSenderName } from '../../src/lib/whatsappSender';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { usePoll } from '../../src/lib/usePoll';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

/** Meta only allows free-form text within 24h of the customer's last message. */
function windowLabel(conversation: WhatsappConversation): string {
  if (conversation.withinWindow) return 'Can reply freely';
  return 'Window closed — template only';
}

function displayName(conversation: WhatsappConversation): string {
  return conversation.customerName?.trim() || `+${conversation.customerPhone}`;
}

function timeLabel(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Starts a thread with someone who has never written in. WhatsApp forbids
 * free text to a cold number, so the only way in is an approved template —
 * every new WhatsApp Business account has `hello_world` approved already,
 * which is what makes this usable before any template of your own is live.
 */
function StartConversation({
  open,
  onClose,
  onStarted,
}: {
  open: boolean;
  onClose: () => void;
  onStarted: (phone: string) => void;
}) {
  const [phone, setPhone] = useState('');
  const [template, setTemplate] = useState('hello_world');
  const [language, setLanguage] = useState('en_US');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);

  // The Cloud API wants digits only, with the country code and no plus.
  const digits = phone.replace(/\D/g, '');
  const valid = digits.length >= 8 && digits.length <= 15 && template.trim().length > 0;

  const start = useCallback(async () => {
    setBusy(true);
    setError(null);
    setSent(null);
    try {
      await whatsapp.send({
        to: digits,
        templateName: template.trim(),
        languageCode: language.trim() || 'en_US',
      });
      setSent(digits);
      setPhone('');
      onStarted(digits);
    } catch (err) {
      setError(friendlyError(err, 'WhatsApp did not accept the template.'));
    } finally {
      setBusy(false);
    }
  }, [digits, template, language, onStarted]);

  function close() {
    onClose();
    setError(null);
  }

  return (
    <Dialog
      visible={open}
      onClose={close}
      title="Start a conversation"
      actions={
        <>
          <Button title="Cancel" variant="ghost" size="small" onPress={close} />
          <Button title={busy ? 'Sending…' : 'Send template'} size="small" onPress={start} disabled={!valid || busy} />
        </>
      }
    >
      <Text style={styles.fieldLabel}>Phone number with country code</Text>
      <TextInput
        style={styles.field}
        value={phone}
        onChangeText={setPhone}
        placeholder="919820245102"
        placeholderTextColor={colors.textMuted}
        keyboardType="phone-pad"
        autoCapitalize="none"
      />
      <Text style={styles.fieldLabel}>Approved template name</Text>
      <TextInput
        style={styles.field}
        value={template}
        onChangeText={setTemplate}
        placeholder="hello_world"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
      />
      <Text style={styles.fieldLabel}>Language code</Text>
      <TextInput
        style={styles.field}
        value={language}
        onChangeText={setLanguage}
        placeholder="en_US"
        placeholderTextColor={colors.textMuted}
        autoCapitalize="none"
      />
      <Body muted>
        Templates must be approved in Meta first. hello_world is approved on every new
        account, so it is the one to test with.
      </Body>
      {error ? <ErrorNote message={error} /> : null}
      {sent ? <Body muted>Template sent to +{sent}. Once they reply you can send free text.</Body> : null}
    </Dialog>
  );
}

export default function Whatsapp() {
  const contentWidth = useContentWidth();
  const data = useApi(
    async () => {
      const [statusRes, convRes] = await Promise.allSettled([
        whatsapp.status(),
        whatsapp.conversations(),
      ]);
      return {
        status: statusRes.status === 'fulfilled' ? statusRes.value : null,
        conversations: convRes.status === 'fulfilled' ? convRes.value : [],
      };
    },
    []
  );

  // The list only needs to notice a new thread or a changed preview, so it
  // asks less often than an open thread does.
  usePoll(() => data.reload({ silent: true }), 12000);

  const [openPhone, setOpenPhone] = useState<string | null>(null);
  const [startOpen, setStartOpen] = useState(false);
  const tabBarHeight = useBottomTabBarHeight();

  if (data.loading) return <Loading label="Loading WhatsApp…" />;

  if (openPhone) {
    return <Thread phone={openPhone} onBack={() => setOpenPhone(null)} />;
  }

  const status = data.data?.status;
  const conversations = data.data?.conversations ?? [];

  return (
    <View style={styles.root}>
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.content,
        { maxWidth: contentWidth },
        status?.configured && { paddingBottom: tabBarHeight + 88 },
      ]}
      refreshControl={
        <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
      }
    >
      <ErrorNote message={data.error} />

      <Card>
        <H2>WhatsApp Business</H2>
        {!status ? (
          <Body muted>Status unavailable.</Body>
        ) : !status.configured ? (
          <>
            <Pill text="Not configured" tone="warn" />
            <View style={{ height: spacing.sm }} />
            <Body muted>
              The backend has no WhatsApp credentials. Set WHATSAPP_ACCESS_TOKEN and
              WHATSAPP_PHONE_NUMBER_ID on the server.
            </Body>
          </>
        ) : (
          <>
            <View style={styles.pillRow}>
              <Pill text="Connected" tone="good" />
              <Pill
                text={status.autoReplyEnabled ? 'Auto-reply on' : 'Auto-reply off'}
                tone={status.autoReplyEnabled ? 'good' : 'neutral'}
              />
              {!status.webhookConfigured ? <Pill text="Webhook not set up" tone="warn" /> : null}
            </View>
            {!status.webhookConfigured ? (
              <Body muted>
                Incoming messages will not arrive until WHATSAPP_VERIFY_TOKEN and
                WHATSAPP_APP_SECRET are set and the webhook is saved in Meta.
              </Body>
            ) : null}
          </>
        )}
      </Card>

      {status?.configured ? (
        <Card>
          <H2>Start a conversation</H2>
          <Body muted>
            Someone has to message you before you can send free text. To reach a new number
            first, send an approved template — tap the + button below.
          </Body>
        </Card>
      ) : null}

      <H2>Conversations</H2>
      {conversations.length === 0 ? (
        <Empty
          title="No conversations yet"
          hint="They appear here as soon as someone messages your WhatsApp number."
        />
      ) : (
        conversations.map((conversation, i) => (
          <Pressable
            key={entityId(conversation) || String(i)}
            accessibilityRole="button"
            onPress={() => setOpenPhone(conversation.customerPhone)}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          >
            <IconTile icon="💬" tone={conversation.withinWindow ? 'good' : 'neutral'} />
            <View style={styles.rowMain}>
              <View style={styles.rowHead}>
                <Text style={styles.rowTitle}>{displayName(conversation)}</Text>
                {(conversation.unreadCount ?? 0) > 0 ? (
                  <View style={styles.unread}>
                    <Text style={styles.unreadText}>{conversation.unreadCount}</Text>
                  </View>
                ) : null}
              </View>
              {conversation.lastMessagePreview ? (
                <Text style={styles.rowPreview} numberOfLines={1}>
                  {conversation.lastMessagePreview}
                </Text>
              ) : null}
              <View style={styles.pillRow}>
                <Pill
                  text={windowLabel(conversation)}
                  tone={conversation.withinWindow ? 'good' : 'warn'}
                />
                <Text style={styles.rowMeta}>
                  {timeLabel(conversation.lastInboundAt ?? conversation.lastOutboundAt)}
                </Text>
              </View>
            </View>
          </Pressable>
        ))
      )}
      <View style={{ height: spacing.xl }} />
    </ScrollView>

      {status?.configured ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start a conversation"
          onPress={() => setStartOpen(true)}
          style={({ pressed }) => [styles.fab, { bottom: tabBarHeight + spacing.lg }, pressed && styles.fabPressed]}
        >
          <Text style={styles.fabIcon}>+</Text>
        </Pressable>
      ) : null}

      <StartConversation
        open={startOpen}
        onClose={() => setStartOpen(false)}
        onStarted={() => data.reload({ silent: true })}
      />
    </View>
  );
}

function Thread({ phone, onBack }: { phone: string; onBack: () => void }) {
  const contentWidth = useContentWidth();
  const data = useApi(() => whatsapp.messages(phone), [phone]);
  // An open thread is the one place a delay is obvious, so it refreshes
  // briskly; silent, so no spinner flickers while someone is reading.
  usePoll(() => data.reload({ silent: true }), 5000);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // A callback ref, not useRef: the composer is not mounted while the thread
  // is loading, so a mount-time effect would bind to null and never retry.
  const [inputNode, setInputNode] = useState<TextInputInstance | null>(null);
  const draftRef = useRef(draft);
  const sendRef = useRef<() => void>(() => {});

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const conversation = data.data?.conversation;
  const canReplyFreely = conversation?.withinWindow === true;

  const send = useCallback(async () => {
    const body = draftRef.current.trim();
    if (!body || sending) return;
    setError(null);
    setSending(true);
    try {
      await whatsapp.send({ to: phone, body });
      setDraft('');
      await data.reload({ silent: true });
      requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: true }));
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 409
          ? 'The 24-hour window has closed. Only an approved template can be sent now.'
          : friendlyError(err, 'Could not send the message.')
      );
    } finally {
      setSending(false);
    }
  }, [data, phone, sending]);

  useEffect(() => {
    sendRef.current = send;
  }, [send]);

  // Enter sends, Shift+Enter inserts a newline — matching the assistant composer.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = inputNode as unknown as HTMLTextAreaElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      if (event.isComposing || event.keyCode === 229) return;
      if (event.shiftKey || event.altKey) return;
      event.preventDefault();
      sendRef.current();
    };
    node.addEventListener('keydown', onKeyDown);
    return () => node.removeEventListener('keydown', onKeyDown);
  }, [inputNode]);

  if (data.loading) return <Loading label="Loading conversation…" />;

  const messages = data.data?.messages ?? [];

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={styles.threadHeader}>
        <Pressable onPress={onBack} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.back}>‹ All chats</Text>
        </Pressable>
        <Text style={styles.threadTitle} numberOfLines={1}>
          {conversation ? displayName(conversation) : `+${phone}`}
        </Text>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.thread}
        contentContainerStyle={styles.threadContent}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
        refreshControl={
          <RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />
        }
      >
        <View style={[styles.threadInner, { maxWidth: contentWidth }]}>
          <ErrorNote message={error ?? data.error} />
          {messages.length === 0 ? (
            <Empty title="No messages yet" />
          ) : (
            messages.map((message, i) => <Bubble key={entityId(message) || String(i)} message={message} />)
          )}
        </View>
      </ScrollView>

      {!canReplyFreely ? (
        <View style={styles.windowNotice}>
          <Text style={styles.windowNoticeText}>
            More than 24 hours since they last wrote. WhatsApp only allows an approved template
            now — a plain message will be refused.
          </Text>
        </View>
      ) : null}

      <View style={styles.composer}>
        <TextInput
          ref={setInputNode}
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={canReplyFreely ? 'Reply on WhatsApp' : 'Template required'}
          placeholderTextColor={colors.textMuted}
          editable={canReplyFreely}
          multiline
          maxLength={4096}
        />
        <Button
          title={sending ? 'Sending' : 'Send'}
          onPress={send}
          loading={sending}
          disabled={!canReplyFreely || draft.trim().length === 0}
          size="small"
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ message }: { message: WhatsappMessage }) {
  const { user } = useAuth();
  const mine = message.direction === 'outbound';
  const author = whatsappSenderName(message, user?.name);
  return (
    <View style={[styles.bubbleRow, mine ? styles.rowRight : styles.rowLeft]}>
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        {author ? (
          <Text style={styles.bubbleAuthor} numberOfLines={1}>
            {author}
          </Text>
        ) : null}
        <Text style={styles.bubbleText}>{message.body}</Text>
        <View style={styles.bubbleMetaRow}>
          {message.generated ? <Text style={styles.bubbleMeta}>assistant · </Text> : null}
          <Text style={styles.bubbleMeta}>{timeLabel(message.sentAt ?? message.createdAt)}</Text>
          {mine && message.status ? <Text style={styles.bubbleMeta}> · {message.status}</Text> : null}
        </View>
        {message.errorMessage ? (
          <Text style={styles.bubbleError}>{message.errorMessage}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  fieldLabel: { ...type.small, color: colors.textMuted, marginTop: spacing.sm, marginBottom: 4 },
  field: {
    ...edge,
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.sm,
    color: colors.text,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    ...type.body,
  },
  /** Floating "start a conversation" action — same round-FAB convention as
   *  Notes' + button, bottom-right above the tab bar. */
  fab: {
    position: 'absolute',
    right: spacing.lg,
    width: 56,
    height: 56,
    borderRadius: radius.pill,
    backgroundColor: colors.blue500,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  fabPressed: { backgroundColor: colors.blue400 },
  fabIcon: { fontSize: 28, color: colors.textOnDark, fontWeight: '600' },
  pillRow: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', alignItems: 'center' },

  row: {
    ...edge,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.lg,
    marginBottom: spacing.sm,
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'flex-start',
  },
  rowPressed: { opacity: 0.85 },
  rowMain: { flex: 1, gap: spacing.xs },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowPreview: { ...type.small, color: colors.textMuted },
  rowMeta: { ...type.small, color: colors.textMuted },
  unread: {
    ...edge,
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.blue400,
    alignItems: 'center',
  },
  unreadText: { ...type.label, color: colors.surfaceAlt },

  threadHeader: {
    borderBottomWidth: 1, borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceSunken,
  },
  back: { ...type.small, color: colors.blue400, fontWeight: '600' },
  threadTitle: { ...type.h3, color: colors.text, flexShrink: 1 },

  thread: { flex: 1 },
  threadContent: { padding: spacing.lg },
  threadInner: { width: '100%', maxWidth: 720, alignSelf: 'center' },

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
  bubbleMine: { backgroundColor: colors.blue100, borderBottomRightRadius: radius.sm, ...edge, },
  bubbleTheirs: { backgroundColor: colors.surface, borderBottomLeftRadius: radius.sm, ...edge, },
  bubbleAuthor: { ...type.label, color: colors.blue500, marginBottom: 2 },
  bubbleText: { ...type.body, color: colors.text },
  bubbleMetaRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: spacing.xs },
  bubbleMeta: { ...type.label, color: colors.textMuted },
  bubbleError: { ...type.small, color: colors.dangerText, marginTop: spacing.xs },

  windowNotice: {
    backgroundColor: colors.warningSoft,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  windowNoticeText: { ...type.small, color: colors.warningText },

  composer: {
    borderTopWidth: 1, borderTopColor: colors.border,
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
});

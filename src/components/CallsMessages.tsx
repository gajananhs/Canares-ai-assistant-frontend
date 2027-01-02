import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { sms } from '../api/endpoints';
import type { Contact, SmsMessage } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/errors';
import { useBreakpoint } from '../lib/useBreakpoint';
import { usePoll } from '../lib/usePoll';
import { colors } from '../theme';
import { Text, TextInput } from './Text';

export const PURPLE = '#6361D9';
export const INK = '#1C1D2B';
export const GREY = '#9A9BA8';
const SOFT = '#ECEDF3';
const AVATARS = ['#E58E9B', '#21C4CC', '#3FA99F', '#D58A45', '#1F6FBF', '#C77BA8', '#7B76D9'];

/** One number written two ways is one chat. */
const keyOf = (n: string) => n.replace(/\D/g, '').slice(-10) || n;
/** Twilio wants the country code; a bare ten-digit number here is Indian. */
function dialable(n: string): string {
  const digits = n.replace(/\D/g, '');
  if (n.trim().startsWith('+')) return `+${digits}`;
  return digits.length === 10 ? `+91${digits}` : `+${digits}`;
}
const otherNumber = (m: SmsMessage) => (m.direction === 'inbound' ? m.fromNumber : m.toNumber);
const timeOf = (m?: SmsMessage) => (m?.createdAt ? new Date(m.createdAt).getTime() : 0);
const clock = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

function ago(t: number): string {
  if (!t) return '';
  const minutes = Math.floor((Date.now() - t) / 60_000);
  if (minutes < 1) return 'Now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} hr ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? '1 day ago' : days < 7 ? `${days} days ago` : new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

function dayLabel(t: number): string {
  const d = new Date(t);
  const date = d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  return d.toDateString() === new Date().toDateString() ? `Today, ${date}` : date;
}

type IconName = 'search' | 'bell' | 'plus' | 'back' | 'more' | 'send' | 'upload' | 'download';
const PATHS: Record<IconName, string> = {
  search: 'M20 20l-4-4',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2zM10 21h4',
  plus: 'M12 5v14M5 12h14',
  back: 'M20 12H4M10 6l-6 6 6 6',
  more: 'M12 6h.01M12 12h.01M12 18h.01',
  send: 'M21 3L3 10l7 3 3 7 8-17zM10 13l5-5',
  // Arrow up out of a bracket, and arrow down to a line.
  upload: 'M12 15V3M7 8l5-5 5 5M4 15v3a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-3',
  download: 'M12 3v13M6 10l6 6 6-6M5 21h14',
};
export function Icon({ name, size = 20, color = INK }: { name: IconName; size?: number; color?: string }) {
  const line = { stroke: color, strokeWidth: name === 'more' ? 3 : 1.8, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'search' ? <Circle cx={11} cy={11} r={7} {...line} /> : null}
      <Path d={PATHS[name]} {...line} />
    </Svg>
  );
}

export function Avatar({ name, size }: { name: string; size: number }) {
  const color = AVATARS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % AVATARS.length];
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  const initials = /^\+?\d/.test(name)
    ? name.replace(/\D/g, '').slice(-2)
    : words.slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: size * 0.34 }}>{initials || '#'}</Text>
    </View>
  );
}

export function RoundButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.roundButton}>
      <Icon name={icon} />
    </Pressable>
  );
}

/** The same round button, named for Excel: Excel upload and download on the web. */
export function FontButton({
  icon,
  label,
  onPress,
  small,
}: {
  icon: 'upload' | 'download';
  label: string;
  onPress: () => void;
  /** For a phone-width header, beside the toggle. */
  small?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.roundButton, small && styles.roundButtonSmall]}>
      {/* The browser shows the name on hover, as the icon carries no words. */}
      <View {...({ title: label } as object)}>
        <Icon name={icon} size={small ? 18 : 20} />
      </View>
    </Pressable>
  );
}

interface Chat {
  key: string;
  number: string;
  name: string;
  messages: SmsMessage[];
  unread: number;
}

/** The texts last loaded, shown at once when the tab is opened again. */
let lastLoaded: { user: string; messages: SmsMessage[] } | null = null;

/** The Calls screen's Message tab: the text messages of the app's calling number. */
export function CallsMessages({
  contacts,
  maxWidth,
  onThreadChange,
}: {
  contacts: Contact[];
  maxWidth: number;
  /** An open chat brings its own header, so the screen hides its one. */
  onThreadChange: (open: boolean) => void;
}) {
  /** Smaller type and pictures wherever there is a desktop or tablet to fill. */
  const compact = useBreakpoint() !== 'phone';
  const router = useRouter();
  const { user } = useAuth();
  const account = user?.email ?? '';
  const [messages, setMessages] = useState<SmsMessage[] | null>(() => (lastLoaded?.user === account ? lastLoaded.messages : null));
  const [error, setError] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  /** A chat being started, which has no message yet. */
  const [startNumber, setStartNumber] = useState('');
  const [picking, setPicking] = useState(false);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  /** When each chat was last opened on this device, for the unread badges. */
  const [seen, setSeen] = useState<Record<string, number>>({});
  const seenKey = `sms.seen.${user?.email ?? ''}`;

  const load = useCallback(async () => {
    try {
      const list = await sms.list();
      lastLoaded = { user: account, messages: list };
      setMessages(list);
      setError(null);
    } catch (err) {
      setError(friendlyError(err, 'Could not load your messages.'));
      setMessages((now) => now ?? []);
    }
  }, [account]);
  useEffect(() => {
    void load();
  }, [load]);
  usePoll(load, 8000);

  useEffect(() => {
    AsyncStorage.getItem(seenKey)
      .then((saved) => saved && setSeen(JSON.parse(saved) as Record<string, number>))
      .catch(() => {});
  }, [seenKey]);

  const names = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const c of contacts) if (!byKey.has(keyOf(c.phoneNumber))) byKey.set(keyOf(c.phoneNumber), c.name);
    return byKey;
  }, [contacts]);
  const nameFor = useCallback((number: string) => names.get(keyOf(number)) ?? number, [names]);

  const chats = useMemo(() => {
    const byKey = new Map<string, SmsMessage[]>();
    for (const m of [...(messages ?? [])].sort((a, b) => timeOf(a) - timeOf(b))) {
      const key = keyOf(otherNumber(m));
      byKey.set(key, [...(byKey.get(key) ?? []), m]);
    }
    return [...byKey.entries()]
      .map(([key, list]): Chat => {
        const number = otherNumber(list[list.length - 1]);
        const unread = list.filter((m) => m.direction === 'inbound' && timeOf(m) > (seen[key] ?? 0)).length;
        return { key, number, name: nameFor(number), messages: list, unread };
      })
      .sort((a, b) => timeOf(b.messages[b.messages.length - 1]) - timeOf(a.messages[a.messages.length - 1]));
  }, [messages, seen, nameFor]);

  const open: Chat | null = openKey
    ? (chats.find((c) => c.key === openKey) ?? { key: openKey, number: startNumber, name: nameFor(startNumber), messages: [], unread: 0 })
    : null;

  const openChat = (number: string) => {
    setStartNumber(number);
    setPicking(false);
    setOpenKey(keyOf(number));
  };

  // Whatever is on screen counts as read, including a text that arrives meanwhile.
  const newest = timeOf(open?.messages[open.messages.length - 1]);
  useEffect(() => {
    if (!openKey || !newest || (seen[openKey] ?? 0) >= newest) return;
    const next = { ...seen, [openKey]: newest };
    setSeen(next);
    AsyncStorage.setItem(seenKey, JSON.stringify(next)).catch(() => {});
  }, [openKey, newest, seen, seenKey]);

  // Inside the page (not a pop-up), so the app's navigation stays beside the chat.
  useEffect(() => {
    onThreadChange(openKey !== null);
    if (openKey === null) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpenKey(null);
      return true;
    });
    return () => back.remove();
  }, [openKey, onThreadChange]);

  if (open) return <Thread chat={open} compact={compact} maxWidth={maxWidth} onBack={() => setOpenKey(null)} onSent={load} />;

  const q = query.trim().toLowerCase();
  const shown = q ? chats.filter((c) => `${c.name} ${c.number} ${c.messages.map((m) => m.body).join(' ')}`.toLowerCase().includes(q)) : chats;
  const people = contacts.filter((c) => !q || `${c.name} ${c.phoneNumber}`.toLowerCase().includes(q));
  const typed = q.replace(/\D/g, '').length >= 10 && /^[+\d\s()-]+$/.test(q) ? query.trim() : null;
  /** The circles across the top: recent chats first, then other contacts. */
  const chatting = new Set(chats.map((chat) => chat.key));
  const circles = [
    ...chats.map((c) => ({ name: c.name, number: c.number })),
    ...contacts.filter((c) => !chatting.has(keyOf(c.phoneNumber))).map((c) => ({ name: c.name, number: c.phoneNumber })),
  ].slice(0, 10);

  return (
    <View style={styles.root}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { maxWidth }]}>
        <View style={styles.titleRow}>
          <Text style={[styles.title, compact && styles.titleSmall]}>{picking ? 'New message' : 'Messages'}</Text>
          <RoundButton
            icon="search"
            label="Search messages"
            onPress={() => {
              setSearching((v) => !v);
              setQuery('');
            }}
          />
          <RoundButton icon="bell" label="Notifications" onPress={() => router.push('/settings/notifications')} />
        </View>

        {searching || picking ? (
          <TextInput
            autoFocus
            value={query}
            onChangeText={setQuery}
            placeholder={picking ? 'Name or mobile number' : 'Search messages'}
            placeholderTextColor={GREY}
            style={styles.search}
          />
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}

        {picking ? (
          <>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPicking(false);
                setQuery('');
              }}
            >
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
            {typed ? (
              <Pressable accessibilityRole="button" onPress={() => openChat(typed)} style={[styles.row, compact && styles.rowSmall]}>
                <Avatar name={typed} size={compact ? 40 : 56} />
                <Text style={[styles.name, styles.grow]}>Text {typed}</Text>
              </Pressable>
            ) : null}
            {people.slice(0, 50).map((c) => (
              <Pressable key={`${c.name}${c.phoneNumber}`} accessibilityRole="button" onPress={() => openChat(c.phoneNumber)} style={[styles.row, compact && styles.rowSmall]}>
                <Avatar name={c.name} size={compact ? 40 : 56} />
                <View style={styles.grow}>
                  <Text style={styles.name}>{c.name}</Text>
                  <Text style={styles.preview}>{c.phoneNumber}</Text>
                </View>
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.circles}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="New message"
                onPress={() => {
                  setQuery('');
                  setPicking(true);
                }}
                style={[styles.circle, compact && styles.circleSmall]}
              >
                <View style={[styles.ring, compact && styles.ringSmall, styles.addRing]}>
                  <Icon name="plus" size={22} color={PURPLE} />
                </View>
                <Text style={styles.circleName}>New</Text>
              </Pressable>
              {circles.map((p) => (
                <Pressable key={keyOf(p.number)} accessibilityRole="button" onPress={() => openChat(p.number)} style={[styles.circle, compact && styles.circleSmall]}>
                  <View style={[styles.ring, compact && styles.ringSmall]}>
                    <Avatar name={p.name} size={compact ? 42 : 60} />
                  </View>
                  <Text style={styles.circleName} numberOfLines={1}>
                    {p.name.split(' ')[0]}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={[styles.heading, compact && styles.headingSmall]}>Chats</Text>
            {messages === null ? <ActivityIndicator color={PURPLE} /> : null}
            {messages !== null && !shown.length && q ? (
              <Text style={styles.preview}>Nothing matches.</Text>
            ) : null}
            {shown.map((chat) => {
              const last = chat.messages[chat.messages.length - 1];
              return (
                <Pressable key={chat.key} accessibilityRole="button" onPress={() => openChat(chat.number)} style={[styles.row, compact && styles.rowSmall]}>
                  <Avatar name={chat.name} size={compact ? 40 : 56} />
                  <View style={styles.grow}>
                    <Text style={styles.name} numberOfLines={1}>
                      {chat.name}
                    </Text>
                    <Text style={styles.preview} numberOfLines={1}>
                      {last.body}
                    </Text>
                  </View>
                  <View style={styles.side}>
                    <Text style={styles.when}>{ago(timeOf(last))}</Text>
                    {chat.unread ? (
                      <View style={styles.badge}>
                        <Text style={styles.badgeText}>{chat.unread}</Text>
                      </View>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function Thread({
  chat,
  compact,
  maxWidth,
  onBack,
  onSent,
}: {
  chat: Chat;
  compact: boolean;
  maxWidth: number;
  onBack: () => void;
  onSent: () => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    try {
      await sms.send({ to: dialable(chat.number), body });
      setDraft('');
      await onSent();
    } catch (err) {
      setError(friendlyError(err, 'Could not send the message.'));
    } finally {
      setSending(false);
    }
  }

  let day = '';
  return (
    <KeyboardAvoidingView style={styles.thread} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.threadHead, compact && styles.threadHeadSmall, { paddingTop: insets.top + (compact ? 8 : 12) }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} hitSlop={10}>
          <Icon name="back" size={24} />
        </Pressable>
        <Avatar name={chat.name} size={compact ? 36 : 52} />
        <View style={styles.grow}>
          <Text style={[styles.threadName, compact && styles.threadNameSmall]} numberOfLines={1}>
            {chat.name}
          </Text>
          <Text style={styles.when}>{chat.name === chat.number ? 'Text message' : chat.number}</Text>
        </View>
        <RoundButton icon="more" label="More options" onPress={() => setMenu((v) => !v)} />
      </View>
      {menu ? (
        <Pressable
          accessibilityRole="button"
          style={styles.menu}
          onPress={() => {
            setMenu(false);
            // The phone's own app sends from the person's SIM, with what is typed here.
            const join = Platform.OS === 'ios' ? '&' : '?';
            Linking.openURL(`sms:${dialable(chat.number)}${join}body=${encodeURIComponent(draft)}`).catch(() =>
              setError('Could not open the phone’s messaging app.')
            );
          }}
        >
          <Text style={styles.name}>Send from my phone’s SMS</Text>
        </Pressable>
      ) : null}

      <ScrollView
        ref={scroll}
        style={styles.root}
        contentContainerStyle={[styles.bubbles, compact && styles.bubblesSmall, { maxWidth }]}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {chat.messages.map((m, i) => {
          const t = timeOf(m);
          const label = dayLabel(t);
          const divider = label !== day;
          day = label;
          const mine = m.direction === 'outbound';
          return (
            <React.Fragment key={m.id ?? m._id ?? i}>
              {divider ? (
                <View style={styles.divider}>
                  <View style={styles.line} />
                  <Text style={styles.when}>{label}</Text>
                  <View style={styles.line} />
                </View>
              ) : null}
              <View style={[styles.bubbleWrap, compact && styles.bubbleWrapSmall, mine ? styles.right : styles.left]}>
                <View style={[styles.bubble, compact && styles.bubbleSmall, mine ? styles.mine : styles.theirs]}>
                  <Text style={[styles.bubbleText, mine && styles.mineText]} selectable>
                    {m.body}
                  </Text>
                </View>
                <Text style={[styles.when, m.status === 'failed' && styles.error]}>
                  {m.status === 'failed' ? 'Not delivered. ' : ''}
                  {clock(t)}
                </Text>
              </View>
            </React.Fragment>
          );
        })}
      </ScrollView>

      {error ? <Text style={[styles.error, styles.sendError]}>{error}</Text> : null}
      <View style={[styles.composer, compact && styles.composerSmall, { maxWidth }]}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder="Write a reply..."
          placeholderTextColor={GREY}
          style={[styles.input, compact && styles.inputSmall]}
          multiline
          numberOfLines={1}
          maxLength={1600}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send"
          onPress={() => void send()}
          disabled={!draft.trim() || sending}
          style={[styles.send, compact && styles.sendSmall, !draft.trim() && styles.sendOff]}
        >
          {sending ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Icon name="send" color="#FFFFFF" />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

export const messageStyles = () => styles;

const styles = StyleSheet.create({
  root: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  content: { width: '100%', alignSelf: 'center', padding: 20, paddingBottom: 32 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  title: { flex: 1, fontSize: 26, fontWeight: '700', color: INK },
  roundButtonSmall: { width: 38, height: 38, borderRadius: 19 },
  roundButton: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, borderColor: SOFT, alignItems: 'center', justifyContent: 'center' },
  search: { borderRadius: 24, backgroundColor: SOFT, paddingHorizontal: 16, paddingVertical: 12, color: INK, marginBottom: 12,
    // The browser's own focus ring is a dark box outside the rounded field.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'solid', outlineWidth: 0 } as object) : null),
  },
  cancel: { color: PURPLE, fontWeight: '600', paddingVertical: 8 },
  error: { color: colors.danger, fontSize: 12 },
  circles: { gap: 14, paddingBottom: 18 },
  circle: { width: 70, alignItems: 'center', gap: 8 },
  ring: { width: 70, height: 70, borderRadius: 35, borderWidth: 1.5, borderColor: PURPLE, alignItems: 'center', justifyContent: 'center' },
  addRing: { backgroundColor: '#F1F0FC' },
  circleName: { fontSize: 12, color: INK },
  heading: { fontSize: 22, fontWeight: '700', color: INK, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14 },
  name: { fontSize: 16, fontWeight: '600', color: INK },
  preview: { fontSize: 13, color: GREY, marginTop: 4 },
  side: { alignItems: 'flex-end', gap: 8, minHeight: 44 },
  when: { fontSize: 12, color: GREY },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '600' },
  thread: { flex: 1, backgroundColor: '#F8F8FA' },
  threadHead: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingBottom: 16, backgroundColor: '#FFFFFF' },
  threadName: { fontSize: 19, fontWeight: '600', color: INK },
  menu: { alignSelf: 'flex-end', marginRight: 20, padding: 14, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: SOFT },
  bubbles: { width: '100%', alignSelf: 'center', padding: 20, gap: 18 },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  line: { flex: 1, height: 1, backgroundColor: '#E2E3EA' },
  bubbleWrap: { maxWidth: '82%', gap: 8 },
  right: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  left: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  bubble: { paddingHorizontal: 18, paddingVertical: 14, borderRadius: 24 },
  mine: { backgroundColor: PURPLE, borderBottomRightRadius: 2 },
  theirs: { backgroundColor: SOFT, borderBottomLeftRadius: 2 },
  bubbleText: { fontSize: 14, lineHeight: 20, color: INK },
  mineText: { color: '#FFFFFF' },
  sendError: { paddingHorizontal: 20, paddingBottom: 6 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 12, width: '100%', alignSelf: 'center', paddingHorizontal: 20, paddingVertical: 10 },
  input: { flex: 1, minHeight: 48, maxHeight: 120, borderRadius: 24, backgroundColor: SOFT, paddingHorizontal: 18, paddingVertical: 13, color: INK, fontSize: 15 },
  send: { width: 48, height: 48, borderRadius: 24, backgroundColor: PURPLE, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.5 },
  // Desktop and tablet sizes. Each comes after its phone style, so it wins.
  titleSmall: { fontSize: 19 },
  headingSmall: { fontSize: 16 },
  rowSmall: { paddingVertical: 8, gap: 12 },
  circleSmall: { width: 56, gap: 4 },
  ringSmall: { width: 50, height: 50, borderRadius: 25 },
  threadHeadSmall: { paddingBottom: 8, gap: 10 },
  threadNameSmall: { fontSize: 15 },
  bubblesSmall: { padding: 14, gap: 10 },
  bubbleWrapSmall: { maxWidth: '65%', gap: 3 },
  bubbleSmall: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 14 },
  composerSmall: { gap: 8, paddingVertical: 8 },
  inputSmall: { minHeight: 38, borderRadius: 19, paddingVertical: 9, fontSize: 13 },
  sendSmall: { width: 38, height: 38, borderRadius: 19 },
});

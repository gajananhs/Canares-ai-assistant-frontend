import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import { Text, TextInput } from '../../src/components/Text';
import Svg, { Line, Path } from 'react-native-svg';
import { ApiError } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useNavigation } from 'expo-router';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { whatsapp } from '../../src/api/endpoints';
import { entityId, type WhatsappConversation, type WhatsappMessage } from '../../src/api/types';
import { Body, Button, Dialog, Empty, ErrorNote, Loading, Pill } from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { whatsappSenderName } from '../../src/lib/whatsappSender';
import { useApi } from '../../src/lib/useApi';
import { useBreakpoint, useContentWidth } from '../../src/lib/useBreakpoint';
import { usePoll } from '../../src/lib/usePoll';
import { startOfDay } from '../../src/lib/datetime';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

/**
 * WhatsApp's own palette, scoped to this one screen rather than the app's
 * navy/blue "Control" system — a deliberate departure, since the whole point
 * here is to read as the WhatsApp app itself. Nothing outside this file
 * changes.
 */
const WA_GREEN = '#25D366';
const WA_GREEN_DARK = '#128C7E';
const WA_TEAL = '#075E54';
const WA_GREEN_SOFT = '#DDF4E8';
const WA_BUBBLE_OUT = '#D9FDD3';
const WA_TICK_GREY = '#8696A0';
const WA_TICK_BLUE = '#53BDEB';
// A plain warm-neutral stand-in for the thread background. WhatsApp's actual
// chat wallpaper is its own copyrighted doodle pattern, not reproduced here.
const WA_CHAT_BG = '#F7F3EC';

/* ---------------------------------------------------------------------- */
/* Small Font Awesome glyphs, local to this screen (search, ticks, send).  */
/* ---------------------------------------------------------------------- */

function SearchIcon({ size = 16, color = colors.textMuted }: { size?: number; color?: string }) {
  const d =
    'M416 208c0 45.9-14.9 88.3-40 122.7L502.6 457.4c12.5 12.5 12.5 32.8 0 45.3s-32.8 12.5-45.3 0L330.7 376C296.3 401.1 253.9 416 208 416 93.1 416 0 322.9 0 208S93.1 0 208 0 416 93.1 416 208zM208 352a144 144 0 1 0 0-288 144 144 0 1 0 0 288z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

function ClockIcon({ size = 12, color = WA_TICK_GREY }: { size?: number; color?: string }) {
  const d =
    'M256 0a256 256 0 1 1 0 512 256 256 0 1 1 0-512zM232 120l0 136c0 8 4 15.5 10.7 20l96 64c11 7.4 25.9 4.4 33.3-6.7s4.4-25.9-6.7-33.3L280 243.2 280 120c0-13.3-10.7-24-24-24s-24 10.7-24 24z';
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

function CheckIcon({ size = 13, color = WA_TICK_GREY }: { size?: number; color?: string }) {
  const d =
    'M434.8 70.1c14.3 10.4 17.5 30.4 7.1 44.7l-256 352c-5.5 7.6-14 12.3-23.4 13.1s-18.5-2.7-25.1-9.3l-128-128c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0l101.5 101.5 234-321.7c10.4-14.3 30.4-17.5 44.7-7.1z';
  return (
    <Svg width={size} height={size} viewBox="0 0 448 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

function CheckDoubleIcon({ size = 14, color = WA_TICK_GREY }: { size?: number; color?: string }) {
  const d =
    'M249.9 66.8c10.4-14.3 7.2-34.3-7.1-44.7s-34.3-7.2-44.7 7.1l-106 145.7-37.5-37.5c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l64 64c6.6 6.6 15.8 10 25.1 9.3s17.9-5.5 23.4-13.1l128-176zm128 136c10.4-14.3 7.2-34.3-7.1-44.7s-34.3-7.2-44.7 7.1l-170 233.7-69.5-69.5c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l96 96c6.6 6.6 15.8 10 25.1 9.3s17.9-5.5 23.4-13.1l192-264z';
  return (
    <Svg width={size} height={size} viewBox="0 0 384 512">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/** Plain outline trash can, for the bulk-delete bar shown during selection —
 *  matches a phone's own alarm-list multi-select affordance (same glyph
 *  Reminders uses). */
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

function SendIcon({ size = 18, color = colors.textOnDark }: { size?: number; color?: string }) {
  const d =
    'M536.4-26.3c9.8-3.5 20.6-1 28 6.3s9.8 18.2 6.3 28l-178 496.9c-5 13.9-18.1 23.1-32.8 23.1-14.2 0-27-8.6-32.3-21.7l-64.2-158c-4.5-11-2.5-23.6 5.2-32.6l94.5-112.4c5.1-6.1 4.7-15-.9-20.6s-14.6-6-20.6-.9L229.2 276.1c-9.1 7.6-21.6 9.6-32.6 5.2L38.1 216.8c-13.1-5.3-21.7-18.1-21.7-32.3 0-14.7 9.2-27.8 23.1-32.8l496.9-178z';
  return (
    <Svg width={size} height={size} viewBox="0 -30 576 542">
      <Path fill={color} d={d} />
    </Svg>
  );
}

/* ---------------------------------------------------------------------- */
/* Initials avatar — there is no contact photo in this data model, so a    */
/* colored initials tile stands in rather than inventing or fetching one. */
/* ---------------------------------------------------------------------- */

const AVATAR_PALETTE = ['#00897B', '#5E35B1', '#D81B60', '#1E88E5', '#F4511E', '#43A047', '#6D4C41', '#3949AB'];

function hashKey(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h;
}

function initialsFor(label: string): string {
  const trimmed = label.trim();
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits.slice(-2) || '#';
  }
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '#';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

function Avatar({ label, seed, size = 48 }: { label: string; seed: string; size?: number }) {
  const bg = AVATAR_PALETTE[hashKey(seed) % AVATAR_PALETTE.length];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.36 }}>{initialsFor(label)}</Text>
    </View>
  );
}

/* ---------------------------------------------------------------------- */

/** Meta only allows free-form text within 24h of the customer's last message. */
function windowLabel(conversation: WhatsappConversation): string {
  if (conversation.withinWindow) return 'Can reply freely';
  return 'Window closed — template only';
}

function displayName(conversation: WhatsappConversation): string {
  return conversation.customerName?.trim() || `+${conversation.customerPhone}`;
}

/** Clock time only, e.g. "4:31 pm" — the date lives in the list row's own
 *  time column or the thread's date dividers instead. */
function clockTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d
    .toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true })
    .toLowerCase();
}

/** A chat list row's time column: clock time for today, "Yesterday" for the
 *  day before, a short date beyond that — matching how the reference app
 *  shows recency rather than a stamp. */
function listTimeLabel(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffDays = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86_400_000);
  if (diffDays === 0) return clockTime(iso);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return d.toLocaleDateString(undefined, { weekday: 'short' });
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** A thread's date-divider label — "Today", "Yesterday", or a full date. */
function dateDividerLabel(d: Date): string {
  const diffDays = Math.round((startOfDay(new Date()).getTime() - startOfDay(d).getTime()) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

function dayKeyFor(d: Date): string {
  return startOfDay(d).toISOString();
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
  // Desktop is tighter than the phone's touch-sized layout.
  const compact = useBreakpoint() !== 'phone';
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
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [query, setQuery] = useState('');
  const tabBarHeight = useBottomTabBarHeight();
  const conversations = data.data?.conversations ?? [];

  // Long-press multi-select, the same as Reminders and Documents. Chats are
  // identified by phone number, which is what the delete endpoint takes.
  const [selectionMode, setSelectionMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  function startSelecting(phone: string) {
    setSelectionMode(true);
    setSelected(new Set([phone]));
  }

  function toggleSelected(phone: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(phone)) next.delete(phone);
      else next.add(phone);
      return next;
    });
  }

  function cancelSelection() {
    setSelectionMode(false);
    setSelected(new Set());
    setDeleteError(null);
  }

  async function deleteSelected() {
    if (selected.size === 0) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await Promise.all([...selected].map((phone) => whatsapp.remove(phone)));
      await data.reload({ silent: true });
      cancelSelection();
    } catch (err) {
      setDeleteError(friendlyError(err, 'Could not delete some chats.'));
      await data.reload({ silent: true });
    } finally {
      setDeleting(false);
    }
  }
  // Called unconditionally, before either early return below, so the hooks
  // inside it run in the same order on every render of this component.
  const visible = useMemoFilter(conversations, filter, query);

  // Pinned in the header (not the scrolling content) so it stays put as the
  // conversation list scrolls underneath it, the same treatment Calls gives
  // its own search field. An open thread has its own back/name header
  // (rendered inline in Thread below), so this clears back to empty then —
  // otherwise the two headers would stack.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerTitle: openPhone
        ? undefined
        : selectionMode
          ? () => null
          : () => (
            <View style={styles.searchHeaderRow}>
              <View style={[styles.searchPill, compact && styles.searchPillSmall]}>
                <SearchIcon size={18} color={colors.textMuted} />
                <TextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Search conversations"
                  placeholderTextColor={colors.textMuted}
                  style={styles.searchPillInput}
                  returnKeyType="search"
                />
              </View>
            </View>
          ),
    });
  }, [navigation, query, openPhone, selectionMode, compact]);

  if (data.loading) return <Loading label="Loading WhatsApp…" />;

  if (openPhone) {
    return <Thread phone={openPhone} onBack={() => setOpenPhone(null)} />;
  }

  const status = data.data?.status;
  const unreadCount = conversations.filter((c) => (c.unreadCount ?? 0) > 0).length;

  return (
    <View style={styles.root}>
    {selectionMode ? (
      <View style={[styles.selectionHeader, { maxWidth: contentWidth }]}>
        <View style={styles.selectionHeaderTopRow}>
          <Pressable accessibilityRole="button" onPress={cancelSelection} hitSlop={8}>
            <Text style={styles.selectionHeaderAction}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => setSelected(new Set(visible.map((c) => c.customerPhone)))}
            hitSlop={8}
          >
            <Text style={styles.selectionHeaderAction}>Select all</Text>
          </Pressable>
        </View>
        <Text style={styles.selectionHeaderCount}>{selected.size} selected</Text>
      </View>
    ) : null}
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
      <ErrorNote message={deleteError ?? data.error} />

      {/* No title and no "all is well" badges: the header's search field
          leads. A status line appears only when something needs setting up. */}
      {!status ? null : !status.configured ? (
        <View style={styles.statusRow}>
          <Pill text="Not configured" tone="warn" />
          <Text style={styles.statusText}>
            The backend has no WhatsApp credentials (WHATSAPP_ACCESS_TOKEN / WHATSAPP_PHONE_NUMBER_ID).
          </Text>
        </View>
      ) : !status.webhookConfigured ? (
        <View style={styles.statusRow}>
          <Pill text="Webhook not set up" tone="warn" />
        </View>
      ) : null}

      <View style={styles.chipRow}>
        <Chip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label={`Unread ${unreadCount}`} active={filter === 'unread'} onPress={() => setFilter('unread')} />
      </View>

      {conversations.length === 0 ? (
        <Empty
          title="No conversations yet"
          hint="They appear here as soon as someone messages your WhatsApp number."
        />
      ) : visible.length === 0 ? (
        <Empty title="Nothing matches" hint="Try a different search or filter." />
      ) : (
        <View style={styles.list}>
          {visible.map((conversation, i) => (
            <Pressable
              key={entityId(conversation) || String(i)}
              accessibilityRole="button"
              delayLongPress={350}
              onLongPress={() => startSelecting(conversation.customerPhone)}
              onPress={() =>
                selectionMode
                  ? toggleSelected(conversation.customerPhone)
                  : setOpenPhone(conversation.customerPhone)
              }
              style={({ pressed }) => [styles.row, compact && styles.rowSmall, pressed && styles.rowPressed]}
            >
              {selectionMode ? (
                <View
                  style={[styles.selectCheckbox, selected.has(conversation.customerPhone) && styles.selectCheckboxChecked]}
                >
                  {selected.has(conversation.customerPhone) ? <Text style={styles.selectCheckmark}>✓</Text> : null}
                </View>
              ) : null}
              <Avatar label={displayName(conversation)} seed={conversation.customerPhone} size={compact ? 32 : undefined} />
              <View style={styles.rowMain}>
                <View style={styles.rowHead}>
                  <Text style={[styles.rowTitle, compact && styles.rowTitleSmall]} numberOfLines={1}>
                    {displayName(conversation)}
                  </Text>
                  <Text style={[styles.rowTime, compact && styles.rowTimeSmall]}>
                    {listTimeLabel(conversation.lastInboundAt ?? conversation.lastOutboundAt)}
                  </Text>
                </View>
                <View style={styles.rowBottomRow}>
                  <Text style={[styles.rowPreview, compact && styles.rowPreviewSmall]} numberOfLines={1}>
                    {conversation.lastMessagePreview || (conversation.withinWindow ? 'No messages yet' : windowLabel(conversation))}
                  </Text>
                  {(conversation.unreadCount ?? 0) > 0 ? (
                    <View style={styles.unread}>
                      <Text style={styles.unreadText}>{conversation.unreadCount}</Text>
                    </View>
                  ) : null}
                </View>
                {!conversation.withinWindow && conversation.lastMessagePreview ? (
                  <Text style={styles.rowWindowNote}>Template only — the 24h window has closed</Text>
                ) : null}
              </View>
            </Pressable>
          ))}
        </View>
      )}
      <View style={{ height: spacing.xl }} />
    </ScrollView>

      {selectionMode ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete selected chats"
          disabled={selected.size === 0 || deleting}
          onPress={() => void deleteSelected()}
          style={({ pressed }) => [
            styles.bulkDeleteBar,
            { paddingBottom: spacing.md + spacing.xs },
            (selected.size === 0 || deleting) && styles.bulkDeleteBarDisabled,
            pressed && selected.size > 0 && !deleting && styles.bulkDeleteBarPressed,
          ]}
        >
          <TrashGlyph size={22} color={selected.size === 0 ? colors.textMuted : colors.danger} />
          <Text style={[styles.bulkDeleteLabel, selected.size === 0 && styles.bulkDeleteLabelMuted]}>
            {deleting ? 'Deleting…' : 'Delete'}
          </Text>
        </Pressable>
      ) : status?.configured ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Start a conversation"
          onPress={() => setStartOpen(true)}
          style={({ pressed }) => [styles.fab, compact && styles.fabSmall, { bottom: spacing.lg }, pressed && styles.fabPressed]}
        >
          <Svg width={24} height={24} viewBox="0 0 448 512">
            <Path
              fill={colors.blue500}
              d="M224 32c17.7 0 32 14.3 32 32l0 128 128 0c17.7 0 32 14.3 32 32s-14.3 32-32 32l-128 0 0 128c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-128-128 0c-17.7 0-32-14.3-32-32s14.3-32 32-32l128 0 0-128c0-17.7 14.3-32 32-32z"
            />
          </Svg>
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

function useMemoFilter(
  conversations: WhatsappConversation[],
  filter: 'all' | 'unread',
  query: string
): WhatsappConversation[] {
  return useMemo(() => {
    let list = conversations;
    if (filter === 'unread') list = list.filter((c) => (c.unreadCount ?? 0) > 0);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (c) =>
          displayName(c).toLowerCase().includes(q) ||
          c.customerPhone.includes(q) ||
          (c.lastMessagePreview ?? '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [conversations, filter, query]);
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  // Desktop is tighter than the phone's touch-sized layout.
  const compact = useBreakpoint() !== 'phone';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.chip, compact && styles.chipSmall, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, compact && styles.chipTextSmall, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function DateDivider({ label }: { label: string }) {
  // Desktop is tighter than the phone's touch-sized layout.
  const compact = useBreakpoint() !== 'phone';
  return (
    <View style={[styles.dateDividerRow, compact && styles.dateDividerRowSmall]}>
      <View style={styles.dateDividerPill}>
        <Text style={styles.dateDividerText}>{label}</Text>
      </View>
    </View>
  );
}

function StatusTicks({ status }: { status?: WhatsappMessage['status'] }) {
  if (status === 'queued') return <ClockIcon />;
  if (status === 'sent') return <CheckIcon />;
  if (status === 'delivered') return <CheckDoubleIcon />;
  if (status === 'read') return <CheckDoubleIcon color={WA_TICK_BLUE} />;
  return null;
}

function Thread({ phone, onBack }: { phone: string; onBack: () => void }) {
  // Desktop is tighter than the phone's touch-sized layout.
  const compact = useBreakpoint() !== 'phone';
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
    // The business number may not send typed text now; the person's own WhatsApp can.
    if (!canReplyFreely) {
      try {
        await Linking.openURL(`https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(body)}`);
        setDraft('');
      } catch {
        setError('Could not open WhatsApp.');
      }
      return;
    }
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
  }, [canReplyFreely, data, phone, sending]);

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
  const name = conversation ? displayName(conversation) : `+${phone}`;

  let lastDayKey: string | null = null;

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={90}
    >
      <View style={[styles.threadHeader, compact && styles.threadHeaderSmall]}>
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to all chats" hitSlop={8}>
          <Text style={styles.back}>‹</Text>
        </Pressable>
        <Avatar label={name} seed={phone} size={compact ? 30 : 36} />
        <View style={styles.threadHeaderText}>
          <Text style={[styles.threadTitle, compact && styles.threadTitleSmall]} numberOfLines={1}>
            {name}
          </Text>
          <Text style={styles.threadSubtitle} numberOfLines={1}>
            +{phone}
          </Text>
        </View>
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
            messages.map((message, i) => {
              const when = new Date(message.sentAt ?? message.createdAt ?? Date.now());
              const dk = Number.isNaN(when.getTime()) ? 'invalid' : dayKeyFor(when);
              const showDivider = dk !== lastDayKey;
              lastDayKey = dk;
              return (
                <React.Fragment key={entityId(message) || String(i)}>
                  {showDivider && !Number.isNaN(when.getTime()) ? <DateDivider label={dateDividerLabel(when)} /> : null}
                  <Bubble message={message} />
                </React.Fragment>
              );
            })
          )}
        </View>
      </ScrollView>

      {!canReplyFreely ? (
        <View style={[styles.windowNotice, compact && styles.windowNoticeSmall]}>
          <Text style={styles.windowNoticeText}>
            They haven’t written in the last 24 hours, so your business number can’t send this. Send
            opens your own WhatsApp with the message ready.
          </Text>
        </View>
      ) : null}

      <View style={[styles.composer, compact && styles.composerSmall]}>
        <TextInput
          ref={setInputNode}
          style={[styles.input, compact && styles.inputSmall]}
          value={draft}
          onChangeText={setDraft}
          placeholder={canReplyFreely ? 'Message' : 'Message from my WhatsApp'}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={4096}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={canReplyFreely ? 'Send' : 'Send from my WhatsApp'}
          onPress={send}
          disabled={draft.trim().length === 0}
          style={({ pressed }) => [
            styles.sendBtn, compact && styles.sendBtnSmall,
            draft.trim().length === 0 && styles.sendBtnDisabled,
            pressed && styles.sendBtnPressed,
          ]}
        >
          {sending ? <ActivityIndicator size="small" color={colors.textOnDark} /> : <SendIcon />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

function Bubble({ message }: { message: WhatsappMessage }) {
  // Desktop is tighter than the phone's touch-sized layout.
  const compact = useBreakpoint() !== 'phone';
  const { user } = useAuth();
  const mine = message.direction === 'outbound';
  const author = whatsappSenderName(message, user?.name);
  return (
    <View style={[styles.bubbleRow, compact && styles.bubbleRowSmall, mine ? styles.rowRight : styles.rowLeft]}>
      <View style={[styles.bubble, compact && styles.bubbleSmall, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
        {author ? (
          <Text style={styles.bubbleAuthor} numberOfLines={1}>
            {author}
          </Text>
        ) : null}
        <Text style={[styles.bubbleText, compact && styles.bubbleTextSmall]}>{message.body}</Text>
        <View style={styles.bubbleMetaRow}>
          {message.generated ? <Text style={styles.bubbleMeta}>assistant · </Text> : null}
          <Text style={styles.bubbleMeta}>{clockTime(message.sentAt ?? message.createdAt)}</Text>
          {mine ? (
            <View style={styles.bubbleTicks}>
              <StatusTicks status={message.status} />
            </View>
          ) : null}
        </View>
        {message.errorMessage ? (
          <Text style={styles.bubbleError}>{message.errorMessage}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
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

  statusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  statusText: { ...type.small, color: colors.textMuted, flexShrink: 1 },

  /** Lives in the header now (set via navigation.setOptions above), not in
   *  the scrolling content — alignSelf: 'stretch' is what lets it fill the
   *  header's width; the row it sits in otherwise only centers its children
   *  at their own intrinsic size (see AppHeader in app/(tabs)/_layout.tsx). */
  searchHeaderRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.md,
  },
  searchPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    height: 40,
    backgroundColor: colors.surfaceAlt,
  },
  searchPillInput: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    padding: 0,
    // The browser's own focus ring is a dark box outside the rounded field.
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'solid', outlineWidth: 0 } as object) : null),
  },

  chipRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  chip: {
    ...edge,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: WA_GREEN_SOFT, borderColor: WA_GREEN },
  chipText: { ...type.small, color: colors.textMuted, fontWeight: '600' },
  chipTextActive: { color: WA_GREEN_DARK },

  /** Floating "start a conversation" action — same soft-tinted rounded-
   *  square convention as every other "add" FAB in the app (Notes,
   *  Documents, Reminders, Events, Tasks), bottom-right above the tab bar. */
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

  list: { backgroundColor: colors.surface, borderRadius: radius.lg, ...edge, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  rowPressed: { backgroundColor: colors.surfaceRaised },
  rowMain: { flex: 1, gap: 2 },
  rowHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600', flexShrink: 1 },
  rowTime: { ...type.small, color: colors.textMuted },
  rowBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  rowPreview: { ...type.small, color: colors.textMuted, flex: 1 },
  rowWindowNote: { ...type.label, color: colors.warningText },
  unread: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radius.pill,
    backgroundColor: WA_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { ...type.label, color: colors.textOnDark, fontWeight: '700' },

  threadHeader: {
    borderBottomWidth: 1, borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceSunken,
  },
  back: { fontSize: 28, lineHeight: 28, color: WA_TEAL, fontWeight: '600' },
  threadHeaderText: { flex: 1, flexShrink: 1 },
  threadTitle: { ...type.h3, color: colors.text },
  threadSubtitle: { ...type.label, color: colors.textMuted },

  thread: { flex: 1, backgroundColor: WA_CHAT_BG },
  threadContent: { padding: spacing.lg },
  threadInner: { width: '100%', maxWidth: 720, alignSelf: 'center' },

  dateDividerRow: { alignItems: 'center', marginVertical: spacing.sm },
  dateDividerPill: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    ...shadow.tiny,
  },
  dateDividerText: { ...type.label, color: colors.textMuted, fontWeight: '600' },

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
  bubbleMine: { backgroundColor: WA_BUBBLE_OUT, borderBottomRightRadius: radius.sm },
  bubbleTheirs: { backgroundColor: colors.surface, borderBottomLeftRadius: radius.sm, ...edge },
  bubbleAuthor: { ...type.label, color: WA_GREEN_DARK, marginBottom: 2 },
  bubbleText: { ...type.body, color: colors.text },
  bubbleMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: spacing.xs },
  bubbleMeta: { ...type.label, color: colors.textMuted },
  bubbleTicks: { marginLeft: 4 },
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
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: WA_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: colors.border },
  sendBtnPressed: { backgroundColor: WA_GREEN_DARK },
  /** The "Cancel / Select all" + "N selected" header shown in place of the
   *  header's own search field (hidden via headerTitle returning null) while
   *  a long-press has started multi-select — same layout Reminders uses. */
  selectionHeader: {
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    backgroundColor: colors.page,
  },
  selectionHeaderTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  selectionHeaderAction: { ...type.body, fontSize: 16, fontWeight: '600', color: colors.danger },
  selectionHeaderCount: { ...type.h2, fontSize: 24, fontWeight: '700', color: colors.text, marginTop: spacing.md },
  /** A plain square that fills red with a check mark once selected — same
   *  shape Reminders' own multi-select list uses. */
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
  /** Replaces the FAB while selecting — a full-width bar instead of a round
   *  button, same as Reminders' own multi-select delete bar. */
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

  rowSmall: { paddingVertical: 6, paddingHorizontal: spacing.md, gap: spacing.sm },
  rowTitleSmall: { fontSize: 13 },
  rowPreviewSmall: { fontSize: 11 },
  rowTimeSmall: { fontSize: 10 },
  chipSmall: { paddingHorizontal: spacing.md, paddingVertical: 2 },
  chipTextSmall: { fontSize: 11 },
  fabSmall: { width: 42, height: 42, borderRadius: 13 },
  searchPillSmall: { height: 32 },
  threadHeaderSmall: { paddingVertical: 6 },
  threadTitleSmall: { fontSize: 13 },
  bubbleSmall: { maxWidth: '65%', paddingVertical: 6, paddingHorizontal: spacing.md, borderRadius: 12 },
  bubbleTextSmall: { fontSize: 13, lineHeight: 18 },
  bubbleRowSmall: { marginBottom: 4 },
  dateDividerRowSmall: { marginVertical: 2 },
  windowNoticeSmall: { paddingVertical: 6 },
  composerSmall: { padding: spacing.sm },
  inputSmall: { paddingVertical: spacing.sm, height: 36 },
  sendBtnSmall: { width: 34, height: 34 },
});

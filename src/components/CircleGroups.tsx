import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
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
import { circle } from '../api/endpoints';
import type { CircleGroup, CircleItemType, CircleOverview } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { friendlyError } from '../lib/errors';
import { useBreakpoint } from '../lib/useBreakpoint';
import { colors } from '../theme';
import { Avatar, GREY, Icon, INK, messageStyles, PURPLE, RoundButton } from './CallsMessages';
import { DeleteBar, SelectBox, SelectionHeader, useSelection } from './Selection';
import { ContactsSend } from './ContactsSend';
import { Text, TextInput } from './Text';

const TYPES: { value: CircleItemType; label: string }[] = [
  { value: 'reminder', label: 'Reminder' },
  { value: 'call', label: 'Call' },
  { value: 'event', label: 'Event' },
  { value: 'task', label: 'Task' },
];
const WHEN = [
  { value: 'now', label: 'Now' },
  { value: '15', label: 'In 15 min' },
  { value: '60', label: 'In 1 hour' },
  { value: 'pick', label: 'Pick time' },
] as const;

/** One thing sent to a group from this device. */
interface Sent {
  id: string;
  title: string;
  types: CircleItemType[];
  at: string | null;
  sentAt: string;
  outcome: string;
  failed: boolean;
}
type History = Record<string, Sent[]>;

const pad = (n: number) => String(n).padStart(2, '0');
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short' });
const dayLabel = (iso: string) =>
  new Date(iso).toDateString() === new Date().toDateString() ? `Today, ${shortDate(iso)}` : shortDate(iso);

/** "2026-12-26" and "13:00" in the phone's own time zone, as an ISO instant; null if not a real time. */
function toInstant(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [year, month, day, hour, minute] = [d[1], d[2], d[3], t[1], t[2]].map(Number);
  const at = new Date(year, month - 1, day, hour, minute);
  return at.getMonth() === month - 1 && at.getDate() === day && hour < 24 && minute < 60 ? at.toISOString() : null;
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active }} onPress={onPress} style={[local.chip, active && local.chipActive]}>
      <Text style={[local.chipText, active && local.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

/** The Calls screen's Groups tab, laid out like the text-message screen. */
export function CircleGroups({
  overview,
  onChange,
  openId,
  onOpen,
  header,
  maxWidth,
}: {
  overview: CircleOverview | null;
  onChange: (next: CircleOverview) => void;
  openId: string | null;
  onOpen: (id: string | null) => void;
  /** Anything the screen wants above the title, such as a load error. */
  header: React.ReactNode;
  maxWidth: number;
}) {
  const styles = messageStyles();
  const router = useRouter();
  const { user } = useAuth();
  const compact = useBreakpoint() !== 'phone';
  const [history, setHistory] = useState<History>({});
  const historyKey = `circle.sent.${user?.email ?? ''}`;
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [sendingContacts, setSendingContacts] = useState(false);
  /** The group being made ('new') or edited (its id). */
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(historyKey)
      .then((saved) => saved && setHistory(JSON.parse(saved) as History))
      .catch(() => {});
  }, [historyKey]);

  const groups = overview?.groups ?? [];
  const friends = overview?.friends ?? [];
  const open = groups.find((g) => g.id === openId) ?? null;

  // Long-press picks groups to delete, the same as on the Reminders tab.
  const picks = useSelection({
    ids: groups
      .filter((g) => `${g.name} ${g.members.map((m) => m.name).join(' ')}`.toLowerCase().includes(query.trim().toLowerCase()))
      .map((g) => g.id),
    remove: (id) => circle.deleteGroup(id),
    reload: () => circle.overview().then(onChange),
    onError: setError,
  });
  const press = (id: string) => (picks.active ? picks.toggle(id) : onOpen(id));
  function startPicking(id: string) {
    setEditing(null);
    setError(null);
    picks.start(id);
  }

  // Android's back button leaves the selection, not the screen.
  const cancelPicking = useRef(picks.cancel);
  cancelPicking.current = picks.cancel;
  useEffect(() => {
    if (!picks.active) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      cancelPicking.current();
      return true;
    });
    return () => back.remove();
  }, [picks.active]);

  useEffect(() => {
    if (!openId) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      onOpen(null);
      return true;
    });
    return () => back.remove();
  }, [openId, onOpen]);

  function record(groupId: string, item: Sent) {
    setHistory((now) => {
      const next = { ...now, [groupId]: [...(now[groupId] ?? []), item].slice(-50) };
      AsyncStorage.setItem(historyKey, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }

  function edit(group: CircleGroup | null) {
    onOpen(null);
    setError(null);
    setEditing(group?.id ?? 'new');
    setName(group?.name ?? '');
    setChosen(group?.members.map((m) => m.userId) ?? []);
  }

  async function save() {
    if (!name.trim() || !chosen.length) return setError('Name the group and choose at least one friend.');
    setBusy(true);
    setError(null);
    try {
      const input = { name: name.trim(), memberIds: chosen };
      onChange(await (editing === 'new' ? circle.createGroup(input) : circle.updateGroup(editing!, input)));
      setEditing(null);
    } catch (err) {
      setError(friendlyError(err, 'Could not save the group.'));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      onChange(await circle.deleteGroup(id));
      onOpen(null);
    } catch (err) {
      setError(friendlyError(err, 'Could not delete the group.'));
    }
  }

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (overview?.groups ?? [])
      .filter((g) => !q || `${g.name} ${g.members.map((m) => m.name).join(' ')}`.toLowerCase().includes(q))
      .map((g) => ({ group: g, last: history[g.id]?.[history[g.id].length - 1] }))
      .sort((a, b) => (b.last?.sentAt ?? '').localeCompare(a.last?.sentAt ?? ''));
  }, [overview, history, query]);

  if (open) {
    return (
      <GroupChat
        key={open.id}
        group={open}
        items={history[open.id] ?? []}
        compact={compact}
        maxWidth={maxWidth}
        error={error}
        onBack={() => onOpen(null)}
        onEdit={() => edit(open)}
        onDelete={() => void remove(open.id)}
        onSent={(item) => record(open.id, item)}
      />
    );
  }

  return (
    <View style={styles.root}>
    {picks.active ? <SelectionHeader selection={picks} /> : null}
    <ScrollView style={styles.root} keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { maxWidth }]}>
      {header}
      <View style={styles.titleRow}>
        <Text style={[styles.title, compact && styles.titleSmall]}>Groups</Text>
        <RoundButton
          icon="search"
          label="Search groups"
          onPress={() => {
            setSearching((v) => !v);
            setQuery('');
          }}
        />
        <RoundButton icon="bell" label="Notifications" onPress={() => router.push('/settings/notifications')} />
      </View>

      {searching ? (
        <TextInput autoFocus value={query} onChangeText={setQuery} placeholder="Search groups" placeholderTextColor={GREY} style={styles.search} />
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.circles}>
        <Pressable accessibilityRole="button" accessibilityLabel="New group" onPress={() => edit(null)} style={[styles.circle, compact && styles.circleSmall]}>
          <View style={[styles.ring, compact && styles.ringSmall, styles.addRing]}>
            <Icon name="plus" size={22} color={PURPLE} />
          </View>
          <Text style={styles.circleName}>New</Text>
        </Pressable>
        {groups.map((g) => (
          <Pressable
            key={g.id}
            accessibilityRole="button"
            onPress={() => press(g.id)}
            onLongPress={() => startPicking(g.id)}
            delayLongPress={350}
            style={[styles.circle, compact && styles.circleSmall, picks.active && !picks.has(g.id) && local.unpicked]}
          >
            <View style={[styles.ring, compact && styles.ringSmall]}>
              <Avatar name={g.name} size={compact ? 42 : 60} />
            </View>
            <Text style={styles.circleName} numberOfLines={1}>
              {g.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {editing !== null ? (
        <View style={local.editor}>
          <TextInput value={name} onChangeText={setName} placeholder="Group name" placeholderTextColor={GREY} style={styles.search} />
          {friends.length ? (
            <View style={local.chips}>
              {friends.map((f) => (
                <Chip
                  key={f.userId}
                  label={f.name}
                  active={chosen.includes(f.userId)}
                  onPress={() => setChosen((now) => (now.includes(f.userId) ? now.filter((id) => id !== f.userId) : [...now, f.userId]))}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.preview}>You can make a group once a friend accepts your request.</Text>
          )}
          <View style={local.chips}>
            <Pressable accessibilityRole="button" onPress={() => void save()} disabled={busy || !friends.length} style={[local.save, (busy || !friends.length) && styles.sendOff]}>
              <Text style={local.saveText}>{busy ? 'Saving' : 'Save group'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => setEditing(null)} style={local.cancel}>
              <Text style={styles.cancel}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <Text style={[styles.heading, compact && styles.headingSmall]}>Chats</Text>
      {!rows.length ? <Text style={styles.preview}>{query ? 'Nothing matches.' : 'No groups yet. Tap New to make one.'}</Text> : null}
      {rows.map(({ group, last }) => (
        <Pressable
          key={group.id}
          accessibilityRole="button"
          onPress={() => press(group.id)}
          onLongPress={() => startPicking(group.id)}
          delayLongPress={350}
          style={[styles.row, compact && styles.rowSmall]}
        >
          {picks.active ? <SelectBox on={picks.has(group.id)} /> : null}
          <Avatar name={group.name} size={compact ? 40 : 56} />
          <View style={styles.grow}>
            <Text style={styles.name} numberOfLines={1}>
              {group.name}
            </Text>
            <Text style={styles.preview} numberOfLines={1}>
              {last?.title ?? (group.members.map((m) => m.name).join(', ') || 'No members')}
            </Text>
          </View>
          <Text style={styles.when}>{last ? shortDate(last.sentAt) : ''}</Text>
        </Pressable>
      ))}

      <Pressable accessibilityRole="button" onPress={() => setSendingContacts(true)} style={[styles.row, compact && styles.rowSmall]}>
        <View style={[local.contactsDot, compact && local.contactsDotSmall]}>
          <Icon name="send" color={PURPLE} />
        </View>
        <View style={styles.grow}>
          <Text style={styles.name}>Send to contacts</Text>
          <Text style={styles.preview}>No app or friend request needed</Text>
        </View>
      </Pressable>
      <ContactsSend visible={sendingContacts} onClose={() => setSendingContacts(false)} />
    </ScrollView>
    {picks.active ? <DeleteBar selection={picks} /> : null}
    </View>
  );
}

function GroupChat({
  group,
  items,
  compact,
  maxWidth,
  error: outerError,
  onBack,
  onEdit,
  onDelete,
  onSent,
}: {
  group: CircleGroup;
  items: Sent[];
  compact: boolean;
  maxWidth: number;
  error: string | null;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onSent: (item: Sent) => void;
}) {
  const styles = messageStyles();
  const insets = useSafeAreaInsets();
  const today = new Date();
  const [title, setTitle] = useState('');
  const [types, setTypes] = useState<CircleItemType[]>(['reminder']);
  const [when, setWhen] = useState<(typeof WHEN)[number]['value']>('15');
  const [date, setDate] = useState(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
  const [time, setTime] = useState('');
  const [includeMe, setIncludeMe] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);

  const toggle = (value: CircleItemType) => setTypes((now) => (now.includes(value) ? now.filter((v) => v !== value) : [...now, value]));

  async function send() {
    const text = title.trim();
    if (!text || sending) return;
    setError(null);
    if (!group.members.length) return setError('This group has no members.');
    if (!types.length) return setError('Choose at least one: reminder, call, event or task.');
    let at: string | null = null;
    if (when === 'pick') {
      at = toInstant(date, time);
      if (!at) return setError('Enter the date as YYYY-MM-DD and the time as HH:mm, like 13:00.');
    } else if (when !== 'now') {
      at = new Date(Date.now() + Number(when) * 60_000).toISOString();
    } else if (types.includes('event')) {
      return setError('An event needs a time. Choose one other than Now.');
    }
    setSending(true);
    try {
      const { results } = await circle.send(group.id, { title: text, types, at, includeMe });
      const failed = results.filter((r) => !r.ok);
      onSent({
        id: `${Date.now()}`,
        title: text,
        types,
        at,
        sentAt: new Date().toISOString(),
        outcome: failed.length
          ? `Sent to ${results.length - failed.length} of ${results.length}. ${failed.map((r) => `${r.name}: ${r.errors.join(', ')}`).join('. ')}`
          : `Sent to all ${results.length}`,
        failed: failed.length > 0,
      });
      setTitle('');
    } catch (err) {
      setError(friendlyError(err, 'Could not send it. Try again.'));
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
        <Avatar name={group.name} size={compact ? 36 : 52} />
        <View style={styles.grow}>
          <Text style={[styles.threadName, compact && styles.threadNameSmall]} numberOfLines={1}>
            {group.name}
          </Text>
          <Text style={styles.when} numberOfLines={1}>
            {group.members.map((m) => m.name).join(', ') || 'No members'}
          </Text>
        </View>
        <RoundButton
          icon="more"
          label="More options"
          onPress={() => {
            setMenu((v) => !v);
            setConfirmDelete(false);
          }}
        />
      </View>
      {menu ? (
        <View style={styles.menu}>
          <Pressable accessibilityRole="button" onPress={onEdit} style={local.menuItem}>
            <Text style={styles.name}>Edit group</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => (confirmDelete ? onDelete() : setConfirmDelete(true))} style={local.menuItem}>
            <Text style={[styles.name, { color: colors.danger }]}>{confirmDelete ? 'Tap again to delete' : 'Delete group'}</Text>
          </Pressable>
        </View>
      ) : null}

      <ScrollView
        ref={scroll}
        style={styles.root}
        contentContainerStyle={[styles.bubbles, compact && styles.bubblesSmall, { maxWidth }]}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {!items.length ? <Text style={[styles.when, local.centred]}>What you send to this group shows here.</Text> : null}
        {items.map((item) => {
          const label = dayLabel(item.sentAt);
          const divider = label !== day;
          day = label;
          return (
            <React.Fragment key={item.id}>
              {divider ? (
                <View style={styles.divider}>
                  <View style={styles.line} />
                  <Text style={styles.when}>{label}</Text>
                  <View style={styles.line} />
                </View>
              ) : null}
              <View style={[styles.bubbleWrap, compact && styles.bubbleWrapSmall, styles.right]}>
                <View style={[styles.bubble, compact && styles.bubbleSmall, styles.mine]}>
                  <Text style={[styles.bubbleText, styles.mineText]} selectable>
                    {item.title}
                  </Text>
                  <Text style={local.tag}>
                    {item.types.map((t) => TYPES.find((x) => x.value === t)?.label).join(', ')}
                    {item.at ? ` for ${shortDate(item.at)}, ${clock(item.at)}` : ''}
                  </Text>
                </View>
                <Text style={[styles.when, item.failed && styles.error]}>
                  {item.outcome}, {clock(item.sentAt)}
                </Text>
              </View>
            </React.Fragment>
          );
        })}
      </ScrollView>

      {error || outerError ? <Text style={[styles.error, styles.sendError]}>{error ?? outerError}</Text> : null}
      <View style={[local.options, { maxWidth }]}>
        <View style={local.chips}>
          {TYPES.map((t) => (
            <Chip key={t.value} label={t.label} active={types.includes(t.value)} onPress={() => toggle(t.value)} />
          ))}
        </View>
        <View style={local.chips}>
          {WHEN.map((w) => (
            <Chip key={w.value} label={w.label} active={when === w.value} onPress={() => setWhen(w.value)} />
          ))}
          <Chip label="Me too" active={includeMe} onPress={() => setIncludeMe((v) => !v)} />
        </View>
        {when === 'pick' ? (
          <View style={local.chips}>
            <TextInput value={date} onChangeText={setDate} placeholder="2026-12-26" placeholderTextColor={GREY} style={local.pick} />
            <TextInput value={time} onChangeText={setTime} placeholder="13:00" placeholderTextColor={GREY} style={local.pick} />
          </View>
        ) : null}
      </View>
      <View style={[styles.composer, compact && styles.composerSmall, { maxWidth }]}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Write a message..."
          placeholderTextColor={GREY}
          style={[styles.input, compact && styles.inputSmall]}
          multiline
          numberOfLines={1}
          maxLength={200}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Send to group"
          onPress={() => void send()}
          disabled={!title.trim() || sending}
          style={[styles.send, compact && styles.sendSmall, !title.trim() && styles.sendOff]}
        >
          {sending ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Icon name="send" color="#FFFFFF" />}
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const local = StyleSheet.create({
  unpicked: { opacity: 0.4 },
  editor: { gap: 4, marginBottom: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, backgroundColor: '#ECEDF3' },
  chipActive: { backgroundColor: PURPLE },
  chipText: { fontSize: 12, color: INK },
  chipTextActive: { color: '#FFFFFF', fontWeight: '600' },
  save: { marginTop: 8, paddingVertical: 10, paddingHorizontal: 18, borderRadius: 20, backgroundColor: PURPLE },
  saveText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  cancel: { marginTop: 8, paddingHorizontal: 8 },
  contactsDot: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#F1F0FC', alignItems: 'center', justifyContent: 'center' },
  contactsDotSmall: { width: 40, height: 40, borderRadius: 20 },
  menuItem: { paddingVertical: 8 },
  centred: { textAlign: 'center' },
  tag: { fontSize: 11, color: '#E4E3FB', marginTop: 4 },
  options: { width: '100%', alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, gap: 8 },
  pick: { flex: 1, minWidth: 0, borderRadius: 16, backgroundColor: '#ECEDF3', paddingHorizontal: 14, paddingVertical: 8, color: INK },
});

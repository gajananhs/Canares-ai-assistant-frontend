import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle as Dot, Path } from 'react-native-svg';
import { useFocusEffect, useRouter } from 'expo-router';
import { broadcasts, circle } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import type { CircleGroup, CircleItemType, CircleOverview } from '../../src/api/types';
import { ContactsSend } from '../../src/components/ContactsSend';
import { Text, TextInput } from '../../src/components/Text';
import { Body, Button, Card, ErrorNote, Field, H2, Loading } from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type } from '../../src/theme';

const ITEM_TYPES: { value: CircleItemType; label: string }[] = [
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
type When = (typeof WHEN)[number]['value'];

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-26" and "13:00" in the phone's own time zone, as an ISO instant; null if not a real time. */
function toInstant(date: string, time: string): string | null {
  const d = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(date.trim());
  const t = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!d || !t) return null;
  const [year, month, day, hour, minute] = [d[1], d[2], d[3], t[1], t[2]].map(Number);
  const at = new Date(year, month - 1, day, hour, minute);
  const real = at.getMonth() === month - 1 && at.getDate() === day && hour < 24 && minute < 60;
  return real ? at.toISOString() : null;
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

/** Writes one item for every member of a group. */
function SendForm({ group, onClose }: { group: CircleGroup; onClose: () => void }) {
  const today = new Date();
  const [title, setTitle] = useState('');
  const [types, setTypes] = useState<CircleItemType[]>(['reminder']);
  const [when, setWhen] = useState<When>('15');
  const [date, setDate] = useState(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
  const [time, setTime] = useState('');
  const [includeMe, setIncludeMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);

  const toggle = (value: CircleItemType) =>
    setTypes((now) => (now.includes(value) ? now.filter((v) => v !== value) : [...now, value]));

  async function send() {
    setError(null);
    setOutcome(null);
    if (!title.trim()) return setError('Write what it is about.');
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
    setBusy(true);
    try {
      const { results } = await circle.send(group.id, { title: title.trim(), types, at, includeMe });
      const failed = results.filter((r) => !r.ok);
      setOutcome(
        failed.length
          ? `Sent to ${results.length - failed.length} of ${results.length}. ${failed.map((r) => `${r.name}: ${r.errors.join(', ')}`).join('. ')}`
          : `Sent to all ${results.length}.`
      );
      if (!failed.length) setTitle('');
    } catch (err) {
      setError(friendlyError(err, 'Could not send it. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Field label="What is it about?" value={title} onChangeText={setTitle} placeholder="Review meeting, 1st floor" />
      <View style={styles.chips}>
        {ITEM_TYPES.map((t) => (
          <Chip key={t.value} label={t.label} active={types.includes(t.value)} onPress={() => toggle(t.value)} />
        ))}
      </View>
      <View style={styles.chips}>
        {WHEN.map((w) => (
          <Chip key={w.value} label={w.label} active={when === w.value} onPress={() => setWhen(w.value)} />
        ))}
      </View>
      {when === 'pick' ? (
        <View style={styles.row}>
          <View style={styles.grow}>
            <Field label="Date" value={date} onChangeText={setDate} placeholder="2026-12-26" />
          </View>
          <View style={styles.grow}>
            <Field label="Time (24-hour)" value={time} onChangeText={setTime} placeholder="13:00" />
          </View>
        </View>
      ) : null}
      <View style={styles.chips}>
        <Chip label="Send to me too" active={includeMe} onPress={() => setIncludeMe((v) => !v)} />
      </View>
      {types.includes('call') ? <Body muted>Each member is phoned at that time and hears the message.</Body> : null}
      <ErrorNote message={error} />
      {outcome ? <Body>{outcome}</Body> : null}
      <View style={styles.row}>
        <Button title="Send to group" size="small" loading={busy} onPress={() => void send()} />
        <Button title="Close" variant="ghost" size="small" onPress={onClose} />
      </View>
    </View>
  );
}

type Tab = 'suggestion' | 'connection' | 'groups';

const TEAL = '#1F9E90';
const TINT = '#CFE5E2';
const AVATARS = ['#1F9E90', '#5B7DB1', '#C0604D', '#8A6BBF', '#B98A2E', '#4F8A5B'];
/** Rows shown before "See all", and the most suggestions drawn at once. */
const FEW_INVITES = 2;
const FEW_FRIENDS = 6;
const SUGGESTIONS = 40;

/** Two ways of writing one Indian mobile number compare equal. */
const lastTen = (n: string | null) => (n ?? '').replace(/\D/g, '').slice(-10);

type IconName = 'search' | 'close' | 'check' | 'add';
function Icon({ name, size = 16, color = colors.textMuted }: { name: IconName; size?: number; color?: string }) {
  const line = { stroke: color, strokeWidth: 2, fill: 'none', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {name === 'search' ? (
        <>
          <Dot cx={11} cy={11} r={7} {...line} />
          <Path d="M20 20l-4-4" {...line} />
        </>
      ) : null}
      {name === 'close' ? <Path d="M6 6l12 12M18 6L6 18" {...line} /> : null}
      {name === 'check' ? <Path d="M4 12l5 5L20 6" {...line} /> : null}
      {name === 'add' ? (
        <>
          <Dot cx={10} cy={8} r={4} {...line} />
          <Path d="M3 20c0-4 3-6 7-6 1.5 0 3 .3 4 1M18 14v6M15 17h6" {...line} />
        </>
      ) : null}
    </Svg>
  );
}

function Person({ name, detail, children, onPress }: { name: string; detail: string; children?: React.ReactNode; onPress?: () => void }) {
  const color = AVATARS[[...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % AVATARS.length];
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <View style={styles.person}>
      <Pressable style={styles.who} onPress={onPress} disabled={!onPress}>
        <View style={[styles.avatar, { backgroundColor: color }]}>
          <Text style={styles.avatarText}>{initials || '#'}</Text>
        </View>
        <View style={styles.grow}>
          <Text style={styles.name} numberOfLines={1}>{name}</Text>
          <Text style={styles.meta} numberOfLines={1}>{detail}</Text>
        </View>
      </Pressable>
      {children}
    </View>
  );
}

function SectionHead({ title, count, all, onToggle }: { title: string; count: number; all?: boolean; onToggle?: () => void }) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>
        {title} ({count})
      </Text>
      {onToggle ? (
        <Pressable accessibilityRole="button" onPress={onToggle} hitSlop={8}>
          <Text style={styles.seeAll}>{all ? 'See less' : 'See all'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function Circle() {
  const router = useRouter();
  const contentWidth = useContentWidth();
  const { user } = useAuth();
  const data = useApi<CircleOverview>(() => circle.overview(), []);
  const contacts = useApi(() => broadcasts.contacts(), []);
  const overview = data.data;
  const reload = data.reload;
  const reloadContacts = contacts.reload;

  const [tab, setTab] = useState<Tab>('suggestion');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The button that has been pressed once and needs a second press. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  /** The group being made ('new') or edited (its id). */
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [allInvites, setAllInvites] = useState(false);
  const [allFriends, setAllFriends] = useState(false);
  const [openFriend, setOpenFriend] = useState<string | null>(null);
  /** Suggestions dismissed on this device. */
  const [hidden, setHidden] = useState<string[]>([]);
  const hiddenKey = `circle.hidden.${user?.email ?? ''}`;

  useEffect(() => {
    AsyncStorage.getItem(hiddenKey)
      .then((saved) => setHidden(saved ? (JSON.parse(saved) as string[]) : []))
      .catch(() => {});
  }, [hiddenKey]);

  function hide(number: string) {
    const next = [...hidden, number];
    setHidden(next);
    AsyncStorage.setItem(hiddenKey, JSON.stringify(next)).catch(() => {});
  }

  useFocusEffect(
    useCallback(() => {
      void reload({ silent: true });
      void reloadContacts({ silent: true });
    }, [reload, reloadContacts])
  );

  async function run(key: string, action: () => Promise<CircleOverview>): Promise<boolean> {
    setError(null);
    setConfirming(null);
    setBusy(key);
    try {
      data.setData(await action());
      return true;
    } catch (err) {
      setError(friendlyError(err, 'That did not work. Try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  }

  function edit(group: CircleGroup | null) {
    setEditing(group?.id ?? 'new');
    setName(group?.name ?? '');
    setChosen(group?.members.map((m) => m.userId) ?? []);
    setSendingTo(null);
  }

  async function saveGroup() {
    if (!name.trim() || !chosen.length) return setError('Name the group and choose at least one friend.');
    const input = { name: name.trim(), memberIds: chosen };
    if (await run('group', () => (editing === 'new' ? circle.createGroup(input) : circle.updateGroup(editing!, input)))) {
      setEditing(null);
    }
  }

  /** First press asks, second press does it. */
  const twoStep = (key: string, label: string, ask: string, action: () => Promise<CircleOverview>) => (
    <Button
      title={confirming === key ? ask : label}
      variant="link"
      loading={busy === key}
      onPress={() => (confirming === key ? void run(key, action) : setConfirming(key))}
    />
  );

  if (data.loading && !overview) return <Loading />;

  const q = search.trim().toLowerCase();
  const digits = /^[+\d\s()-]+$/.test(q) ? q.replace(/\D/g, '') : '';
  const matches = (who: string, number: string | null) =>
    !q || who.toLowerCase().includes(q) || (digits.length > 0 && (number ?? '').replace(/\D/g, '').includes(digits));

  const friends = (overview?.friends ?? []).filter((f) => matches(f.name, f.phoneNumber));
  const incoming = (overview?.incoming ?? []).filter((r) => matches(r.name, r.phoneNumber));
  const outgoing = (overview?.outgoing ?? []).filter((o) => matches(o.phoneNumber, o.phoneNumber));
  const friendNumbers = new Set((overview?.friends ?? []).map((f) => lastTen(f.phoneNumber)));
  const askedNumbers = new Set((overview?.outgoing ?? []).map((o) => lastTen(o.phoneNumber)));
  const suggestions = (contacts.data ?? []).filter(
    (c) => !friendNumbers.has(lastTen(c.phoneNumber)) && (q ? true : !hidden.includes(lastTen(c.phoneNumber))) && matches(c.name, c.phoneNumber)
  );
  /** A typed number that is in no contact can still be asked. */
  const typed = digits.length >= 10 && !suggestions.length && !friendNumbers.has(lastTen(digits)) ? search.trim() : null;

  const addButton = (number: string) =>
    askedNumbers.has(lastTen(number)) ? (
      <Text style={styles.sent}>Sent</Text>
    ) : (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${number}`}
        disabled={!overview?.phoneVerified || busy !== null}
        onPress={() => void run(number, () => circle.request(number))}
        style={({ pressed }) => [styles.add, (pressed || !overview?.phoneVerified || busy === number) && styles.dim]}
      >
        <Icon name="add" size={15} />
        <Text style={styles.addText}>{busy === number ? 'Adding' : 'Add'}</Text>
      </Pressable>
    );

  const segment = (value: Tab, label: string) => (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: tab === value }}
      onPress={() => setTab(value)}
      style={[styles.segment, tab === value && styles.segmentActive]}
    >
      <Text style={[styles.segmentText, tab === value && styles.segmentTextActive]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  return (
    <ScrollView
      style={styles.root}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}
    >
      <View style={styles.search}>
        <Icon name="search" />
        <TextInput
          style={styles.searchInput}
          value={search}
          onChangeText={setSearch}
          placeholder="Find Friends"
          placeholderTextColor={colors.textMuted}
          accessibilityLabel="Find friends by name or number"
        />
        {search ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setSearch('')} style={styles.clear}>
            <Icon name="close" size={14} />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.segments}>
        {segment('suggestion', 'Suggestion')}
        {segment('connection', overview?.incoming.length ? `Your Connection (${overview.incoming.length})` : 'Your Connection')}
        {segment('groups', 'Groups')}
      </View>

      <ErrorNote message={error ?? data.error ?? contacts.error} />

      {overview && !overview.phoneVerified ? (
        <Card>
          <Body muted>Friends find you by your mobile number. Confirm it to send or receive requests.</Body>
          <Button title="Confirm number" onPress={() => router.push({ pathname: '/verify-phone', params: { from: 'settings' } })} />
        </Card>
      ) : null}

      {tab === 'suggestion' ? (
        <View style={styles.panel}>
          {typed ? (
            <Person name={typed} detail="Not in your contacts">
              {addButton(typed)}
            </Person>
          ) : null}
          {suggestions.slice(0, SUGGESTIONS).map((c) => (
            <Person key={c.id} name={c.name} detail={c.phoneNumber}>
              {addButton(c.phoneNumber)}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Hide ${c.name}`}
                onPress={() => hide(lastTen(c.phoneNumber))}
                hitSlop={8}
                style={styles.dismiss}
              >
                <Icon name="close" size={14} />
              </Pressable>
            </Person>
          ))}
          {!suggestions.length && !typed ? (
            <Text style={styles.empty}>
              {contacts.loading
                ? 'Loading contacts'
                : q
                  ? 'No contact matches. Type a full mobile number to add it.'
                  : 'No suggestions. Type a mobile number above to add a friend.'}
            </Text>
          ) : null}
          {suggestions.length > SUGGESTIONS ? <Text style={styles.empty}>Search to see more contacts.</Text> : null}
        </View>
      ) : null}

      {tab === 'connection' ? (
        <>
          <View style={styles.panel}>
            <SectionHead
              title="Invitation"
              count={incoming.length}
              all={allInvites}
              onToggle={incoming.length > FEW_INVITES ? () => setAllInvites((v) => !v) : undefined}
            />
            {(allInvites ? incoming : incoming.slice(0, FEW_INVITES)).map((r) => (
              <Person key={r.linkId} name={r.name} detail={r.phoneNumber ?? ''}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Reject ${r.name}`}
                  disabled={busy !== null}
                  onPress={() => void run(r.linkId, () => circle.reject(r.linkId))}
                  style={styles.round}
                >
                  <Icon name="close" color={colors.text} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Accept ${r.name}`}
                  disabled={busy !== null}
                  onPress={() => void run(r.linkId, () => circle.accept(r.linkId))}
                  style={[styles.round, styles.accept, busy === r.linkId && styles.dim]}
                >
                  <Icon name="check" color={TEAL} />
                </Pressable>
              </Person>
            ))}
            {!incoming.length ? <Text style={styles.empty}>No invitations.</Text> : null}
          </View>

          <View style={styles.panel}>
            <SectionHead
              title="Your connection"
              count={friends.length}
              all={allFriends}
              onToggle={friends.length > FEW_FRIENDS ? () => setAllFriends((v) => !v) : undefined}
            />
            {(allFriends || q ? friends : friends.slice(0, FEW_FRIENDS)).map((f) => (
              <Person
                key={f.userId}
                name={f.name}
                detail={f.phoneNumber ?? ''}
                onPress={() => setOpenFriend((now) => (now === f.userId ? null : f.userId))}
              >
                {openFriend === f.userId ? twoStep(f.linkId, 'Remove', 'Tap to remove', () => circle.remove(f.linkId)) : null}
              </Person>
            ))}
            {!friends.length ? <Text style={styles.empty}>No connections yet.</Text> : null}
          </View>

          {outgoing.length ? (
            <View style={styles.panel}>
              <SectionHead title="Requests sent" count={outgoing.length} />
              {outgoing.map((o) => (
                <Person key={o.linkId} name={o.phoneNumber} detail={o.declined ? 'Not accepted' : 'Waiting for a reply'}>
                  {o.declined ? null : twoStep(o.linkId, 'Withdraw', 'Tap to withdraw', () => circle.remove(o.linkId))}
                </Person>
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      {tab === 'groups' ? (
        <>
          <Card>
            <H2>Groups</H2>
            {overview?.groups.length === 0 && editing === null ? (
              <Body muted>Make a group of friends to remind, call or assign all of them at once.</Body>
            ) : null}
            {overview?.groups.map((g) => (
              <View key={g.id} style={styles.group}>
                <Text style={styles.name}>{g.name}</Text>
                <Text style={styles.meta}>{g.members.map((m) => m.name).join(', ') || 'No members'}</Text>
                <View style={styles.row}>
                  <Button
                    title="Send"
                    size="small"
                    disabled={!g.members.length}
                    onPress={() => {
                      setSendingTo(g.id);
                      setEditing(null);
                    }}
                  />
                  <Button title="Edit" variant="link" onPress={() => edit(g)} />
                  {twoStep(g.id, 'Delete', 'Tap to delete', () => circle.deleteGroup(g.id))}
                </View>
                {sendingTo === g.id ? <SendForm group={g} onClose={() => setSendingTo(null)} /> : null}
              </View>
            ))}
            {editing !== null ? (
              <View style={styles.form}>
                <Field label="Group name" value={name} onChangeText={setName} placeholder="Sales team" />
                <View style={styles.chips}>
                  {overview?.friends.map((f) => (
                    <Chip
                      key={f.userId}
                      label={f.name}
                      active={chosen.includes(f.userId)}
                      onPress={() => setChosen((now) => (now.includes(f.userId) ? now.filter((id) => id !== f.userId) : [...now, f.userId]))}
                    />
                  ))}
                </View>
                <View style={styles.row}>
                  <Button title="Save group" size="small" loading={busy === 'group'} onPress={() => void saveGroup()} />
                  <Button title="Cancel" variant="ghost" size="small" onPress={() => setEditing(null)} />
                </View>
              </View>
            ) : (
              <>
                {overview && !overview.friends.length ? (
                  <Body muted>You can make a group once a friend accepts your request.</Body>
                ) : null}
                <Button title="New group" variant="secondary" disabled={!overview?.friends.length} onPress={() => edit(null)} />
              </>
            )}
          </Card>

          <ContactsSend />
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  who: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...type.small, color: '#FFFFFF', fontWeight: '700' },
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.surface },
  searchInput: { flex: 1, minWidth: 0, ...type.body, color: colors.text, paddingVertical: spacing.sm },
  clear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.borderSoft },
  segments: { flexDirection: 'row', padding: 4, borderRadius: 12, borderWidth: 1, borderColor: colors.borderSoft, backgroundColor: colors.surface },
  segment: { flexGrow: 1, alignItems: 'center', paddingVertical: 10, paddingHorizontal: spacing.sm, borderRadius: 9 },
  segmentActive: { backgroundColor: TINT },
  segmentText: { ...type.small, color: colors.textMuted },
  segmentTextActive: { color: colors.text, fontWeight: '700' },
  panel: { backgroundColor: colors.surface, borderRadius: 14, borderWidth: 1, borderColor: colors.borderSoft, ...shadow.soft, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  sectionTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  seeAll: { ...type.small, color: colors.text, fontWeight: '700' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: colors.border },
  addText: { ...type.small, color: colors.text, fontWeight: '600' },
  sent: { ...type.small, color: TEAL, fontWeight: '600', paddingHorizontal: spacing.md },
  dismiss: { padding: 6 },
  round: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.borderSoft },
  accept: { backgroundColor: TINT, borderWidth: 1, borderColor: TEAL },
  dim: { opacity: 0.5 },
  empty: { ...type.small, color: colors.textMuted, paddingVertical: spacing.md },
  content: { padding: spacing.lg, gap: spacing.lg, width: '100%', alignSelf: 'center', paddingBottom: spacing.xl },
  group: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  grow: { flex: 1, minWidth: 0 },
  name: { ...type.body, color: colors.text, fontWeight: '600' },
  meta: { ...type.small, color: colors.textMuted },
  form: { gap: spacing.sm, marginTop: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.blue100, borderColor: colors.blue100 },
  chipText: { ...type.small, color: colors.textMuted },
  chipTextActive: { color: colors.text, fontWeight: '700' },
});

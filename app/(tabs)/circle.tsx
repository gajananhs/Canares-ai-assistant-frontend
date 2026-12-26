import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Svg, { Circle as Dot, Path } from 'react-native-svg';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { broadcasts, circle } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import type { CircleOverview } from '../../src/api/types';
import { CircleGroups } from '../../src/components/CircleGroups';
import { Text, TextInput } from '../../src/components/Text';
import { Body, Button, Card, ErrorNote, Loading } from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type } from '../../src/theme';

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
  const [openGroup, setOpenGroup] = useState<string | null>(null);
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

  // A group's chat brings its own header, so the screen hides its one.
  const navigation = useNavigation();
  const chatOpen = tab === 'groups' && openGroup !== null;
  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: !chatOpen });
  }, [navigation, chatOpen]);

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

  const switcher = (
    <View style={styles.segments}>
      {segment('suggestion', 'Suggestion')}
      {segment('connection', overview?.incoming.length ? `Your Connection (${overview.incoming.length})` : 'Your Connection')}
      {segment('groups', 'Groups')}
    </View>
  );

  if (tab === 'groups') {
    return (
      <View style={styles.root}>
        <CircleGroups
          overview={overview}
          onChange={data.setData}
          openId={openGroup}
          onOpen={setOpenGroup}
          header={<View style={styles.groupsSwitch}>{switcher}</View>}
          maxWidth={contentWidth}
        />
      </View>
    );
  }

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

      {switcher}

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

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  groupsSwitch: { marginBottom: spacing.lg },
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
  grow: { flex: 1, minWidth: 0 },
  name: { ...type.body, color: colors.text, fontWeight: '600' },
  meta: { ...type.small, color: colors.textMuted },
});

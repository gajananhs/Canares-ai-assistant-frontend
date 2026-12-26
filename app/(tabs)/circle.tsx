import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { circle } from '../../src/api/endpoints';
import type { CircleGroup, CircleItemType, CircleOverview } from '../../src/api/types';
import { ContactsSend } from '../../src/components/ContactsSend';
import { Text } from '../../src/components/Text';
import { Body, Button, Card, ErrorNote, Field, H2, Loading } from '../../src/components/ui';
import { friendlyError } from '../../src/lib/errors';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, spacing, type } from '../../src/theme';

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

export default function Circle() {
  const router = useRouter();
  const contentWidth = useContentWidth();
  const data = useApi<CircleOverview>(() => circle.overview(), []);
  const overview = data.data;
  const reload = data.reload;

  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The button that has been pressed once and needs a second press. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  /** The group being made ('new') or edited (its id). */
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      void reload({ silent: true });
    }, [reload])
  );

  async function run(key: string, action: () => Promise<CircleOverview>): Promise<boolean> {
    setError(null);
    setNotice(null);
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

  return (
    <ScrollView
      style={styles.root}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}
    >
      <Text style={styles.pageTitle}>Circle</Text>
      <ErrorNote message={error ?? data.error} />

      {overview && !overview.phoneVerified ? (
        <Card>
          <Body muted>Friends find you by your mobile number. Confirm it to send or receive requests.</Body>
          <Button title="Confirm number" onPress={() => router.push({ pathname: '/verify-phone', params: { from: 'settings' } })} />
        </Card>
      ) : null}

      {overview && overview.incoming.length > 0 ? (
        <Card>
          <H2>Friend requests</H2>
          {overview.incoming.map((r) => (
            <View key={r.linkId} style={styles.person}>
              <View style={styles.grow}>
                <Text style={styles.name}>{r.name}</Text>
                <Text style={styles.meta}>{r.phoneNumber}</Text>
              </View>
              <Button title="Accept" size="small" loading={busy === r.linkId} onPress={() => void run(r.linkId, () => circle.accept(r.linkId))} />
              <Button title="Reject" size="small" variant="secondary" onPress={() => void run(r.linkId, () => circle.reject(r.linkId))} />
            </View>
          ))}
          <Body muted>Once you accept, you can each send the other reminders, calls, events and tasks through groups.</Body>
        </Card>
      ) : null}

      <Card>
        <H2>Add a friend</H2>
        <Field label="Mobile number" value={number} onChangeText={setNumber} keyboardType="phone-pad" placeholder="+91 98765 43210" />
        <Button
          title="Send request"
          loading={busy === 'request'}
          disabled={!overview?.phoneVerified || number.trim().length < 8}
          onPress={() =>
            void run('request', () => circle.request(number.trim())).then((ok) => {
              if (!ok) return;
              setNumber('');
              setNotice('Request sent. They see it in Circle once they sign in to CanaresAI with that number.');
            })
          }
        />
        {notice ? <Body muted>{notice}</Body> : null}
        {overview?.outgoing.map((o) => (
          <View key={o.linkId} style={styles.person}>
            <View style={styles.grow}>
              <Text style={styles.name}>{o.phoneNumber}</Text>
              <Text style={styles.meta}>{o.declined ? 'Not accepted' : 'Waiting for a reply'}</Text>
            </View>
            {o.declined ? null : twoStep(o.linkId, 'Withdraw', 'Tap to withdraw', () => circle.remove(o.linkId))}
          </View>
        ))}
      </Card>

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

      <Card>
        <H2>Friends</H2>
        {overview?.friends.length ? (
          overview.friends.map((f) => (
            <View key={f.userId} style={styles.person}>
              <View style={styles.grow}>
                <Text style={styles.name}>{f.name}</Text>
                <Text style={styles.meta}>{f.phoneNumber}</Text>
              </View>
              {twoStep(f.linkId, 'Remove', 'Tap to remove', () => circle.remove(f.linkId))}
            </View>
          ))
        ) : (
          <Body muted>No friends yet. Send a request above.</Body>
        )}
      </Card>

      <ContactsSend />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, gap: spacing.lg, width: '100%', alignSelf: 'center', paddingBottom: spacing.xl },
  pageTitle: { ...type.title, color: colors.text },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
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

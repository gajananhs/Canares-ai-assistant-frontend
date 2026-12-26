import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { broadcasts } from '../api/endpoints';
import type { Broadcast, BroadcastContact, BroadcastInput } from '../api/types';
import { friendlyError } from '../lib/errors';
import { useApi } from '../lib/useApi';
import { colors, radius, spacing, type } from '../theme';
import { Text } from './Text';
import { Body, Button, Card, ErrorNote, Field, H2 } from './ui';

const KINDS = [
  { value: 'reminder', label: 'Reminder' },
  { value: 'event', label: 'Event' },
  { value: 'task', label: 'Task' },
  { value: 'note', label: 'Note' },
] as const;
const WHO = [
  { value: 'all', label: 'All contacts' },
  { value: 'letters', label: 'By first letter' },
  { value: 'pick', label: 'Choose people' },
] as const;
const WHEN = [
  { value: 'now', label: 'Now' },
  { value: '60', label: 'In 1 hour' },
  { value: 'pick', label: 'Pick time' },
] as const;
/** Rows shown in the people list; searching narrows the rest into view. */
const SHOWN = 30;

const pad = (n: number) => String(n).padStart(2, '0');
const initial = (c: BroadcastContact) => c.name.charAt(0).toUpperCase();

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

function result(b: Broadcast) {
  if (b.status === 'cancelled') return 'Cancelled';
  if (b.status === 'scheduled') return `Waiting until ${new Date(b.scheduledAtUtc).toLocaleString()}`;
  const parts = [
    b.whatsapp && `WhatsApp ${b.whatsapp.sent} sent, ${b.whatsapp.failed} failed`,
    b.call && `Calls ${b.call.sent} placed, ${b.call.failed} failed`,
  ].filter(Boolean);
  return `${b.status === 'sending' ? 'Sending. ' : ''}${parts.join('. ')}`;
}

/** One message to the phone's own contacts, who need no app or friend request. */
export function ContactsSend() {
  const router = useRouter();
  const contacts = useApi(() => broadcasts.contacts(), []);
  const history = useApi(() => broadcasts.list(), []);
  const reloadContacts = contacts.reload;
  const reloadHistory = history.reload;
  useFocusEffect(
    useCallback(() => {
      void reloadContacts({ silent: true });
      void reloadHistory({ silent: true });
    }, [reloadContacts, reloadHistory])
  );

  const today = new Date();
  const [who, setWho] = useState<(typeof WHO)[number]['value']>('letters');
  const [letters, setLetters] = useState<string[]>([]);
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<BroadcastInput['kind']>('reminder');
  const [message, setMessage] = useState('');
  const [via, setVia] = useState<BroadcastInput['via']>(['whatsapp']);
  const [when, setWhen] = useState<(typeof WHEN)[number]['value']>('now');
  const [date, setDate] = useState(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
  const [time, setTime] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const all = useMemo(() => contacts.data ?? [], [contacts.data]);
  const initials = useMemo(() => [...new Set(all.map(initial))].sort(), [all]);
  const chosen =
    who === 'all'
      ? all
      : who === 'letters'
        ? all.filter((c) => letters.includes(initial(c)))
        : all.filter((c) => ids.includes(c.id));
  const matching = all.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()));

  /** Any change to the message or the people withdraws a pending confirmation. */
  const signature = JSON.stringify([who, letters, ids, kind, message, via, when, date, time]);
  const asking = confirming === signature;

  function flip<T>(list: T[], value: T) {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  function review() {
    setError(null);
    if (!chosen.length) return setError('Choose who to send it to.');
    if (!message.trim()) return setError('Write the message.');
    if (!via.length) return setError('Choose WhatsApp, call, or both.');
    if (when === 'pick' && !toInstant(date, time)) return setError('Enter the date as YYYY-MM-DD and the time as HH:mm, like 13:00.');
    setConfirming(signature);
  }

  async function send() {
    const at = when === 'now' ? null : when === 'pick' ? toInstant(date, time) : new Date(Date.now() + 3_600_000).toISOString();
    const to = who === 'all' ? ({ all: true } as const) : who === 'letters' ? { letters } : { ids: chosen.map((c) => c.id) };
    setBusy(true);
    setError(null);
    try {
      await broadcasts.send({ to, kind, message: message.trim(), via, at });
      setMessage('');
      setConfirming(null);
      await reloadHistory({ silent: true });
    } catch (err) {
      setError(friendlyError(err, 'Could not send it. Try again.'));
      setConfirming(null);
    } finally {
      setBusy(false);
    }
  }

  async function cancel(id: string) {
    setError(null);
    try {
      await broadcasts.cancel(id);
    } catch (err) {
      setError(friendlyError(err, 'Could not cancel it.'));
    }
    await reloadHistory({ silent: true });
  }

  return (
    <Card>
      <H2>Send to contacts</H2>
      <Body muted>They get a WhatsApp message or a phone call. No app or friend request needed.</Body>
      <ErrorNote message={contacts.error} />
      {contacts.data && !all.length ? (
        <>
          <Body muted>You have no saved contacts. Import them from your phone in Calls, under Contacts.</Body>
          <Button title="Open Calls" variant="secondary" onPress={() => router.push('/(tabs)/calls' as never)} />
        </>
      ) : null}

      {all.length ? (
        <View style={styles.form}>
          <View style={styles.chips}>
            {WHO.map((w) => (
              <Chip key={w.value} label={w.label} active={who === w.value} onPress={() => setWho(w.value)} />
            ))}
          </View>
          {who === 'letters' ? (
            <View style={styles.chips}>
              {initials.map((l) => (
                <Chip key={l} label={l} active={letters.includes(l)} onPress={() => setLetters(flip(letters, l))} />
              ))}
            </View>
          ) : null}
          {who === 'pick' ? (
            <>
              <Field label="Search contacts" value={search} onChangeText={setSearch} placeholder="Name" />
              <View style={styles.chips}>
                {matching.slice(0, SHOWN).map((c) => (
                  <Chip key={c.id} label={c.name} active={ids.includes(c.id)} onPress={() => setIds(flip(ids, c.id))} />
                ))}
              </View>
              {matching.length > SHOWN ? <Body muted>{`${matching.length - SHOWN} more. Search by name to find them.`}</Body> : null}
            </>
          ) : null}
          <Body muted>{`${chosen.length} of ${all.length} contacts chosen`}</Body>

          <View style={styles.chips}>
            {KINDS.map((k) => (
              <Chip key={k.value} label={k.label} active={kind === k.value} onPress={() => setKind(k.value)} />
            ))}
          </View>
          <Field label="Message" value={message} onChangeText={setMessage} multiline maxLength={500} placeholder="Open day on Monday at 10 am" />
          <View style={styles.chips}>
            <Chip label="WhatsApp" active={via.includes('whatsapp')} onPress={() => setVia(flip(via, 'whatsapp'))} />
            <Chip label="Phone call" active={via.includes('call')} onPress={() => setVia(flip(via, 'call'))} />
          </View>
          <View style={styles.chips}>
            {WHEN.map((w) => (
              <Chip key={w.value} label={w.label} active={when === w.value} onPress={() => setWhen(w.value)} />
            ))}
          </View>
          {when === 'pick' ? (
            <View style={styles.row}>
              <View style={styles.grow}>
                <Field label="Date" value={date} onChangeText={setDate} placeholder="2026-12-28" />
              </View>
              <View style={styles.grow}>
                <Field label="Time (24-hour)" value={time} onChangeText={setTime} placeholder="10:00" />
              </View>
            </View>
          ) : null}
          <ErrorNote message={error} />
          {asking ? (
            <>
              <Text style={styles.strong}>
                {`Send to ${chosen.length} ${chosen.length === 1 ? 'person' : 'people'} by ${via.map((v) => (v === 'call' ? 'phone call' : 'WhatsApp')).join(' and ')}?`}
              </Text>
              <Text style={styles.meta}>{chosen.slice(0, 8).map((c) => c.name).join(', ') + (chosen.length > 8 ? ' and others' : '')}</Text>
              <View style={styles.row}>
                <Button title="Send" size="small" loading={busy} onPress={() => void send()} />
                <Button title="Back" size="small" variant="ghost" onPress={() => setConfirming(null)} />
              </View>
            </>
          ) : (
            <Button title="Review and send" onPress={review} />
          )}
        </View>
      ) : null}

      {history.data?.length ? (
        <View style={styles.form}>
          <View style={styles.row}>
            <Text style={[styles.strong, styles.grow]}>Recent sends</Text>
            <Button title="Refresh" variant="link" onPress={() => void reloadHistory({ silent: true })} />
          </View>
          {history.data.map((b) => (
            <View key={b.id} style={styles.item}>
              <Text style={styles.strong}>{b.message}</Text>
              <Text style={styles.meta}>{`${b.total} contacts. ${result(b)}`}</Text>
              {b.failures.slice(0, 3).map((f) => (
                <Text key={`${f.name}-${f.channel}`} style={styles.meta}>{`${f.name}: ${f.error}`}</Text>
              ))}
              {b.status === 'scheduled' ? <Button title="Cancel" variant="linkDanger" onPress={() => void cancel(b.id)} /> : null}
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.sm, marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
  grow: { flex: 1, minWidth: 0 },
  item: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  strong: { ...type.body, color: colors.text, fontWeight: '600' },
  meta: { ...type.small, color: colors.textMuted },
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

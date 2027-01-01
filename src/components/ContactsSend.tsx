import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { broadcasts } from '../api/endpoints';
import type { Broadcast, BroadcastContact, BroadcastInput } from '../api/types';
import { friendlyError } from '../lib/errors';
import { avatarColorsFor, CONTACT_INDEX_LETTERS, indexLetterFor } from '../lib/contactLook';
import { useApi } from '../lib/useApi';
import { useBreakpoint } from '../lib/useBreakpoint';
import { colors, radius, spacing, type } from '../theme';
import { Text, TextInput } from './Text';
import { Body, Button, ErrorNote, Field } from './ui';
import { CardActions } from './FormCard';
import { GREY, messageStyles, RoundButton } from './CallsMessages';

const KINDS = [
  { value: 'reminder', label: 'Reminder' },
  { value: 'event', label: 'Event' },
  { value: 'task', label: 'Task' },
  { value: 'note', label: 'Note' },
  { value: 'invitation', label: 'Invite' },
] as const;
const WHEN = [
  { value: 'now', label: 'Now' },
  { value: '60', label: 'In 1 hour' },
  { value: 'pick', label: 'Pick time' },
] as const;
/** The most hand-picked people the server takes in one send. */
const MAX_PICKED = 200;
/** Fixed row heights, so the list can jump to a letter without drawing the rows above it. */
const ALL_ROW = 40;
const LETTER_ROW = 30;
const PERSON_ROW = { phone: 69, wide: 47 };

type Row = { key: string; all: true } | { key: string; letter: string } | { key: string; contact: BroadcastContact };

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

/** A tick in a circle, filled once the row or letter is chosen. */
function Tick({ on }: { on: boolean }) {
  return <View style={[styles.tick, on && styles.tickOn]}>{on ? <Text style={styles.tickMark}>✓</Text> : null}</View>;
}

/**
 * One message to the saved contacts, who need no app or friend request: a
 * popup that first picks people from the contact list, then takes the message.
 */
export function ContactsSend({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const compact = useBreakpoint() !== 'phone';
  const contacts = useApi(() => broadcasts.contacts(), []);
  const history = useApi(() => broadcasts.list(), []);
  const reloadContacts = contacts.reload;
  const reloadHistory = history.reload;
  useEffect(() => {
    if (!visible) return;
    void reloadContacts({ silent: true });
    void reloadHistory({ silent: true });
  }, [visible, reloadContacts, reloadHistory]);

  const today = new Date();
  const [step, setStep] = useState<'pick' | 'write'>('pick');
  const [tab, setTab] = useState<'contacts' | 'recent'>('contacts');
  const [ids, setIds] = useState<string[]>([]);
  // Choosing several starts with a long press; until then a tap writes to one person.
  const [multi, setMulti] = useState(false);
  const [search, setSearch] = useState('');
  const [searching, setSearching] = useState(false);
  const [kind, setKind] = useState<BroadcastInput['kind']>('reminder');
  const [message, setMessage] = useState('');
  const [via, setVia] = useState<BroadcastInput['via']>(['whatsapp']);
  const [when, setWhen] = useState<(typeof WHEN)[number]['value']>('now');
  const [date, setDate] = useState(`${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`);
  const [time, setTime] = useState('');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scroll = useRef<React.ComponentRef<typeof FlatList<Row>>>(null);
  // The card opens first; its list is drawn once it is on screen.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!visible) return setReady(false);
    const timer = setTimeout(() => setReady(true), 300);
    return () => clearTimeout(timer);
  }, [visible]);

  const all = useMemo(
    () =>
      [...(contacts.data ?? [])].sort((a, b) => {
        const x = indexLetterFor(a.name);
        const y = indexLetterFor(b.name);
        if (x !== y) return x === '#' ? 1 : y === '#' ? -1 : x.localeCompare(y);
        return a.name.localeCompare(b.name);
      }),
    [contacts.data]
  );
  const shown = useMemo(() => all.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase())), [all, search]);
  const picked = useMemo(() => new Set(ids), [ids]);
  const chosen = useMemo(() => all.filter((c) => picked.has(c.id)), [all, picked]);
  const everyone = all.length > 0 && chosen.length === all.length;
  const selecting = multi && chosen.length > 0;
  const groups = useMemo(() => {
    const byLetter = new Map<string, BroadcastContact[]>();
    for (const c of all) {
      const letter = indexLetterFor(c.name);
      const group = byLetter.get(letter);
      if (group) group.push(c);
      else byLetter.set(letter, [c]);
    }
    return byLetter;
  }, [all]);
  const rowHeight = compact ? PERSON_ROW.wide : PERSON_ROW.phone;
  const { rows, offsets, letterAt } = useMemo(() => {
    const rows: Row[] = [];
    const offsets: number[] = [];
    const letterAt: Record<string, number> = {};
    let y = 0;
    const add = (row: Row, height: number) => {
      rows.push(row);
      offsets.push(y);
      y += height;
    };
    if (all.length && !search.trim()) add({ key: 'all', all: true }, ALL_ROW);
    let last = '';
    for (const c of shown) {
      const letter = indexLetterFor(c.name);
      if (letter !== last) {
        letterAt[letter] = rows.length;
        add({ key: `letter-${letter}`, letter }, LETTER_ROW);
        last = letter;
      }
      add({ key: c.id, contact: c }, rowHeight);
    }
    return { rows, offsets, letterAt };
  }, [all.length, shown, search, rowHeight]);

  function renderRow({ item }: { item: Row }) {
    if ('all' in item) {
      return (
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: everyone }} onPress={() => flipMany(all)} style={styles.allRow}>
          <Text style={[styles.name, styles.grow]}>All contacts</Text>
          {selecting ? <Tick on={everyone} /> : null}
        </Pressable>
      );
    }
    if ('letter' in item) {
      const group = groups.get(item.letter) ?? [];
      return (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Choose everyone under ${item.letter}`}
          onPress={() => flipMany(group)}
          style={styles.letterRow}
        >
          <Text style={[styles.letter, styles.grow]}>{item.letter}</Text>
          <Text style={styles.letterAction}>{selecting && group.every((x) => picked.has(x.id)) ? 'Clear' : 'Select all'}</Text>
        </Pressable>
      );
    }
    const c = item.contact;
    const on = picked.has(c.id);
    return (
      <Pressable
        accessibilityRole={selecting ? 'checkbox' : 'button'}
        accessibilityLabel={c.name}
        accessibilityState={selecting ? { checked: on } : undefined}
        onPress={() => (selecting ? setIds((now) => flip(now, c.id)) : writeTo(c.id))}
        onLongPress={() => {
          setMulti(true);
          setIds((now) => (selecting ? [...new Set([...now, c.id])] : [c.id]));
        }}
        style={styles.person}
      >
        <View style={[styles.avatar, compact && styles.avatarSmall, { backgroundColor: avatarColorsFor(c.name).bg }]}>
          <Text style={[styles.initial, compact && styles.initialSmall]}>{initial(c)}</Text>
        </View>
        <View style={[styles.personMain, compact && styles.personMainSmall]}>
          <Text style={[styles.name, compact && styles.nameSmall, styles.grow]} numberOfLines={1}>
            {c.name}
          </Text>
          {selecting ? <Tick on={on} /> : null}
        </View>
      </Pressable>
    );
  }

  /** Any change to the message or the people withdraws a pending confirmation. */
  const signature = JSON.stringify([ids, kind, message, via, when, date, time]);
  const asking = confirming === signature;

  function flip<T>(list: T[], value: T) {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  function writeTo(id: string) {
    setMulti(false);
    setIds([id]);
    setStep('write');
  }

  function back() {
    if (!multi) setIds([]);
    setConfirming(null);
    setStep('pick');
  }

  function flipMany(group: BroadcastContact[]) {
    setMulti(true);
    const wanted = group.map((c) => c.id);
    const on = wanted.every((id) => picked.has(id));
    const set = new Set(wanted);
    setIds((now) => (on ? now.filter((id) => !set.has(id)) : [...new Set([...now, ...wanted])]));
  }

  /** Everyone, or whole letters, can be named as such; otherwise the people are listed. */
  function recipients(): BroadcastInput['to'] | null {
    if (everyone) return { all: true };
    const letters = [...new Set(chosen.map(initial))];
    if (chosen.length > MAX_PICKED) {
      return all.filter((c) => letters.includes(initial(c))).length === chosen.length ? { letters } : null;
    }
    return { ids: chosen.map((c) => c.id) };
  }

  function review() {
    setError(null);
    if (!recipients()) return setError(`Choose up to ${MAX_PICKED} people, whole letters, or everyone.`);
    if (!message.trim()) return setError('Write the message.');
    if (!via.length) return setError('Choose WhatsApp, call, or both.');
    if (when === 'pick' && !toInstant(date, time)) return setError('Enter the date as YYYY-MM-DD and the time as HH:mm, like 13:00.');
    setConfirming(signature);
  }

  async function send() {
    const to = recipients();
    if (!to) return;
    const at = when === 'now' ? null : when === 'pick' ? toInstant(date, time) : new Date(Date.now() + 3_600_000).toISOString();
    setBusy(true);
    setError(null);
    try {
      await broadcasts.send({ to, kind, message: message.trim(), via, at });
      setMessage('');
      setConfirming(null);
      // Back to the first screen, where the send now shows. Clearing the
      // ticks stops the same people being sent it twice.
      setIds([]);
      setMulti(false);
      setSearch('');
      setSearching(false);
      setStep('pick');
      setTab('recent');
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

  const close = () => {
    if (!multi) setIds([]);
    setStep('pick');
    setTab('contacts');
    setSearch('');
    setSearching(false);
    setConfirming(null);
    setError(null);
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={step === 'write' ? back : close}>
      <KeyboardAvoidingView style={[styles.backdrop, compact && styles.backdropWide]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Behind the card rather than around it, so touches inside still scroll. */}
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={close} />
        <View style={[styles.sheet, compact ? styles.sheetWide : { paddingTop: insets.top }]}>
          <View style={styles.head}>
            <View style={styles.headSide}>
              {step === 'write' ? (
                <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} hitSlop={10}>
                  <Feather name="chevron-left" size={28} color={colors.text} />
                </Pressable>
              ) : selecting && tab === 'contacts' ? (
                <Text style={styles.headCount}>{`${chosen.length} chosen`}</Text>
              ) : null}
            </View>
            <Text style={styles.headTitle}>Send to contacts</Text>
            <View style={[styles.headSide, styles.headRight]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={10}>
                <Feather name="x" size={22} color={colors.textMuted} />
              </Pressable>
            </View>
          </View>

          {step === 'pick' ? (
            <View style={[styles.chips, styles.tabs]}>
              <Chip label="Contacts" active={tab === 'contacts'} onPress={() => setTab('contacts')} />
              <Chip label="Recent sends" active={tab === 'recent'} onPress={() => setTab('recent')} />
              {tab === 'contacts' ? (
                <View style={styles.searchButton}>
                  <RoundButton
                    icon="search"
                    label="Search contacts"
                    onPress={() => {
                      setSearching((v) => !v);
                      setSearch('');
                    }}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {step === 'pick' && tab === 'recent' ? (
            <ScrollView contentContainerStyle={[styles.pad, { paddingBottom: spacing.xl + insets.bottom }]}>
              <ErrorNote message={error ?? history.error} />
              <Button title="Refresh" variant="link" onPress={() => void reloadHistory({ silent: true })} />
              {history.data && !history.data.length ? <Body muted>Nothing sent yet.</Body> : null}
              {history.data?.map((b) => (
                <View key={b.id} style={styles.item}>
                  <Text style={styles.strong}>{b.message}</Text>
                  <Text style={styles.meta}>{`${b.total} contacts. ${result(b)}`}</Text>
                  {b.failures.slice(0, 3).map((f) => (
                    <Text key={`${f.name}-${f.channel}`} style={styles.meta}>{`${f.name}: ${f.error}`}</Text>
                  ))}
                  {b.status === 'scheduled' ? <Button title="Cancel" variant="linkDanger" onPress={() => void cancel(b.id)} /> : null}
                </View>
              ))}
            </ScrollView>
          ) : step === 'pick' ? (
            <>
              {searching ? (
                <View style={styles.searchRow}>
                  <TextInput
                    autoFocus
                    accessibilityLabel="Search contacts"
                    value={search}
                    onChangeText={setSearch}
                    placeholder="Search contacts"
                    placeholderTextColor={GREY}
                    style={[messageStyles().search, styles.searchField]}
                  />
                </View>
              ) : null}
              <ErrorNote message={contacts.error} />
              {contacts.data && !all.length ? (
                <View style={styles.pad}>
                  <Body muted>You have no saved contacts. Import them from your phone in Calls, under Contacts.</Body>
                  <Button
                    title="Open Calls"
                    variant="secondary"
                    onPress={() => {
                      close();
                      router.push('/(tabs)/calls' as never);
                    }}
                  />
                </View>
              ) : null}
              <View style={styles.listWrap}>
                {ready && !(contacts.loading && !contacts.data) ? (
                  <FlatList
                    ref={scroll}
                    data={rows}
                    keyExtractor={(row) => row.key}
                    renderItem={renderRow}
                    extraData={picked}
                    getItemLayout={(_, index) => ({
                      length: (offsets[index + 1] ?? offsets[index] + rowHeight) - offsets[index],
                      offset: offsets[index] ?? 0,
                      index,
                    })}
                    initialNumToRender={14}
                    windowSize={9}
                    contentContainerStyle={styles.list}
                    keyboardShouldPersistTaps="handled"
                  />
                ) : (
                  <View style={styles.loading}>
                    <ActivityIndicator color={colors.blue500} />
                    <Body muted>Loading contacts</Body>
                  </View>
                )}
                {ready && !search.trim() && all.length ? (
                  <View style={styles.rail} pointerEvents="box-none">
                    {CONTACT_INDEX_LETTERS.slice(1).map((l) => (
                      <Pressable
                        key={l}
                        accessibilityRole="button"
                        accessibilityLabel={`Jump to ${l}`}
                        disabled={letterAt[l] === undefined}
                        onPress={() => scroll.current?.scrollToIndex({ index: letterAt[l], animated: false })}
                        style={styles.railItem}
                      >
                        <Text style={[styles.railLetter, letterAt[l] === undefined && styles.railMuted]}>{l}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
              <View style={[styles.foot, { paddingBottom: spacing.md + (compact ? 0 : insets.bottom) }]}>
                {selecting ? (
                  <CardActions
                    onCancel={() => {
                      setIds([]);
                      setMulti(false);
                    }}
                    onSubmit={() => setStep('write')}
                    submitLabel={`Send (${chosen.length})`}
                    submitIcon="send"
                  />
                ) : (
                  <Text style={styles.hint}>Tap a contact to write to them. Hold to choose several.</Text>
                )}
              </View>
            </>
          ) : (
            <ScrollView contentContainerStyle={[styles.pad, { paddingBottom: spacing.xl + insets.bottom }]} keyboardShouldPersistTaps="handled">
              <Text style={styles.meta}>{chosen.slice(0, 8).map((c) => c.name).join(', ') + (chosen.length > 8 ? ' and others' : '')}</Text>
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
              <CardActions
                cancelLabel="Back"
                onCancel={() => setConfirming(null)}
                onSubmit={() => void send()}
                submitLabel={busy ? 'Sending…' : 'Send'}
                submitIcon="send"
                disabled={busy}
              />
            </>
          ) : (
            <CardActions onCancel={close} onSubmit={review} submitLabel="Send" submitIcon="send" />
          )}
            </ScrollView>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  backdropWide: { justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(15, 23, 42, 0.45)' },
  sheet: { width: '100%', height: '100%', backgroundColor: colors.page, overflow: 'hidden' },
  sheetWide: { maxWidth: 440, height: '85%', borderRadius: radius.lg },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  headSide: { width: 72 },
  headTitle: { ...type.h2, fontSize: 16, flex: 1, textAlign: 'center' },
  headCount: { ...type.small, color: colors.textMuted },
  headRight: { alignItems: 'flex-end' },
  hint: { ...type.small, color: colors.textMuted, textAlign: 'center' },
  tabs: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, alignItems: 'center' },
  searchButton: { marginLeft: 'auto' },
  searchField: { marginBottom: 0 },
  searchRow: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  pad: { padding: spacing.lg, gap: spacing.sm },
  listWrap: { flex: 1 },
  list: { paddingLeft: spacing.lg, paddingRight: 32, paddingBottom: spacing.lg },
  allRow: { height: ALL_ROW, flexDirection: 'row', alignItems: 'center' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  letterRow: { height: LETTER_ROW, flexDirection: 'row', alignItems: 'flex-end' },
  letter: { fontSize: 14, fontWeight: '500', color: colors.text },
  letterAction: { ...type.small, color: colors.blue500 },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  avatarSmall: { width: 32, height: 32, borderRadius: 16 },
  initial: { fontSize: 21, color: '#FFFFFF' },
  initialSmall: { fontSize: 14 },
  personMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, height: PERSON_ROW.phone, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  personMainSmall: { height: PERSON_ROW.wide },
  name: { fontSize: 18, color: colors.text },
  nameSmall: { fontSize: 14 },
  tick: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  tickOn: { backgroundColor: '#00C013', borderColor: '#00C013' },
  tickMark: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  rail: { position: 'absolute', right: 2, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
  railItem: { paddingHorizontal: 6 },
  railLetter: { fontSize: 11, lineHeight: 14, color: colors.textMuted },
  railMuted: { opacity: 0.6 },
  foot: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.borderSoft },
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

import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useBottomTabBarHeight } from 'expo-router/js-tabs';
import { ApiError } from '../../src/api/client';
import { calls as callsApi, sms as smsApi } from '../../src/api/endpoints';
import { entityId, type Call, type Contact, type SmsMessage } from '../../src/api/types';
import { Body, Button, Card, Dialog, Empty, ErrorNote, Field, H2, IconTile, Label, Loading, Pill } from '../../src/components/ui';
import { checkPermission, needsSettings, openPermissionSettings, requestPermission } from '../../src/lib/permissions';
import { useApi } from '../../src/lib/useApi';
import { useBreakpoint, useContentWidth } from '../../src/lib/useBreakpoint';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

/** Opens the device contact picker (after the usual permission dance) and
 *  returns the phone number the person picked, or null if they cancelled
 *  or the permission wasn't granted. Native-only — expo-contacts has no
 *  meaningful web implementation and 'contacts' is unsupported there. */
async function pickContactNumber(): Promise<string | null> {
  if (Platform.OS === 'web') return null;

  let status = await checkPermission('contacts');
  if (status.status !== 'granted') {
    if (needsSettings(status)) {
      Alert.alert('Contacts access blocked', 'Allow Contacts for Canares AI Assistant in Settings to pick a number.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void openPermissionSettings() },
      ]);
      return null;
    }
    status = await requestPermission('contacts');
    if (status.status !== 'granted') return null;
  }

  const Contacts = await import('expo-contacts');
  const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers] });
  const withNumbers = data.filter((c) => c.phoneNumbers && c.phoneNumbers.length > 0);
  if (withNumbers.length === 0) {
    Alert.alert('No contacts with a phone number', 'Nothing to pick from your address book.');
    return null;
  }

  // expo-contacts has no built-in picker UI on Android, so this offers the
  // first handful via a native alert — fine for an occasional pick; typing
  // the number by hand remains the primary path.
  return new Promise((resolve) => {
    Alert.alert(
      'Pick a contact',
      undefined,
      [
        ...withNumbers.slice(0, 8).map((c) => ({
          text: `${c.name ?? 'Unnamed'} — ${c.phoneNumbers?.[0]?.number ?? ''}`,
          onPress: () => resolve(c.phoneNumbers?.[0]?.number ?? null),
        })),
        { text: 'Cancel', style: 'cancel' as const, onPress: () => resolve(null) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });
}

/** Standard phone-keypad layout — digit plus the letters printed under it on
 *  a physical dial pad. '0' carries '+' since long-pressing it is how every
 *  phone app inserts the international prefix. */
const DIAL_KEYS: { digit: string; letters?: string }[] = [
  { digit: '1' }, { digit: '2', letters: 'ABC' }, { digit: '3', letters: 'DEF' },
  { digit: '4', letters: 'GHI' }, { digit: '5', letters: 'JKL' }, { digit: '6', letters: 'MNO' },
  { digit: '7', letters: 'PQRS' }, { digit: '8', letters: 'TUV' }, { digit: '9', letters: 'WXYZ' },
  { digit: '*' }, { digit: '0', letters: '+' }, { digit: '#' },
];

/** Tactile numeric keypad for the Calls tab. Taps append to the dialled
 *  number; long-pressing 0 inserts '+'. Native only — a touch keypad has no
 *  purpose on web, where the Field above is typed into directly. */
function Dialpad({ onKeyPress }: { onKeyPress: (key: string) => void }) {
  return (
    <View style={dialpadStyles.grid}>
      {DIAL_KEYS.map(({ digit, letters }) => (
        <Pressable
          key={digit}
          accessibilityRole="button"
          accessibilityLabel={`Dial ${digit}`}
          onPress={() => onKeyPress(digit)}
          onLongPress={() => {
            if (digit === '0') onKeyPress('+');
          }}
          style={({ pressed }) => [dialpadStyles.key, pressed && dialpadStyles.keyPressed]}
        >
          <Text style={dialpadStyles.keyDigit}>{digit}</Text>
          {letters ? <Text style={dialpadStyles.keyLetters}>{letters}</Text> : <View style={dialpadStyles.keyLettersGap} />}
        </Pressable>
      ))}
    </View>
  );
}

const dialpadStyles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: spacing.md },
  key: {
    width: '31%',
    aspectRatio: 1.6,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  keyPressed: { backgroundColor: colors.blue100 },
  keyDigit: { ...type.h2, color: colors.text },
  keyLetters: { ...type.small, color: colors.textMuted, letterSpacing: 1, marginTop: 1 },
  keyLettersGap: { height: 14 },
});

export default function Calls() {
  const contentWidth = useContentWidth();
  // Phone stays single column (each card full-width, as before); tablet and
  // up pairs them up two-across — there's enough room once the content
  // column itself is allowed to widen past 720 (see useContentWidth).
  const twoCol = useBreakpoint() !== 'phone';
  const data = useApi(
    async () => {
      const [callsRes, contactsRes, smsRes] = await Promise.allSettled([
        callsApi.list(),
        callsApi.contacts(),
        smsApi.list(),
      ]);
      return {
        calls: callsRes.status === 'fulfilled' ? callsRes.value : [],
        contacts: contactsRes.status === 'fulfilled' ? contactsRes.value : [],
        sms: smsRes.status === 'fulfilled' ? smsRes.value : [],
      };
    },
    []
  );

  const [simOpen, setSimOpen] = useState(false);
  const [callerNumber, setCallerNumber] = useState('');
  const [utterance, setUtterance] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simError, setSimError] = useState<string | null>(null);
  const [simResult, setSimResult] = useState<string | null>(null);
  const tabBarHeight = useBottomTabBarHeight();

  const [dialNumber, setDialNumber] = useState('');
  const [placingCall, setPlacingCall] = useState<string | null>(null); // number currently being dialled, or null
  const [callError, setCallError] = useState<string | null>(null);

  /** Places a real outbound call via Twilio. The callee hears the same AI
   *  assistant an inbound caller would. */
  async function placeCall(to: string, contactId?: string) {
    setCallError(null);
    if (!contactId && to.trim().length < 5) {
      setCallError('Enter a number to call (e.g. +919876543210).');
      return;
    }
    setPlacingCall(to);
    try {
      await callsApi.placeCall(contactId ? { contactId } : { phoneNumber: to.trim() });
      if (!contactId) setDialNumber('');
      await data.reload({ silent: true });
    } catch (err) {
      setCallError(err instanceof ApiError ? err.message : 'Could not place the call.');
    } finally {
      setPlacingCall(null);
    }
  }

  async function pickAndFillDialNumber() {
    const number = await pickContactNumber();
    if (number) setDialNumber(number);
  }

  function pressDialKey(key: string) {
    setCallError(null);
    setDialNumber((current) => current + key);
  }

  function backspaceDialNumber() {
    setCallError(null);
    setDialNumber((current) => current.slice(0, -1));
  }

  const [smsOpen, setSmsOpen] = useState(false);
  const [smsTo, setSmsTo] = useState('');
  const [smsBody, setSmsBody] = useState('');
  const [sendingSms, setSendingSms] = useState(false);
  const [smsError, setSmsError] = useState<string | null>(null);

  async function sendSms() {
    setSmsError(null);
    if (smsTo.trim().length < 5) {
      setSmsError('Enter a number to text (e.g. +919876543210).');
      return;
    }
    if (smsBody.trim().length < 1) {
      setSmsError('Enter a message.');
      return;
    }
    setSendingSms(true);
    try {
      await smsApi.send({ to: smsTo.trim(), body: smsBody.trim() });
      setSmsBody('');
      await data.reload({ silent: true });
    } catch (err) {
      setSmsError(err instanceof ApiError ? err.message : 'Could not send the text.');
    } finally {
      setSendingSms(false);
    }
  }

  /** Exercises the AI call assistant without wiring up telephony. */
  async function simulate() {
    setSimError(null);
    setSimResult(null);
    if (callerNumber.trim().length < 5) {
      setSimError('Enter the caller number (e.g. +919876543210).');
      return;
    }
    if (utterance.trim().length < 3) {
      setSimError('Enter what the caller says.');
      return;
    }
    setSimulating(true);
    try {
      const call = await callsApi.simulate({
        callerNumber: callerNumber.trim(),
        utterance: utterance.trim(),
      });
      setSimResult(call.summary ?? 'Call handled. Pull down to refresh the log.');
      setUtterance('');
      await data.reload({ silent: true });
    } catch (err) {
      setSimError(err instanceof ApiError ? err.message : 'Simulation failed.');
    } finally {
      setSimulating(false);
    }
  }

  if (data.loading) return <Loading label="Loading calls…" />;

  const callLog: Call[] = data.data?.calls ?? [];
  const contacts: Contact[] = data.data?.contacts ?? [];
  const smsMessages: SmsMessage[] = data.data?.sms ?? [];

  function closeSim() {
    setSimOpen(false);
    setSimError(null);
  }

  function closeSms() {
    setSmsOpen(false);
    setSmsError(null);
  }

  return (
    <View style={styles.root}>
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.content, { maxWidth: contentWidth, paddingBottom: tabBarHeight + 88 }]}
      refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
    >
      <ErrorNote message={data.error} />

      <View style={twoCol ? styles.cardGrid : undefined}>
      <Card style={twoCol ? styles.gridCard : undefined}>
        <H2>Place a call</H2>
        <Body muted>Calls a real number through your Twilio line — the person hears the AI assistant.</Body>
        <View style={{ height: spacing.md }} />
        <ErrorNote message={callError} />
        <Label>Phone number</Label>
        <View style={styles.phoneRow}>
          <TextInput
            value={dialNumber}
            onChangeText={setDialNumber}
            placeholder="+919876543210"
            placeholderTextColor={colors.textMuted}
            keyboardType="phone-pad"
            inputMode="tel"
            style={styles.phoneInput}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Call now"
            disabled={!dialNumber.trim() || (placingCall === dialNumber && dialNumber.length > 0)}
            onPress={() => void placeCall(dialNumber)}
            style={({ pressed }) => [
              styles.callButton,
              !dialNumber.trim() && styles.callButtonDisabled,
              pressed && dialNumber.trim() && styles.callButtonPressed,
            ]}
          >
            {placingCall === dialNumber && dialNumber.length > 0 ? (
              <ActivityIndicator size="small" color={colors.textOnDark} />
            ) : (
              <Text style={styles.callButtonIcon}>☎</Text>
            )}
          </Pressable>
        </View>
        <View style={styles.dialRow}>
          {Platform.OS !== 'web' && (
            <Button title="Pick from contacts" variant="secondary" size="small" onPress={() => void pickAndFillDialNumber()} />
          )}
          {dialNumber.length > 0 && (
            <Button title="⌫" variant="ghost" size="small" onPress={backspaceDialNumber} />
          )}
        </View>
        {Platform.OS !== 'web' && <Dialpad onKeyPress={pressDialKey} />}
      </Card>

      <Card style={twoCol ? styles.gridCard : undefined}>
        <H2>Try the call assistant</H2>
        <Body muted>Type what a caller would say and the backend handles it as a real call — tap the + button below.</Body>
      </Card>

      <Card style={twoCol ? styles.gridCard : undefined}>
        <H2>Call log</H2>
        {callLog.length === 0 ? (
          <Empty title="No calls yet" hint="Run a simulation above to see one here." />
        ) : (
          callLog.map((call, i) => (
            <View key={entityId(call) || String(i)} style={styles.row}>
              <IconTile icon="📞" />
              <View style={styles.rowMain}>
                <Text style={styles.rowTitle}>{call.callerNumber}</Text>
                <Text style={styles.rowMeta}>
                  {call.createdAt ? new Date(call.createdAt).toLocaleString() : '—'}
                  {typeof call.durationSeconds === 'number' ? ` · ${call.durationSeconds}s` : ''}
                </Text>
                {call.summary ? <Text style={styles.rowBody}>{call.summary}</Text> : null}
              </View>
              {call.status ? <Pill text={call.status} /> : null}
            </View>
          ))
        )}
      </Card>

      <Card style={twoCol ? styles.gridCard : undefined}>
        <H2>Text message</H2>
        <Body muted>Sends a plain SMS through your Twilio line — tap the ✉ button below for a new text.</Body>
        {smsMessages.length > 0 && (
          <View style={styles.smsList}>
            {smsMessages.map((msg, i) => (
              <View key={entityId(msg) || String(i)} style={styles.row}>
                <IconTile icon={msg.direction === 'inbound' ? '📥' : '📤'} />
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{msg.direction === 'inbound' ? msg.fromNumber : msg.toNumber}</Text>
                  {msg.createdAt ? <Text style={styles.rowMeta}>{new Date(msg.createdAt).toLocaleString()}</Text> : null}
                  <Text style={styles.rowBody}>{msg.body}</Text>
                </View>
                {msg.status ? <Pill text={msg.status} /> : null}
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card style={twoCol ? styles.gridCard : undefined}>
        <H2>Contacts</H2>
        {contacts.length === 0 ? (
          <Body muted>No VIP contacts configured.</Body>
        ) : (
          contacts.map((contact, i) => {
            const id = entityId(contact) || String(i);
            return (
              <View key={id} style={styles.row}>
                <IconTile icon="👤" />
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle}>{contact.name}</Text>
                  <Text style={styles.rowMeta}>{contact.phoneNumber}</Text>
                </View>
                <View style={styles.contactRowActions}>
                  <Pill text={contact.vipRouting} />
                  <Button
                    title="Call"
                    variant="secondary"
                    size="small"
                    loading={placingCall === contact.phoneNumber}
                    onPress={() => void placeCall(contact.phoneNumber, id)}
                  />
                </View>
              </View>
            );
          })
        )}
      </Card>
      </View>
    </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="New text message"
        onPress={() => setSmsOpen(true)}
        style={({ pressed }) => [
          styles.fab,
          { bottom: tabBarHeight + spacing.lg + 56 + spacing.md },
          pressed && styles.fabPressed,
        ]}
      >
        <Text style={styles.fabIcon}>✉</Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Try the call assistant"
        onPress={() => setSimOpen(true)}
        style={({ pressed }) => [styles.fab, { bottom: tabBarHeight + spacing.lg }, pressed && styles.fabPressed]}
      >
        <Text style={styles.fabIcon}>+</Text>
      </Pressable>

      <Dialog
        visible={smsOpen}
        onClose={closeSms}
        title="New text message"
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={closeSms} />
            <Button title={sendingSms ? 'Sending…' : 'Send text'} size="small" onPress={() => void sendSms()} disabled={sendingSms} />
          </>
        }
      >
        <ErrorNote message={smsError} />
        <Field
          label="Phone number"
          value={smsTo}
          onChangeText={setSmsTo}
          placeholder="+919876543210"
          keyboardType="phone-pad"
          inputMode="tel"
        />
        <Field
          label="Message"
          value={smsBody}
          onChangeText={setSmsBody}
          placeholder="Your order is ready for dispatch."
          multiline
          numberOfLines={3}
          style={styles.multiline}
        />
      </Dialog>

      <Dialog
        visible={simOpen}
        onClose={closeSim}
        title="Try the call assistant"
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={closeSim} />
            <Button title={simulating ? 'Simulating…' : 'Simulate call'} size="small" onPress={simulate} disabled={simulating} />
          </>
        }
      >
        <ErrorNote message={simError} />
        <Field
          label="Caller number"
          value={callerNumber}
          onChangeText={setCallerNumber}
          placeholder="+919876543210"
          keyboardType="phone-pad"
          inputMode="tel"
        />
        <Field
          label="What they say"
          value={utterance}
          onChangeText={setUtterance}
          placeholder="I need a quote for 200 metres of QUICKAIR 40 mm pipe"
          multiline
          numberOfLines={3}
          style={styles.multiline}
        />
        {simResult ? (
          <View style={styles.result}>
            <Text style={styles.resultLabel}>Assistant</Text>
            <Text style={styles.resultText}>{simResult}</Text>
          </View>
        ) : null}
      </Dialog>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, maxWidth: 720, width: '100%', alignSelf: 'center' },
  multiline: { minHeight: 84, textAlignVertical: 'top' },
  // Tablet and up: the five cards pair up two-across instead of stacking
  // full-width. Each Card keeps its own marginBottom for the gap between
  // wrapped rows; space-between supplies the horizontal gutter between
  // columns, so there's no calc()-style width math to keep in sync.
  cardGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  gridCard: { width: '48%' },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  phoneInput: {
    ...edge,
    flex: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    ...type.body,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  /** A round, green call button to the right of the phone input — distinct
   *  from the standing Button component's variants (none of which is
   *  green), since "place a call" is the one action here worth a color
   *  that reads as "go" rather than the system's usual steel-blue accent. */
  callButton: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callButtonPressed: { backgroundColor: colors.successText },
  callButtonDisabled: { backgroundColor: colors.border },
  callButtonIcon: { fontSize: 20, color: colors.textOnDark },
  /** Floating "try the call assistant" action — same round-FAB convention
   *  as Notes' + button and WhatsApp's start-conversation FAB, bottom-right
   *  above the tab bar. */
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
  dialRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  contactRowActions: { alignItems: 'flex-end', gap: spacing.xs },
  smsList: { marginTop: spacing.md },
  result: {
    ...edge,
    marginTop: spacing.md,
    backgroundColor: colors.blue100,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  resultLabel: { ...type.label, color: colors.blue500, textTransform: 'uppercase' },
  resultText: { ...type.body, color: colors.text },
  row: {
    borderBottomWidth: 1, borderBottomColor: colors.borderSoft,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  rowMain: { flex: 1, gap: 2 },
  rowTitle: { ...type.body, color: colors.text, fontWeight: '600' },
  rowMeta: { ...type.small, color: colors.textMuted },
  rowBody: { ...type.small, color: colors.text, marginTop: spacing.xs },
});

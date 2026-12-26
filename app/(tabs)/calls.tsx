import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  type GestureResponderEvent,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import { Text, TextInput } from '../../src/components/Text';
import { useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../src/auth/AuthContext';
import { ApiError } from '../../src/api/client';
import { calls as callsApi, sms as smsApi } from '../../src/api/endpoints';
import { entityId, type Call, type Contact, type SmsMessage } from '../../src/api/types';
import {
  Button,
  Dialog,
  ErrorNote,
  Field,
  Loading,
  MessageIcon,
  Pill,
  PhoneIcon,
  PlusIcon,
  SegmentedToggle,
  WhatsAppIcon,
} from '../../src/components/ui';
import { CallsMessages } from '../../src/components/CallsMessages';
import { CallRecording } from '../../src/components/CallRecording';
import { useApi } from '../../src/lib/useApi';
import { useContentWidth } from '../../src/lib/useBreakpoint';
import { FAVOURITE_CONTACTS_KEY, storage, userScopedKey } from '../../src/lib/storage';
import { needsSettings, openPermissionSettings, requestPermission } from '../../src/lib/permissions';
import { colors, radius, shadow, spacing, type, edge } from '../../src/theme';

/** Opens the number in the device's own WhatsApp app (not this app's own
 *  WhatsApp tab, which talks to the backend's Business API integration
 *  instead) — wa.me is WhatsApp's own link scheme for this, so it needs no
 *  permission and works whether or not WhatsApp is the default handler for
 *  anything. If WhatsApp isn't installed, the OS simply has nothing to open
 *  it with; Linking surfaces that as a rejected promise, which is fine to
 *  leave unhandled here (nothing destructive was attempted). */
async function openWhatsApp(phoneNumber: string) {
  const digits = phoneNumber.replace(/[^\d]/g, '');
  if (!digits) return;
  await Linking.openURL(`https://wa.me/${digits}`);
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
          // A plain circle, visible only once pressed — a phone's own
          // keypad has no key-shaped boxes sitting on the sheet at rest.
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
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginTop: spacing.sm },
  key: {
    width: '31%',
    aspectRatio: 1.35,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  keyPressed: { backgroundColor: colors.surfaceRaised },
  keyDigit: { fontSize: 32, lineHeight: 36, fontWeight: '400', color: colors.text },
  keyLetters: { fontSize: 11, lineHeight: 13, color: colors.textMuted, letterSpacing: 2, marginTop: 2 },
  keyLettersGap: { height: 13 },
});

/** This app has no native "missed call" concept — every inbound call is
 *  answered by the AI assistant, not left ringing. The nearest equivalent a
 *  caller would recognise as "missed" is an inbound call the assistant
 *  couldn't complete (status 'failed'); that's the only case styled red
 *  and shown by "Show missed calls only" in the ⋮ menu. */
function isMissed(call: Call): boolean {
  return call.direction === 'inbound' && call.status === 'failed';
}

/** The small diagonal arrow at the start of a call row, as a phone's call
 *  log draws it: pointing down into the row for a call that came in, up and
 *  out for one that was placed, and red when the incoming call was missed. */
function DirectionArrow({ call }: { call: Call }) {
  const color = isMissed(call) ? colors.danger : colors.textMuted;
  const outgoing = call.direction === 'outbound';
  return (
    <Svg width={18} height={18} viewBox="0 0 18 18">
      {outgoing ? (
        <>
          <Line x1={4} y1={14} x2={14} y2={4} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
          <Path d="M7 4H14V11" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      ) : (
        <>
          <Line x1={4} y1={4} x2={14} y2={14} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
          <Path d="M14 7V14H7" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </Svg>
  );
}

/** Magnifying glass, for the header's search button. */
function SearchGlyph({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={10.5} cy={10.5} r={6.5} fill="none" stroke={color} strokeWidth={2} />
      <Line x1={15.5} y1={15.5} x2={21} y2={21} stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

/** Three stacked dots, for the header's menu button. */
function MenuGlyph({ color = colors.text }: { color?: string }) {
  return (
    <View style={{ gap: 4, alignItems: 'center' }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color }} />
      ))}
    </View>
  );
}

/** A phone keypad's dots — three rows of three and one beneath — for the
 *  green dial button. */
function DialpadGlyph({ color = colors.textOnDark }: { color?: string }) {
  const dot = { width: 4.5, height: 4.5, borderRadius: 2.25, backgroundColor: color };
  return (
    <View style={{ gap: 3.5, alignItems: 'center' }}>
      {[0, 1, 2].map((row) => (
        <View key={row} style={{ flexDirection: 'row', gap: 3.5 }}>
          <View style={dot} />
          <View style={dot} />
          <View style={dot} />
        </View>
      ))}
      <View style={dot} />
    </View>
  );
}

/** A simple person outline, for the dial sheet's "pick from contacts"
 *  corner button. */
function PersonGlyph({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Circle cx={12} cy={8} r={4} fill="none" stroke={color} strokeWidth={1.8} />
      <Path d="M4 20c0-4.4 3.6-7 8-7s8 2.6 8 7" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** Plain backspace arrow-with-x, for the dial sheet's delete key. */
function BackspaceGlyph({ size = 22, color = colors.text }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M8.5 5h11A1.5 1.5 0 0 1 21 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-11L2 12z"
        fill="none"
        stroke={color}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
      <Line x1={10.5} y1={9} x2={16.5} y2={15} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
      <Line x1={16.5} y1={9} x2={10.5} y2={15} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  );
}

/** "2:05 pm" for today, "Yesterday" for yesterday, else the date as
 *  16/12/2026 — the same tiering a phone's own recent-calls list uses. */
function formatCallListTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);
  if (dayDiff === 0) {
    return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }).toLowerCase();
  }
  if (dayDiff === 1) return 'Yesterday';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}/${two(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** The other party's number for a call row — whichever side isn't this
 *  account's own Twilio line. */
function otherPartyNumber(call: Call): string {
  return call.direction === 'outbound' ? call.receiverNumber : call.callerNumber;
}

/** Matches a raw phone number against the VIP contacts list already loaded
 *  on this screen, loosely (ignoring spaces/formatting) so "+91 98765
 *  43210" and "+919876543210" still match — the same contact data, not a
 *  second lookup. Falls back to the bare number, like a phone app does for
 *  an unsaved caller. */
function contactNameFor(number: string, contacts: Contact[]): string {
  const normalized = number.replace(/[\s()-]/g, '');
  const match = contacts.find((c) => c.phoneNumber.replace(/[\s()-]/g, '') === normalized);
  return match?.name ?? number;
}

/** The letters shown on the alphabetical index rail beside the contacts
 *  list, "#" first for anything that doesn't start with a letter. */
const CONTACT_INDEX_LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

/** A handful of tinted pairs (background + matching text color), cycled by
 *  a stable hash of the contact's name so the same contact always lands on
 *  the same color, and a short contact list still shows some variety
 *  rather than every avatar being identical. */
const AVATAR_PALETTE: { bg: string; fg: string }[] = [
  { bg: colors.blue100, fg: colors.blue500 },
  { bg: colors.successSoft, fg: colors.successText },
  { bg: colors.warningSoft, fg: colors.warningText },
  { bg: colors.dangerSoft, fg: colors.dangerText },
];

function avatarColorsFor(name: string): { bg: string; fg: string } {
  const trimmed = name.trim();
  let hash = 0;
  for (let i = 0; i < trimmed.length; i++) hash = (hash * 31 + trimmed.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

/** The letter this contact is grouped and indexed under — "#" for a name
 *  that doesn't start with a plain A-Z letter. */
function indexLetterFor(name: string): string {
  const first = name.trim().charAt(0).toUpperCase();
  return /[A-Z]/.test(first) ? first : '#';
}

/** This contact's calls, newest first. The last ten digits are compared, so a number
 *  saved without its country code still matches. */
function callsWith(phoneNumber: string, log: Call[]): Call[] {
  const tail = (value: string) => value.replace(/\D/g, '').slice(-10);
  return log.filter((call) => tail(otherPartyNumber(call)) === tail(phoneNumber));
}

export default function Calls() {
  const contentWidth = useContentWidth();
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

  const [dialOpen, setDialOpen] = useState(false);
  const [dialNumber, setDialNumber] = useState('');
  const [placingCall, setPlacingCall] = useState<string | null>(null); // number currently being dialled, or null
  const [callError, setCallError] = useState<string | null>(null);
  // The call waiting for "What would you like to say?" before it is placed.
  const [callDraft, setCallDraft] = useState<{ to: string; contactId?: string } | null>(null);
  const [callMessage, setCallMessage] = useState('');

  /** The screen follows a phone's own call app. `tab` is which list is
   *  showing, the call log or the saved contacts (the Logs / Contacts switch
   *  in the header); `filter` narrows the call log to missed calls, from the
   *  header's ⋮ menu. */
  const [tab, setTab] = useState<'calls' | 'messages' | 'contacts'>('calls');
  const [filter, setFilter] = useState<'all' | 'missed'>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailCall, setDetailCall] = useState<Call | null>(null);
  const insets = useSafeAreaInsets();

  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      // While searching, the whole header row becomes the search field —
      // not a field squeezed in below the Logs/Contacts toggle, which is
      // where it used to show up. headerRight is left empty in that state
      // (Cancel lives at the end of this same row) rather than stacking a
      // second control over it.
      headerTitle: () =>
        searchOpen ? (
          <View style={styles.searchHeaderRow}>
            <View style={styles.searchPill}>
              <SearchGlyph size={18} color={colors.textMuted} />
              <TextInput
                autoFocus
                value={query}
                onChangeText={setQuery}
                placeholder={tab === 'calls' ? 'Search calls' : 'Search contacts'}
                placeholderTextColor={colors.textMuted}
                style={styles.searchPillInput}
                returnKeyType="search"
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close search"
              onPress={() => {
                setSearchOpen(false);
                setQuery('');
              }}
              hitSlop={8}
            >
              <Text style={styles.searchCancel}>Cancel</Text>
            </Pressable>
          </View>
        ) : (
          <SegmentedToggle
            options={[
              { value: 'calls', label: 'Logs' },
              { value: 'messages', label: 'Message' },
              { value: 'contacts', label: 'Contacts' },
            ]}
            value={tab}
            onChange={(next) => {
              setQuery('');
              setTab(next);
            }}
          />
        ),
      headerRight: () =>
        // The Message tab draws its own title, search and bell.
        searchOpen || tab === 'messages' ? null : (
          <View style={styles.headerActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Search"
              onPress={() => {
                setSearchOpen(true);
                setQuery('');
              }}
              hitSlop={4}
              style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}
            >
              <SearchGlyph />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="More options"
              onPress={() => setMenuOpen(true)}
              hitSlop={4}
              style={({ pressed }) => [styles.headerButton, pressed && styles.headerButtonPressed]}
            >
              <MenuGlyph />
            </Pressable>
          </View>
        ),
    });
  }, [navigation, tab, searchOpen, query]);

  /** Places a real outbound call via Twilio. The callee hears the same AI
   *  assistant says what is typed here when the call is answered. */
  function placeCall(to: string, contactId?: string) {
    setCallError(null);
    if (!contactId && to.trim().length < 5) {
      setCallError('Enter a number to call (e.g. +919876543210).');
      return;
    }
    // Only one native modal can be on screen at a time.
    setDialOpen(false);
    setDetailContact(null);
    setCallMessage('');
    setCallDraft({ to, contactId });
  }

  async function confirmCall() {
    const message = callMessage.trim();
    if (!callDraft || !message) return;
    const { to, contactId } = callDraft;
    setCallError(null);
    setPlacingCall(to);
    try {
      await callsApi.placeCall(contactId ? { contactId, message } : { phoneNumber: to.trim(), message });
      if (!contactId) setDialNumber('');
      setCallDraft(null);
      await data.reload({ silent: true });
    } catch (err) {
      setCallError(err instanceof ApiError ? err.message : 'Could not place the call.');
    } finally {
      setPlacingCall(null);
    }
  }

  /** The person icon beside the dial pad's call button: closes the dialler
   *  and switches to this screen's own Contacts tab, instead of the old
   *  device-contact-picker flow (which only offered a plain alert list to
   *  fill the dialled number from — this app already has a proper Contacts
   *  tab, so that's where picking a contact to call belongs). */
  function goToContactsFromDial() {
    closeDial();
    setTab('contacts');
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

  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [newContactName, setNewContactName] = useState('');
  const [newContactNumber, setNewContactNumber] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const [contactError, setContactError] = useState<string | null>(null);

  // The contact profile screen (tapping a row in the Contacts tab) — a
  // phone's own full-page contact card, not another centred Dialog, same
  // reasoning as contactDialogOpen above.
  const [detailContact, setDetailContact] = useState<Contact | null>(null);
  // Shared by both places a delete can start: the profile screen's own
  // Delete button, and Delete inside the long-press context menu below —
  // kept separate from detailContact so the menu can delete a contact
  // without first opening its full profile screen.
  const [contactPendingDelete, setContactPendingDelete] = useState<Contact | null>(null);
  const [deletingContact, setDeletingContact] = useState(false);
  const [deleteContactError, setDeleteContactError] = useState<string | null>(null);

  // Long-press context menu on a Contacts-tab row — Share / Favourite / VIP
  // routing / blocklist / Delete, the same set a phone's own Contacts app
  // offers on long-press. contextMenuTop is the touch point, read off the
  // long-press event, so the menu opens right where the finger landed.
  const { user } = useAuth();
  const [contextMenuContact, setContextMenuContact] = useState<Contact | null>(null);
  const [contextMenuTop, setContextMenuTop] = useState(120);
  const [vipUpdating, setVipUpdating] = useState(false);
  const [favouriteIds, setFavouriteIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const raw = await storage.get(userScopedKey(FAVOURITE_CONTACTS_KEY, user?.id));
      if (cancelled || !raw) return;
      try {
        setFavouriteIds(new Set(JSON.parse(raw)));
      } catch {
        /* corrupt/old value — just start empty, nothing to recover */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Scroll position of each A-Z section header, keyed by letter, filled in
  // as each header's onLayout fires — lets the index rail jump straight to
  // a letter instead of only highlighting it.
  const scrollRef = useRef<ScrollViewInstance>(null);
  const sectionOffsets = useRef<Record<string, number>>({});

  function closeContactDialog() {
    setContactDialogOpen(false);
    setContactError(null);
    setNewContactName('');
    setNewContactNumber('');
  }

  const [syncingContacts, setSyncingContacts] = useState(false);

  /** Imports the phone's own address book into this app's Contacts list —
   *  the "pick who to call from your phone's contacts" promise the
   *  Contacts permission is onboarded for (permissions-onboarding.tsx), but
   *  until now nothing ever actually read the device's contacts. Only adds
   *  what isn't already here (matched by phone number, loosely normalized
   *  the same way contactNameFor already does), so running it again later
   *  just picks up whatever's new on the phone rather than duplicating
   *  everything every time. One phone number per device contact — a
   *  person with several numbers saved comes in on their first one, same
   *  simplification the single-phoneNumber Contact model already forces
   *  everywhere else in this app. */
  async function syncDeviceContacts() {
    if (Platform.OS === 'web') return;
    setSyncingContacts(true);
    try {
      const permission = await requestPermission('contacts');
      if (permission.status !== 'granted') {
        if (needsSettings(permission)) {
          Alert.alert(
            'Contacts permission blocked',
            'CanaresAI Assistant needs permission to read your contacts. Open Settings to allow it, then try again.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => void openPermissionSettings() },
            ]
          );
        } else {
          Alert.alert('Contacts permission needed', 'Allow access to your contacts to sync them in, then try again.');
        }
        return;
      }

      // expo-contacts (SDK 58) deprecated the functional API on its main
      // entry point in favor of a new class-based one — getContactsAsync
      // from 'expo-contacts' now throws instead of just warning.
      // 'expo-contacts/legacy' is the same functional API unchanged.
      const ExpoContacts = await import('expo-contacts/legacy');
      const { data: deviceContacts } = await ExpoContacts.getContactsAsync({
        fields: [ExpoContacts.Fields.PhoneNumbers],
      });

      const normalize = (n: string) => n.replace(/[\s()-]/g, '');
      const existingNumbers = new Set(contacts.map((c) => normalize(c.phoneNumber)));
      const toCreate: { name: string; phoneNumber: string }[] = [];
      for (const dc of deviceContacts) {
        const name = (dc.name || '').trim();
        const rawNumber = dc.phoneNumbers?.[0]?.number?.trim();
        if (!name || !rawNumber) continue;
        const normalized = normalize(rawNumber);
        if (!normalized || existingNumbers.has(normalized)) continue;
        existingNumbers.add(normalized); // also de-dupes multiple device contacts sharing a number
        toCreate.push({ name, phoneNumber: rawNumber });
      }

      const CONCURRENCY = 5;
      let created = 0;
      for (let i = 0; i < toCreate.length; i += CONCURRENCY) {
        const batch = toCreate.slice(i, i + CONCURRENCY);
        const results = await Promise.allSettled(batch.map((c) => callsApi.createContact(c)));
        created += results.filter((r) => r.status === 'fulfilled').length;
      }

      if (created > 0) await data.reload({ silent: true });
      Alert.alert(
        'Contacts synced',
        created > 0
          ? `Added ${created} contact${created === 1 ? '' : 's'} from your phone.`
          : 'Your phone contacts are already all here.'
      );
    } catch (err) {
      // Surface the real error instead of a fixed generic line — this path
      // can fail for several unrelated reasons (native module not linked
      // in an older build, the OS revoking contacts access behind the
      // permission check's back, a malformed contact tripping the device's
      // contacts provider) and the generic text left no way to tell which.
      console.error('syncDeviceContacts failed:', err);
      const detail =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : String(err);
      Alert.alert('Could not sync contacts', `Something went wrong reading your phone contacts: ${detail}`);
    } finally {
      setSyncingContacts(false);
    }
  }

  async function saveNewContact() {
    setContactError(null);
    if (newContactName.trim().length < 1) {
      setContactError('Enter a name.');
      return;
    }
    if (newContactNumber.trim().length < 5) {
      setContactError('Enter a number (e.g. +919876543210).');
      return;
    }
    setSavingContact(true);
    try {
      await callsApi.createContact({ name: newContactName.trim(), phoneNumber: newContactNumber.trim() });
      await data.reload({ silent: true });
      closeContactDialog();
    } catch (err) {
      setContactError(err instanceof ApiError ? err.message : 'Could not save the contact.');
    } finally {
      setSavingContact(false);
    }
  }

  function closeContactDetail() {
    setDetailContact(null);
    setDeleteContactError(null);
  }

  async function deletePendingContact() {
    if (!contactPendingDelete) return;
    const id = entityId(contactPendingDelete);
    if (!id) return;
    setDeletingContact(true);
    setDeleteContactError(null);
    try {
      await callsApi.deleteContact(id);
      await data.reload({ silent: true });
      // If the profile screen for this same contact happens to be open
      // underneath, close it too rather than leaving it showing a contact
      // that no longer exists.
      if (detailContact && entityId(detailContact) === id) setDetailContact(null);
      setContactPendingDelete(null);
    } catch (err) {
      setDeleteContactError(err instanceof ApiError ? err.message : 'Could not delete the contact.');
    } finally {
      setDeletingContact(false);
    }
  }

  function openContactMenu(contact: Contact, e: GestureResponderEvent) {
    const pageY = e.nativeEvent.pageY;
    // Clamp so the menu never opens off the top of the screen (close to the
    // header) or so low it would need to scroll to show its last item.
    setContextMenuTop(Math.min(Math.max(pageY - 24, insets.top + 48), 520));
    setContextMenuContact(contact);
  }

  function closeContactMenu() {
    setContextMenuContact(null);
  }

  async function shareContact(contact: Contact) {
    closeContactMenu();
    try {
      await Share.share({ message: `${contact.name}\n${contact.phoneNumber}` });
    } catch {
      /* user dismissed the share sheet, or the platform has none — nothing to recover */
    }
  }

  async function persistFavourites(next: Set<string>) {
    setFavouriteIds(next);
    await storage.set(userScopedKey(FAVOURITE_CONTACTS_KEY, user?.id), JSON.stringify([...next]));
  }

  async function toggleFavourite(contact: Contact) {
    const id = entityId(contact);
    closeContactMenu();
    if (!id) return;
    const next = new Set(favouriteIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    await persistFavourites(next);
  }

  /** VIP routing and blocklisting share one backend field (vipRouting) —
   *  a contact can be one or the other, not both, same as the enum only
   *  ever holding one value at a time. */
  async function setContactVipRouting(contact: Contact, next: Contact['vipRouting']) {
    const id = entityId(contact);
    closeContactMenu();
    if (!id) return;
    setVipUpdating(true);
    try {
      await callsApi.updateContact(id, { vipRouting: next });
      await data.reload({ silent: true });
    } catch {
      /* best-effort from a context menu — the list simply keeps showing
       * the previous routing state if this fails, nothing destructive */
    } finally {
      setVipUpdating(false);
    }
  }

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

  function closeDial() {
    setDialOpen(false);
    setCallError(null);
  }


  const needle = query.trim().toLowerCase();
  const matches = (...fields: (string | undefined)[]) =>
    !needle || fields.some((field) => (field ?? '').toLowerCase().includes(needle));

  const visibleCalls = callLog.filter((call) => {
    if (filter === 'missed' && !isMissed(call)) return false;
    const number = otherPartyNumber(call);
    return matches(number, contactNameFor(number, contacts));
  });
  const visibleContacts = contacts.filter((contact) => matches(contact.name, contact.phoneNumber));
  // Sorted and grouped by first letter, A-Z-app style, so the index rail
  // beside the list and the section headers above each run of names agree
  // on exactly where every contact sits.
  const sortedContacts = [...visibleContacts].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  );
  const contactLetters = Array.from(new Set(sortedContacts.map((c) => indexLetterFor(c.name))));
  const visibleSms = filter === 'all' ? smsMessages.filter((msg) => matches(msg.fromNumber, msg.toNumber, msg.body)) : [];

  return (
    <View style={styles.root}>
      {tab === 'messages' ? (
        <CallsMessages contacts={data.data?.contacts ?? []} maxWidth={contentWidth} />
      ) : (
      <View style={styles.body}>
        <ScrollView
          ref={scrollRef}
          style={styles.root}
          contentContainerStyle={[styles.content, { maxWidth: contentWidth }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => data.reload({ silent: true })} />}
        >
          <ErrorNote message={data.error} />

          {tab === 'calls' ? (
            <>
              {/* The missed-only view is switched on from the ⋮ menu, so say
                  it is on and give the way back right here. */}
              {filter === 'missed' ? (
                <View style={styles.filterNote}>
                  <Text style={styles.filterNoteText}>Showing missed calls only</Text>
                  <Pressable accessibilityRole="button" onPress={() => setFilter('all')} hitSlop={8}>
                    <Text style={styles.filterNoteLink}>Show all</Text>
                  </Pressable>
                </View>
              ) : null}
              {visibleCalls.map((call, i) => {
                const number = otherPartyNumber(call);
                const missed = isMissed(call);
                const name = contactNameFor(number, contacts);
                const hasName = name !== number;
                return (
                  <Pressable
                    key={entityId(call) || String(i)}
                    accessibilityRole="button"
                    accessibilityLabel={`Call details, ${hasName ? name : number}`}
                    onPress={() => setDetailCall(call)}
                    style={({ pressed }) => [styles.callRow, pressed && styles.rowPressed]}
                  >
                    <View style={styles.callArrow}>
                      <DirectionArrow call={call} />
                    </View>
                    <View style={[styles.callMain, i < visibleCalls.length - 1 && styles.rowDivider]}>
                      <View style={styles.callText}>
                        <Text style={[styles.callName, missed && styles.callNameMissed]} numberOfLines={1}>
                          {name}
                        </Text>
                        <Text style={styles.callSub} numberOfLines={1}>
                          {hasName ? number : call.direction === 'outbound' ? 'Outgoing' : missed ? 'Missed' : 'Incoming'}
                        </Text>
                      </View>
                      <Text style={styles.callTime}>{formatCallListTime(call.createdAt)}</Text>
                      {/* Indicator only, not a separate control: it does the same thing as
                          tapping the row, and react-native-web renders a role="button" as a
                          real <button> — one nested inside the row's own is invalid HTML. */}
                      <View style={styles.infoButton}>
                        <Text style={styles.infoButtonGlyph}>i</Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}

              {visibleSms.length > 0 ? (
                <>
                  <Text style={styles.sectionLabel}>Text messages</Text>
                  {visibleSms.map((msg, i) => (
                    <View key={entityId(msg) || String(i)} style={styles.smsRow}>
                      <View style={styles.callText}>
                        <Text style={styles.callName} numberOfLines={1}>
                          {msg.direction === 'inbound' ? msg.fromNumber : msg.toNumber}
                        </Text>
                        <Text style={styles.smsBody}>{msg.body}</Text>
                        <Text style={styles.callSub}>
                          {msg.direction === 'inbound' ? 'Received' : 'Sent'}
                          {msg.createdAt ? ` · ${formatCallListTime(msg.createdAt)}` : ''}
                          {msg.status ? ` · ${msg.status}` : ''}
                        </Text>
                      </View>
                    </View>
                  ))}
                </>
              ) : null}
            </>
          ) : (
            sortedContacts.map((contact, i) => {
              const id = entityId(contact) || String(i);
              const calling = placingCall === contact.phoneNumber;
              const letter = indexLetterFor(contact.name);
              const isFirstOfLetter = i === 0 || indexLetterFor(sortedContacts[i - 1].name) !== letter;
              const avatarColors = avatarColorsFor(contact.name);
              return (
                <React.Fragment key={id}>
                  {isFirstOfLetter ? (
                    <Text
                      style={styles.letterHeader}
                      onLayout={(e) => {
                        sectionOffsets.current[letter] = e.nativeEvent.layout.y;
                      }}
                    >
                      {letter}
                    </Text>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${contact.name}, contact details`}
                    onPress={() => setDetailContact(contact)}
                    onLongPress={(e) => openContactMenu(contact, e)}
                    delayLongPress={350}
                    style={({ pressed }) => [styles.contactRow, pressed && styles.rowPressed]}
                  >
                    <View style={[styles.avatar, { backgroundColor: avatarColors.bg }]}>
                      <Text style={[styles.avatarText, { color: avatarColors.fg }]}>
                        {(contact.name || '?').trim().charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={[styles.callMain, i < sortedContacts.length - 1 && styles.rowDivider]}>
                      <View style={styles.callText}>
                        <Text style={styles.callName} numberOfLines={1}>
                          {contact.name}
                        </Text>
                        <Text style={styles.callSub} numberOfLines={1}>
                          {contact.phoneNumber}
                        </Text>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Call ${contact.name}`}
                        disabled={calling}
                        onPress={() => placeCall(contact.phoneNumber, id)}
                        hitSlop={6}
                        style={({ pressed }) => [styles.contactCall, pressed && styles.rowPressed]}
                      >
                        {calling ? (
                          <ActivityIndicator size="small" color={colors.success} />
                        ) : (
                          <PhoneIcon size={18} color={colors.success} />
                        )}
                      </Pressable>
                    </View>
                  </Pressable>
                </React.Fragment>
              );
            })
          )}
        </ScrollView>

        {/* Jumps the list straight to a letter's section rather than merely
            highlighting it — sectionOffsets is filled in by each section
            header's onLayout as the list renders. Only shown on the
            Contacts tab, and only while not searching (search already
            narrows the list, so a fixed A-Z jump no longer lines up). */}
        {tab === 'contacts' && !searchOpen && sortedContacts.length > 0 ? (
          <View style={styles.indexRail} pointerEvents="box-none">
            {CONTACT_INDEX_LETTERS.map((letter) => {
              const available = contactLetters.includes(letter);
              return (
                <Pressable
                  key={letter}
                  accessibilityRole="button"
                  accessibilityLabel={`Jump to ${letter}`}
                  disabled={!available}
                  hitSlop={2}
                  onPress={() => {
                    const y = sectionOffsets.current[letter];
                    if (y !== undefined) scrollRef.current?.scrollTo({ y, animated: true });
                  }}
                  style={styles.indexRailItem}
                >
                  <Text style={[styles.indexRailLetter, !available && styles.indexRailLetterMuted]}>{letter}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {tab === 'contacts' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New contact"
            onPress={() => setContactDialogOpen(true)}
            style={({ pressed }) => [styles.contactFab, pressed && styles.contactFabPressed]}
          >
            <PlusIcon size={24} color={colors.blue500} />
          </Pressable>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="New text message"
          onPress={() => setSmsOpen(true)}
          style={({ pressed }) => [styles.messageFab, pressed && styles.messageFabPressed]}
        >
          <MessageIcon size={24} color={colors.blue500} />
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dial a number"
          onPress={() => setDialOpen(true)}
          style={({ pressed }) => [styles.dialFab, pressed && styles.dialFabPressed]}
        >
          <DialpadGlyph color={colors.blue500} />
        </Pressable>
      </View>
      )}

      {/* The header's ⋮ menu: narrowing the call log to missed calls, and
          trying the call assistant. */}
      <Modal visible={menuOpen} transparent animationType="fade" onRequestClose={() => setMenuOpen(false)}>
        <View style={styles.menuLayer}>
          <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setMenuOpen(false)} />
          <View style={[styles.menu, { top: insets.top + 44 }]}>
            {tab === 'calls' ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setMenuOpen(false);
                  setFilter(filter === 'missed' ? 'all' : 'missed');
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={styles.menuText}>{filter === 'missed' ? 'Show all calls' : 'Show missed calls only'}</Text>
              </Pressable>
            ) : null}
            {tab === 'contacts' && Platform.OS !== 'web' ? (
              <Pressable
                accessibilityRole="button"
                disabled={syncingContacts}
                onPress={() => {
                  setMenuOpen(false);
                  void syncDeviceContacts();
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={styles.menuText}>{syncingContacts ? 'Syncing…' : 'Sync contacts from phone'}</Text>
              </Pressable>
            ) : null}
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setMenuOpen(false);
                setSimOpen(true);
              }}
              style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
            >
              <Text style={styles.menuText}>Try the call assistant</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Long-press menu on a Contacts-tab row — same set of actions a
          phone's own Contacts app offers on long-press (Share, Favourite,
          VIP routing, blocklist, Delete), opened at the touch point rather
          than a fixed spot. VIP routing and blocklisting both write the
          same vipRouting field the contact already carries, so whichever
          one is currently active is shown as the one to turn off. */}
      <Modal visible={!!contextMenuContact} transparent animationType="fade" onRequestClose={closeContactMenu}>
        <View style={styles.menuLayer}>
          <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={closeContactMenu} />
          {contextMenuContact ? (
            <View style={[styles.menu, { top: contextMenuTop }]}>
              <Pressable
                accessibilityRole="button"
                onPress={() => void shareContact(contextMenuContact)}
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={styles.menuText}>Share</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={!entityId(contextMenuContact)}
                onPress={() => void toggleFavourite(contextMenuContact)}
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={styles.menuText}>
                  {favouriteIds.has(entityId(contextMenuContact) || '') ? 'Remove from Favourites' : 'Add to Favourites'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={vipUpdating}
                onPress={() =>
                  void setContactVipRouting(
                    contextMenuContact,
                    contextMenuContact.vipRouting === 'forward' ? 'ai_handle' : 'forward'
                  )
                }
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={styles.menuText}>
                  {contextMenuContact.vipRouting === 'forward' ? 'Remove from VIP contacts' : 'Add to VIP contacts'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={vipUpdating}
                onPress={() =>
                  void setContactVipRouting(
                    contextMenuContact,
                    contextMenuContact.vipRouting === 'block' ? 'ai_handle' : 'block'
                  )
                }
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={styles.menuText}>
                  {contextMenuContact.vipRouting === 'block' ? 'Remove from blocklist' : 'Add to blocklist'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const contact = contextMenuContact;
                  closeContactMenu();
                  setContactPendingDelete(contact);
                }}
                style={({ pressed }) => [styles.menuItem, pressed && styles.rowPressed]}
              >
                <Text style={[styles.menuText, styles.contactDetailDelete]}>Delete</Text>
              </Pressable>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* A full page rather than a centered card — this is meant to feel
          like a phone's own "New contact" screen, not a popup on top of
          the list behind it. */}
      <Modal visible={contactDialogOpen} animationType="slide" onRequestClose={closeContactDialog}>
        <View style={[styles.contactSheet, { paddingTop: insets.top }]}>
          <View style={styles.contactSheetHeader}>
            <Pressable accessibilityRole="button" onPress={closeContactDialog} hitSlop={8}>
              <Text style={styles.contactSheetCancel}>Cancel</Text>
            </Pressable>
            <Text style={styles.contactSheetTitle}>New contact</Text>
            <Pressable accessibilityRole="button" onPress={() => void saveNewContact()} disabled={savingContact} hitSlop={8}>
              <Text style={[styles.contactSheetDone, savingContact && styles.contactSheetDoneMuted]}>
                {savingContact ? 'Saving…' : 'Done'}
              </Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.contactSheetBody} keyboardShouldPersistTaps="handled">
            <ErrorNote message={contactError} />
            <View style={styles.newContactAvatarRow}>
              {newContactName.trim() ? (
                <View style={[styles.newContactAvatar, { backgroundColor: avatarColorsFor(newContactName).bg }]}>
                  <Text style={[styles.newContactAvatarText, { color: avatarColorsFor(newContactName).fg }]}>
                    {newContactName.trim().charAt(0).toUpperCase()}
                  </Text>
                </View>
              ) : (
                <View style={styles.newContactAvatar}>
                  <PersonGlyph size={32} color={colors.textMuted} />
                </View>
              )}
            </View>
            <Field label="Name" value={newContactName} onChangeText={setNewContactName} placeholder="Full name" autoFocus />
            <Field
              label="Number"
              value={newContactNumber}
              onChangeText={setNewContactNumber}
              placeholder="+919876543210"
              keyboardType="phone-pad"
              inputMode="tel"
            />
          </ScrollView>
        </View>
      </Modal>

      {/* The contact profile screen — tapping a row in the Contacts tab
          opens this instead of doing nothing, the way a phone's own
          Contacts app opens the card for whoever you tap. Matches that
          shape: avatar and name up top, then the actions this app can
          actually carry out (call, text, WhatsApp) as a row of round
          buttons, then the number itself below. No ringtone row and no
          Meet/WhatsApp-account links — those come from accounts this app
          has no access to, and a row that does nothing on tap would be
          worse than not having it. */}
      <Modal visible={!!detailContact} animationType="slide" onRequestClose={closeContactDetail}>
        <View style={[styles.contactSheet, { paddingTop: insets.top }]}>
          <View style={styles.contactSheetHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={closeContactDetail} hitSlop={8}>
              <Text style={styles.back}>‹</Text>
            </Pressable>
            <View />
            <Pressable
              accessibilityRole="button"
              onPress={() => setContactPendingDelete(detailContact)}
              disabled={deletingContact}
              hitSlop={8}
            >
              <Text style={[styles.contactSheetCancel, styles.contactDetailDelete]}>Delete</Text>
            </Pressable>
          </View>
          {detailContact ? (
            <ScrollView contentContainerStyle={styles.contactDetailBody}>
              <View
                style={[
                  styles.contactDetailAvatar,
                  { backgroundColor: avatarColorsFor(detailContact.name).bg },
                ]}
              >
                <Text style={[styles.contactDetailAvatarText, { color: avatarColorsFor(detailContact.name).fg }]}>
                  {(detailContact.name || '?').trim().charAt(0).toUpperCase()}
                </Text>
              </View>
              <Text style={styles.contactDetailName}>{detailContact.name}</Text>

              <View style={styles.contactDetailActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Call ${detailContact.name}`}
                  onPress={() => placeCall(detailContact.phoneNumber, entityId(detailContact))}
                  style={({ pressed }) => [styles.contactDetailAction, pressed && styles.rowPressed]}
                >
                  <PhoneIcon size={20} color={colors.success} />
                  <Text style={styles.contactDetailActionLabel}>Call</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Message ${detailContact.name}`}
                  onPress={() => {
                    setSmsTo(detailContact.phoneNumber);
                    closeContactDetail();
                    setSmsOpen(true);
                  }}
                  style={({ pressed }) => [styles.contactDetailAction, pressed && styles.rowPressed]}
                >
                  <MessageIcon size={20} color={colors.blue500} />
                  <Text style={styles.contactDetailActionLabel}>Message</Text>
                </Pressable>
                {Platform.OS !== 'web' ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`WhatsApp ${detailContact.name}`}
                    onPress={() => void openWhatsApp(detailContact.phoneNumber)}
                    style={({ pressed }) => [styles.contactDetailAction, pressed && styles.rowPressed]}
                  >
                    <WhatsAppIcon size={20} filled color={colors.success} />
                    <Text style={styles.contactDetailActionLabel}>WhatsApp</Text>
                  </Pressable>
                ) : null}
              </View>

              <ErrorNote message={deleteContactError} />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Call ${detailContact.phoneNumber}`}
                onPress={() => placeCall(detailContact.phoneNumber, entityId(detailContact))}
                style={({ pressed }) => [styles.contactDetailCard, pressed && styles.rowPressed]}
              >
                <PhoneIcon size={18} color={colors.textMuted} />
                <View style={styles.contactDetailNumberText}>
                  <Text style={styles.contactDetailNumber}>{detailContact.phoneNumber}</Text>
                  <Text style={styles.contactDetailNumberCaption}>Mobile</Text>
                </View>
              </Pressable>

              <View style={styles.history}>
                <Text style={styles.sectionLabel}>Call history</Text>
                {callsWith(detailContact.phoneNumber, callLog).length === 0 ? (
                  <Text style={styles.rowMeta}>No calls with {detailContact.name} yet.</Text>
                ) : null}
                {callsWith(detailContact.phoneNumber, callLog).map((call) => (
                  <View key={entityId(call)} style={styles.historyItem}>
                    <View style={styles.historyHead}>
                      <DirectionArrow call={call} />
                      <Text style={styles.rowBody}>
                        {isMissed(call) ? 'Missed' : call.direction === 'outbound' ? 'Outgoing' : 'Incoming'}
                        {call.createdAt ? ` · ${new Date(call.createdAt).toLocaleString()}` : ''}
                        {call.durationSeconds ? ` · ${call.durationSeconds}s` : ''}
                      </Text>
                    </View>
                    {call.summary ? (
                      <View style={styles.result}>
                        <Text style={styles.resultLabel}>Summary</Text>
                        <Text style={styles.resultText}>{call.summary}</Text>
                      </View>
                    ) : null}
                    {call.metadata?.recordingUrl ? <CallRecording callId={entityId(call)} /> : null}
                  </View>
                ))}
              </View>
            </ScrollView>
          ) : null}
        </View>
      </Modal>

      <Dialog
        visible={!!contactPendingDelete}
        onClose={() => setContactPendingDelete(null)}
        title={`Delete ${contactPendingDelete?.name ?? 'contact'}?`}
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={() => setContactPendingDelete(null)} />
            <Button
              title={deletingContact ? 'Deleting…' : 'Delete'}
              size="small"
              onPress={() => void deletePendingContact()}
              disabled={deletingContact}
            />
          </>
        }
      >
        <Text style={styles.callSub}>This removes the contact from Canares AI Assistant. It can't be undone.</Text>
      </Dialog>

      <Dialog
        visible={!!callDraft}
        onClose={() => setCallDraft(null)}
        title="What would you like to say?"
        actions={
          <>
            <Button title="Cancel" variant="ghost" size="small" onPress={() => setCallDraft(null)} />
            <Button
              title={placingCall ? 'Calling…' : 'Call'}
              size="small"
              onPress={() => void confirmCall()}
              disabled={!!placingCall || !callMessage.trim()}
            />
          </>
        }
      >
        <ErrorNote message={callError} />
        <Field
          label="Your message"
          value={callMessage}
          onChangeText={setCallMessage}
          placeholder="Please call me back at 7 PM"
          multiline
          numberOfLines={3}
          maxLength={500}
          autoFocus
        />
      </Dialog>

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

      {/* A bottom sheet, not the standing centred Dialog: a phone's own
          dialler slides up from the bottom over the call list, with a drag
          handle instead of a title bar, and no boxed keys — see
          Dialpad/dialpadStyles above. */}
      <Modal visible={dialOpen} transparent animationType="slide" onRequestClose={closeDial}>
        <View style={styles.dialSheetBackdrop}>
          <Pressable accessibilityLabel="Close dialler" style={StyleSheet.absoluteFill} onPress={closeDial} />
          <View style={[styles.dialSheet, { paddingBottom: insets.bottom + spacing.lg }]}>
            <View style={styles.dialSheetHandle} />
            <ErrorNote message={callError} />
            {Platform.OS === 'web' ? (
              <View style={styles.phoneRow}>
                <TextInput
                  value={dialNumber}
                  onChangeText={setDialNumber}
                  placeholder="+919876543210"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="phone-pad"
                  inputMode="tel"
                  style={styles.phoneInput}
                  autoFocus
                />
                {dialNumber.length > 0 && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Backspace" onPress={backspaceDialNumber} hitSlop={8}>
                    <BackspaceGlyph />
                  </Pressable>
                )}
              </View>
            ) : (
              <>
                <View style={styles.dialDisplay}>
                  <Text style={styles.dialDisplayText} numberOfLines={1} adjustsFontSizeToFit>
                    {dialNumber || ' '}
                  </Text>
                </View>
                <Dialpad onKeyPress={pressDialKey} />
              </>
            )}
            <View style={styles.dialActionsRow}>
              {Platform.OS !== 'web' ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Open contacts"
                  onPress={goToContactsFromDial}
                  style={({ pressed }) => [styles.dialSideButton, pressed && styles.dialSideButtonPressed]}
                >
                  <PersonGlyph />
                </Pressable>
              ) : (
                <View style={styles.dialSideButton} />
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Call now"
                disabled={!dialNumber.trim() || (placingCall === dialNumber && dialNumber.length > 0)}
                onPress={() => placeCall(dialNumber)}
                style={({ pressed }) => [
                  styles.bigCallButton,
                  !dialNumber.trim() && styles.callButtonDisabled,
                  pressed && dialNumber.trim() && styles.callButtonPressed,
                ]}
              >
                {placingCall === dialNumber && dialNumber.length > 0 ? (
                  <ActivityIndicator size="small" color={colors.textOnDark} />
                ) : (
                  <PhoneIcon size={28} />
                )}
              </Pressable>
              {Platform.OS !== 'web' && dialNumber.length > 0 ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Backspace"
                  onPress={backspaceDialNumber}
                  style={({ pressed }) => [styles.dialSideButton, pressed && styles.dialSideButtonPressed]}
                >
                  <BackspaceGlyph />
                </Pressable>
              ) : (
                <View style={styles.dialSideButton} />
              )}
            </View>
          </View>
        </View>
      </Modal>

      <Dialog
        visible={!!detailCall}
        onClose={() => setDetailCall(null)}
        title={detailCall ? contactNameFor(otherPartyNumber(detailCall), contacts) : undefined}
        actions={<Button title="Close" variant="ghost" size="small" onPress={() => setDetailCall(null)} />}
      >
        {detailCall ? (
          <View style={{ gap: spacing.sm }}>
            {contactNameFor(otherPartyNumber(detailCall), contacts) !== otherPartyNumber(detailCall) ? (
              <Text style={styles.rowMeta}>{otherPartyNumber(detailCall)}</Text>
            ) : null}
            <Text style={styles.rowBody}>
              {detailCall.direction === 'outbound' ? 'Outgoing call' : 'Incoming call'}
              {detailCall.createdAt ? ` · ${new Date(detailCall.createdAt).toLocaleString()}` : ''}
            </Text>
            {typeof detailCall.durationSeconds === 'number' ? (
              <Text style={styles.rowBody}>Duration: {detailCall.durationSeconds}s</Text>
            ) : null}
            {detailCall.status ? <Pill text={detailCall.status} tone={isMissed(detailCall) ? 'bad' : 'neutral'} /> : null}
            {detailCall.summary ? (
              <View style={styles.result}>
                <Text style={styles.resultLabel}>Summary</Text>
                <Text style={styles.resultText}>{detailCall.summary}</Text>
              </View>
            ) : null}
            {detailCall.metadata?.recordingUrl ? (
              <CallRecording key={entityId(detailCall)} callId={entityId(detailCall)} />
            ) : null}
          </View>
        ) : null}
      </Dialog>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: 168, maxWidth: 720, width: '100%', alignSelf: 'center' },
  multiline: { minHeight: 84, textAlignVertical: 'top' },
  history: { alignSelf: 'stretch', gap: spacing.sm, marginTop: spacing.lg },
  historyItem: { gap: spacing.xs, paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  historyHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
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
  /** Pressed/disabled states shared by the big round call button in the
   *  dial popup below — green reads as "go", distinct from the standing
   *  Button component's variants (none of which is green). */
  callButtonPressed: { backgroundColor: colors.successText },
  callButtonDisabled: { backgroundColor: colors.border },
  body: { flex: 1 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  headerButton: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  headerButtonPressed: { backgroundColor: colors.surfaceRaised },
  /** Replaces the Logs/Contacts toggle entirely while searching — the whole
   *  header row becomes the search field, the same way the phone's own
   *  Contacts app does it, rather than a field squeezed in below the
   *  toggle. alignSelf: 'stretch' is what lets it fill the header's width;
   *  the row it sits in otherwise only centers its children at their own
   *  intrinsic size (see AppHeader in app/(tabs)/_layout.tsx). */
  searchHeaderRow: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  searchCancel: { ...type.body, fontSize: 15, fontWeight: '600', color: colors.blue500 },
  /** One call: the direction arrow, then name over number, the time, and
   *  the (i). The hairline under a row starts at the text, not at the
   *  screen edge, the way a phone's log rules its rows. */
  callRow: { flexDirection: 'row', alignItems: 'center' },
  rowPressed: { backgroundColor: colors.surfaceAlt },
  callArrow: { width: 34, alignItems: 'flex-start' },
  callMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 13,
  },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  callText: { flex: 1, gap: 2 },
  callName: { fontSize: 17, lineHeight: 23, fontWeight: '400', color: colors.text },
  callNameMissed: { color: colors.danger },
  callSub: { fontSize: 13.5, lineHeight: 18, color: colors.textMuted },
  callTime: { fontSize: 14, lineHeight: 18, color: colors.textMuted },
  infoButton: {
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoButtonGlyph: { fontSize: 13, lineHeight: 16, color: colors.text, fontWeight: '700' },
  /** A quiet heading between the call log and the text messages below it. */
  sectionLabel: { ...type.label, color: colors.textMuted, marginTop: spacing.xl, marginBottom: spacing.xs },
  smsRow: { paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  smsBody: { fontSize: 14, lineHeight: 20, color: colors.text },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 16, fontWeight: '600', color: colors.blue500 },
  contactCall: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  /** A bold section divider above the first contact of each letter, the
   *  same role the "A" / "B" headers play in a phone's own Contacts app. */
  letterHeader: { ...type.h2, fontSize: 15, fontWeight: '700', color: colors.text, marginTop: spacing.md, marginBottom: spacing.xs },
  /** The fixed A-Z strip along the right edge of the contacts list —
   *  letters with no contact are shown muted (not pressable) rather than
   *  left out, so the strip is always the same familiar full alphabet. */
  indexRail: {
    position: 'absolute',
    right: 2,
    top: spacing.sm,
    bottom: spacing.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  indexRailItem: { paddingVertical: 1, paddingHorizontal: 4 },
  indexRailLetter: { fontSize: 10.5, lineHeight: 12, fontWeight: '700', color: colors.blue500 },
  indexRailLetterMuted: { color: colors.border },
  /** The New Contact screen — a full page, not a card over the list, so it
   *  reads the same way a phone's own "New contact" screen does. */
  contactSheet: { flex: 1, backgroundColor: colors.page },
  contactSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  contactSheetCancel: { ...type.body, fontSize: 16, color: colors.textMuted },
  contactSheetTitle: { ...type.h2, fontSize: 17 },
  contactSheetDone: { ...type.body, fontSize: 16, fontWeight: '700', color: colors.blue500 },
  contactSheetDoneMuted: { color: colors.textMuted },
  contactSheetBody: { padding: spacing.xl, gap: spacing.md },
  newContactAvatarRow: { alignItems: 'center', marginBottom: spacing.md },
  newContactAvatar: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceRaised,
    alignItems: 'center',
    justifyContent: 'center',
  },
  newContactAvatarText: { fontSize: 30, fontWeight: '700' },
  /** A plain '‹' rather than a drawn glyph — same lightweight back-button
   *  convention the WhatsApp tab's own thread header already uses. */
  back: { fontSize: 32, lineHeight: 32, color: colors.text, fontWeight: '400' },
  contactDetailDelete: { color: colors.danger },
  contactDetailBody: { padding: spacing.xl, alignItems: 'center', gap: spacing.md },
  contactDetailAvatar: {
    width: 96,
    height: 96,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.md,
  },
  contactDetailAvatarText: { fontSize: 34, fontWeight: '700' },
  contactDetailName: { ...type.h2, fontSize: 22, textAlign: 'center' },
  contactDetailActions: {
    flexDirection: 'row',
    gap: spacing.xl,
    marginTop: spacing.sm,
    marginBottom: spacing.lg,
  },
  contactDetailAction: {
    alignItems: 'center',
    gap: spacing.xs,
    width: 72,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
  },
  contactDetailActionLabel: { ...type.small, color: colors.text },
  contactDetailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    width: '100%',
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
  },
  contactDetailNumberText: { gap: 2 },
  contactDetailNumber: { ...type.body, fontSize: 16, color: colors.text },
  contactDetailNumberCaption: { ...type.small, color: colors.textMuted },
  /** The three floating buttons, bottom right, stacked bottom-to-top:
   *  dial, message, and — Contacts tab only — new-contact above that. Same
   *  soft blue-100 rounded-square treatment as every other FAB in the app
   *  now (Notes, Documents, Reminders, Events, Tasks, WhatsApp) rather
   *  than each carrying its own solid color. */
  contactFab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg + (58 + spacing.md) * 2,
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  contactFabPressed: { backgroundColor: colors.blue200 },
  dialFab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  dialFabPressed: { backgroundColor: colors.blue200 },
  messageFab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg + 58 + spacing.md,
    width: 58,
    height: 58,
    borderRadius: 18,
    backgroundColor: colors.blue100,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  messageFabPressed: { backgroundColor: colors.blue200 },
  menuLayer: { flex: 1 },
  menu: {
    position: 'absolute',
    right: spacing.sm,
    minWidth: 210,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingVertical: spacing.xs,
    ...edge,
    ...shadow.soft,
  },
  filterNote: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  filterNoteText: { fontSize: 14, lineHeight: 20, color: colors.textMuted },
  filterNoteLink: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.blue500 },
  menuItem: { paddingVertical: 13, paddingHorizontal: spacing.lg },
  menuText: { fontSize: 15, color: colors.text },
  bigCallButton: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.lifted,
  },
  dialSheetBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'transparent',
  },
  dialSheet: {
    backgroundColor: colors.page,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  dialSheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  dialDisplay: { minHeight: 48, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  dialDisplayText: { fontSize: 34, lineHeight: 40, fontWeight: '400', color: colors.text, letterSpacing: 0.5 },
  dialActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
  dialSideButton: { width: 48, height: 48, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  dialSideButtonPressed: { backgroundColor: colors.surfaceRaised },
  contactRowActions: { alignItems: 'flex-end', gap: spacing.xs },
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

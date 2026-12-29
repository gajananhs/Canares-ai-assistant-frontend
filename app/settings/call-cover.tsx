import React, { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Platform, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import { personalCalls } from '../../src/api/endpoints';
import type { PersonalCallEvent, PersonalCallSettings, PersonalCallStatus } from '../../src/api/types';
import { useAuth } from '../../src/auth/AuthContext';
import { Text } from '../../src/components/Text';
import { Body, Button, ErrorNote, H2, Loading, SegmentedToggle } from '../../src/components/ui';
import { dialForwardingCode } from '../../src/lib/callForwarding';
import { storage } from '../../src/lib/storage';
import {
  describeLastResult,
  disableCallMonitor,
  enableCallMonitor,
  getCallMonitorStatus,
  requestBatteryUnrestricted,
  type CallMonitorStatus,
} from '../../src/lib/callMonitor';
import { friendlyError } from '../../src/lib/errors';
import { needsSettings, openPermissionSettings, requestPermission } from '../../src/lib/permissions';
import { useApi } from '../../src/lib/useApi';
import { Row, SettingsCard, SettingsPage, SettingsToggle, StatusPill } from '../../src/components/SettingsCommon';
import { colors, spacing, type } from '../../src/theme';

/**
 * "Missed & declined calls": the person keeps taking calls on their own
 * number, and the assistant steps in for the ones they decline or do not
 * answer.
 *
 * Two different things have to be true for that, and this screen shows both:
 *
 *  1. The ACCOUNT has it switched on, with a confirmed mobile number (the
 *     toggles here — stored on the backend, so they are the same on the web
 *     app and on the phone).
 *  2. The PHONE that carries the SIM is set up to notice those calls and tell
 *     the backend ("This phone" below — Android only, and only on that phone:
 *     a browser cannot see a phone's calls).
 *
 * With a Plivo Indian number, a declined call is handed over by the mobile
 * network diverting it to that number, without the phone's help and without a
 * call-back.
 */

const AUDIENCE_OPTIONS: { value: PersonalCallSettings['callbackAudience']; label: string }[] = [
  { value: 'everyone', label: 'Everyone' },
  { value: 'contacts_only', label: 'Saved contacts' },
];

const icon = (name: string) => <FontAwesome5 name={name} solid size={16} color={colors.text} />;

/** Why a call was not rung back, in words. Keys are the backend's reasons. */
const REASONS: Record<string, string> = {
  backup_off: 'cover was off',
  backup_turned_off: 'cover was switched off',
  missed_callback_off: 'call-backs for unanswered calls are off',
  declined_callback_off: 'call-backs for declined calls are off',
  no_caller_id: 'the caller hid their number',
  reported_late: 'the phone reported it too late',
  declined_forwarded: 'declined calls are forwarded to your assistant',
  calling_not_configured: 'the assistant has no number to call from',
  own_number: 'it was your own number',
  blocked_contact: 'the contact is blocked',
  not_a_contact: 'not a saved contact',
  international_number: 'an unknown caller from another country',
  callback_already_pending: 'a call-back to them was already waiting',
  recently_called_back: 'they were called back minutes earlier',
  daily_limit: "today's call-back limit was reached",
  user_called_back: 'you called them yourself',
  user_answered_later: 'you spoke to them yourself',
  answered_by_assistant: 'your assistant had already answered them',
  already_called: 'they had already been called',
  call_not_placed: 'the call could not be placed',
  server_was_down: 'the server was restarting',
};

function timeOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function describeEvent(event: PersonalCallEvent): string {
  switch (event.callbackStatus) {
    case 'placed':
      return 'Called back';
    case 'scheduled':
      return event.callbackDueAt ? `Calling back at ${timeOf(event.callbackDueAt).split(', ').pop()}` : 'Calling back shortly';
    case 'failed':
      return `Not called back: ${REASONS[event.callbackReason ?? ''] ?? 'the call could not be placed'}`;
    case 'skipped':
    case 'cancelled':
      return `Not called back: ${REASONS[event.callbackReason ?? ''] ?? 'not needed'}`;
    default:
      return '';
  }
}

/**
 * The network codes that forward a call, for an Indian assistant number: when
 * the person declines it ("busy"), or lets it ring out ("no reply"). The same
 * codes serve every operator. Jio rejected its *405* form for this number as
 * invalid and accepted these.
 */
function divertCodes(assistantNumber: string | null) {
  const digits = (assistantNumber ?? '').replace(/[^0-9]/g, '');
  if (!assistantNumber?.startsWith('+91') || digits.length !== 12) return null;
  return {
    declined: { on: `**67*+${digits}#`, off: '##67#' },
    missed: { on: `**61*+${digits}#`, off: '##61#' },
  };
}

type ForwardCodePair = { on: string; off: string };

/** Which forwarding switches are on, by their "on" code. */
const FORWARDING_KEY = 'canaresai.callForwarding';

/**
 * Turns forwarding on (or off) for declined and then unanswered calls. The
 * network answers each code with its own message, so the second one waits for
 * the person to say they have seen the first.
 */
function offerForwarding(
  codes: NonNullable<ReturnType<typeof divertCodes>>,
  turnOn: boolean,
  send: (pair: ForwardCodePair, on: boolean) => Promise<void>
) {
  const run = () => {
    void send(codes.declined, turnOn)
      .then(() => {
        Alert.alert(
          'One more step',
          `Press call in the dialler. When your network confirms, come back and tap Continue to ${turnOn ? 'forward' : 'stop forwarding'} unanswered calls.`,
          [{ text: 'Continue', onPress: () => void send(codes.missed, turnOn).catch(() => undefined) }]
        );
      })
      .catch(() => undefined);
  };
  Alert.alert(
    turnOn ? 'Forward calls to your assistant?' : 'Stop forwarding calls?',
    'Use the SIM that receives your calls. Your operator may charge for forwarded calls.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: turnOn ? 'Turn on' : 'Turn off', onPress: run },
    ]
  );
}

/**
 * The switch for one kind of forwarding. The mobile network holds the real
 * setting and the app cannot read it, so the switch shows what was last chosen
 * here.
 */
function ForwardSwitch({
  label,
  when,
  codes,
  value,
  onChange,
}: {
  label: string;
  when: string;
  codes: ForwardCodePair;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <>
      {Platform.OS !== 'web' ? (
        <SettingsToggle icon={icon('phone-alt')} label={label} value={value} onValueChange={onChange} isLast />
      ) : null}
      <Body muted>
        Your mobile network can pass {when} straight to your assistant, so the caller never hangs up.{' '}
        {Platform.OS !== 'web'
          ? 'The switch opens your dialler with the code filled in: press call.'
          : 'Send this code once from the phone with your SIM.'}
      </Body>
      <Row label="To turn it on" value={codes.on} />
      <Row label="To turn it off" value={codes.off} />
    </>
  );
}

export default function CallCoverSettings() {
  const router = useRouter();
  const { user, refreshUser } = useAuth();
  const data = useApi<PersonalCallStatus>(() => personalCalls.status(), []);
  const status = data.data;
  const settings = status?.settings;

  const [phone, setPhone] = useState<CallMonitorStatus>(() => getCallMonitorStatus());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permissionBlocked, setPermissionBlocked] = useState(false);

  const [forwarded, setForwarded] = useState<Record<string, boolean>>({});
  useEffect(() => {
    void storage.get(FORWARDING_KEY).then((saved) => {
      if (saved) setForwarded(JSON.parse(saved) as Record<string, boolean>);
    });
  }, []);

  /** Opens the dialler with the code, then remembers the switch position. */
  async function sendForwarding(pair: ForwardCodePair, on: boolean) {
    await dialForwardingCode(on ? pair.on : pair.off);
    setForwarded((current) => {
      const next = { ...current, [pair.on]: on };
      void storage.set(FORWARDING_KEY, JSON.stringify(next));
      return next;
    });
  }

  const forwardSwitch = (pair: ForwardCodePair, label: string, when: string) => (
    <ForwardSwitch
      label={label}
      when={when}
      codes={pair}
      value={forwarded[pair.on] === true}
      onChange={(on) => void sendForwarding(pair, on).catch(() => setError('Could not open the dialler.'))}
    />
  );

  const refreshPhone = useCallback(() => setPhone(getCallMonitorStatus()), []);
  const reload = data.reload;

  // Coming back from Android's permission/battery screens, or from confirming
  // the number, changes what is true here without anything on this screen
  // having been pressed.
  useFocusEffect(
    useCallback(() => {
      refreshPhone();
      void reload({ silent: true });
    }, [refreshPhone, reload])
  );
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshPhone();
    });
    return () => subscription.remove();
  }, [refreshPhone]);

  const confirmed = Boolean(status?.phoneVerified && status.phoneNumber);
  const enabled = Boolean(settings?.personalCallBackupEnabled);
  const permissionsGranted = phone.phoneStatePermission && phone.callLogPermission;
  const reporting = phone.supported && phone.enabled && permissionsGranted;
  const codes = divertCodes(status?.assistantNumber ?? null);

  /** Saves one setting; false (with the toggle put back) if the server refused it. */
  async function save(patch: Partial<PersonalCallSettings>, key: string): Promise<boolean> {
    if (!status) return false;
    setError(null);
    setBusy(key);
    const before = status;
    data.setData({ ...status, settings: { ...status.settings, ...patch } }); // optimistic
    try {
      data.setData(await personalCalls.updateSettings(patch));
      return true;
    } catch (err) {
      data.setData(before);
      setError(friendlyError(err, 'Could not save that. Try again.'));
      return false;
    } finally {
      setBusy(null);
    }
  }

  /** Asks Android for the two permissions, then hands the phone its reporting token. */
  async function setUpThisPhone(): Promise<boolean> {
    setError(null);
    setBusy('phone');
    try {
      const permission = await requestPermission('callMonitoring');
      setPermissionBlocked(needsSettings(permission));
      if (permission.status !== 'granted') return false;
      await enableCallMonitor();
      return true;
    } catch (err) {
      setError(friendlyError(err, 'Could not set this phone up. Try again.'));
      return false;
    } finally {
      refreshPhone();
      void reload({ silent: true });
      setBusy(null);
    }
  }

  async function stopThisPhone() {
    setBusy('phone');
    await disableCallMonitor();
    refreshPhone();
    await reload({ silent: true });
    setBusy(null);
  }

  async function toggleCover(next: boolean) {
    if (next && !confirmed) {
      router.push({ pathname: '/verify-phone', params: { from: 'settings' } });
      return;
    }
    // Unanswered calls are forwarded, never rung back.
    if (!(await save({ personalCallBackupEnabled: next, missedCallbackEnabled: false }, 'cover'))) return;
    // Switching it on from the phone itself sets the phone up in the same
    // step; switching it off stops the phone reporting too.
    if (next && phone.supported && !reporting) await setUpThisPhone();
    if (!next && phone.supported && phone.enabled) await stopThisPhone();
    if (Platform.OS === 'android' && codes) offerForwarding(codes, next, sendForwarding);
    void refreshUser().catch(() => undefined);
  }

  if (data.loading && !status) {
    return (
      <SettingsPage title="Missed &amp; declined calls">
        <Loading />
      </SettingsPage>
    );
  }

  return (
    <SettingsPage title="Missed &amp; declined calls">
      <ErrorNote message={error ?? data.error} />

      <SettingsCard>
        <Body muted>
          Keep taking calls on your own number. When you decline one or don&rsquo;t pick up, your assistant speaks to
          the caller for you and sends you a summary.
        </Body>
        <View style={styles.gap}>
          <SettingsToggle
            icon={icon('phone-slash')}
            label="Cover my calls"
            value={enabled}
            onValueChange={(v) => void toggleCover(v)}
            disabled={busy !== null || !status}
            isLast
          />
        </View>
        <Row label="Your mobile number" value={status?.phoneNumber ?? user?.phoneNumber ?? 'Not added'} />
        <View style={styles.inline}>
          <StatusPill text={confirmed ? 'Confirmed' : 'Not confirmed'} tone={confirmed ? 'good' : 'warn'} />
          <Button
            title={confirmed ? 'Change number' : 'Confirm number'}
            variant="link"
            onPress={() => router.push({ pathname: '/verify-phone', params: { from: 'settings' } })}
          />
        </View>
        {status && !status.callingConfigured ? (
          <View style={styles.gap}>
            <StatusPill text="Assistant has no phone number yet" tone="warn" />
            <Body muted>
              Calling people back needs a Twilio number on the server (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and
              TWILIO_PHONE_NUMBER). Until then missed calls are recorded here but nobody is called back.
            </Body>
          </View>
        ) : status?.callbackNumber && !(status.declinedForwarded && codes) ? (
          <Row label="Assistant calls back from" value={status.callbackNumber} />
        ) : null}
      </SettingsCard>

      {codes ? (
        <SettingsCard>
          <H2>When you don&rsquo;t answer</H2>
          {forwardSwitch(codes.missed, 'Forward unanswered calls', 'an unanswered call')}
        </SettingsCard>
      ) : null}

      <SettingsCard>
        <H2>When you decline</H2>
        {status?.declinedForwarded && codes ? (
          <>
            <Row label="Forwarded to your assistant at" value={status.assistantNumber ?? ''} />
            {forwardSwitch(codes.declined, 'Forward declined calls', 'a declined call')}
            <StatusPill text="Turn forwarding on before relying on this" tone="warn" />
            <Body muted>
              Declined callers are not rung back. Until forwarding is on, they hear nothing from your assistant. To
              test it, call yourself from another phone and decline.
            </Body>
          </>
        ) : (
          <>
            <SettingsToggle
              icon={icon('phone-alt')}
              label="Call the person back right away"
              value={settings?.declinedCallbackEnabled !== false}
              onValueChange={(v) => void save({ declinedCallbackEnabled: v }, 'declined')}
              disabled={busy !== null || !enabled}
              isLast
            />
            <Body muted>
              About 20 seconds after you decline, your assistant rings the caller and says it is returning their call.
            </Body>

            <View style={styles.divider} />
            <Text style={styles.subheading}>Or answer on the same call</Text>
            {codes ? (
              forwardSwitch(codes.declined, 'Forward declined calls', 'a declined call')
            ) : (
              <Body muted>
                Mobile networks in India divert calls to a 10-digit Indian number.{' '}
                {status?.assistantNumber
                  ? `Your assistant's number (${status.assistantNumber}) is not one, so both kinds of call are handled by call-backs. Add a Plivo Indian number on the server to have them answered directly.`
                  : 'Your assistant has no number yet, so calls are handled by call-backs once it does.'}
              </Body>
            )}
          </>
        )}
      </SettingsCard>

      {status?.declinedForwarded && codes ? null : (
        <SettingsCard>
          <H2>Who gets a call back</H2>
          <SegmentedToggle
            options={AUDIENCE_OPTIONS}
            value={settings?.callbackAudience ?? 'everyone'}
            onChange={(v) => void save({ callbackAudience: v }, 'audience')}
          />
          <View style={styles.afterControl} />
          <Body muted>
            Saved contacts are the ones on the Calls tab. Never called back: a contact you have blocked, a caller who
            hides their number, and a caller from another country unless they are a saved contact (returning a missed
            call from abroad is a common scam). One caller is rung back at most once every ten minutes.
          </Body>
        </SettingsCard>
      )}

      <SettingsCard>
        <H2>This phone</H2>
        {!phone.supported ? (
          <Body muted>
            {Platform.OS === 'android'
              ? 'This version of the app cannot notice missed calls. Install the latest build to use call-backs.'
              : 'Call-backs need the Android app, signed in to this account, on the phone that has your SIM: only that phone can see which calls you missed. The settings above apply to it as soon as it is set up.'}
          </Body>
        ) : (
          <>
            <Body muted>
              To notice a call you missed or declined, the app reads this phone&rsquo;s call state and, from the call
              log, the number, time and type of each call, and sends those to your CanaresAI server. Only missed and
              declined calls are kept; the others just cancel a call-back that is no longer needed. It never listens
              to or records a call.
            </Body>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Phone and call log access</Text>
              <StatusPill
                text={permissionsGranted ? 'Allowed' : permissionBlocked ? 'Blocked' : 'Not allowed'}
                tone={permissionsGranted ? 'good' : permissionBlocked ? 'bad' : 'warn'}
              />
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Reporting calls</Text>
              <StatusPill text={reporting ? 'On' : 'Off'} tone={reporting ? 'good' : 'warn'} />
            </View>
            <View style={styles.statusRow}>
              <Text style={styles.statusLabel}>Runs in the background</Text>
              <StatusPill
                text={phone.batteryUnrestricted ? 'Unrestricted' : 'May be delayed'}
                tone={phone.batteryUnrestricted ? 'good' : 'warn'}
              />
            </View>
            {describeLastResult(phone) ? <Body muted>{describeLastResult(phone)}</Body> : null}

            <View style={styles.inline}>
              {!reporting ? (
                permissionBlocked ? (
                  <Button title="Open Settings" variant="secondary" size="small" onPress={() => void openPermissionSettings()} />
                ) : (
                  <Button
                    title="Set up this phone"
                    size="small"
                    loading={busy === 'phone'}
                    disabled={!confirmed || !enabled}
                    onPress={() => void setUpThisPhone()}
                  />
                )
              ) : (
                <Button title="Stop on this phone" variant="secondary" size="small" loading={busy === 'phone'} onPress={() => void stopThisPhone()} />
              )}
              {!phone.batteryUnrestricted ? (
                <Button
                  title="Allow background activity"
                  variant="secondary"
                  size="small"
                  onPress={() =>
                    void requestBatteryUnrestricted(
                      Constants.expoConfig?.android?.package ?? 'com.canares.aiassistant'
                    )
                  }
                />
              ) : null}
            </View>
            {!confirmed || !enabled ? (
              <Body muted>Switch &ldquo;Cover my calls&rdquo; on first.</Body>
            ) : null}
            <Body muted>
              Some phones (Xiaomi, Oppo, Vivo, Realme) also need &ldquo;Autostart&rdquo; allowed for this app in the
              phone&rsquo;s own settings, or they will not wake it for a call.
            </Body>
          </>
        )}
        {status?.device ? (
          <Row
            label="Set up on"
            value={`${status.device.label ?? 'Android phone'}${
              status.device.lastEventAt ? ` · last call ${timeOf(status.device.lastEventAt)}` : ''
            }`}
          />
        ) : null}
      </SettingsCard>

      {status && status.recentEvents.length > 0 ? (
        <SettingsCard>
          <H2>Recent calls</H2>
          {status.recentEvents
            .filter((event) => event.type === 'missed' || event.type === 'declined')
            .slice(0, 8)
            .map((event) => (
              <View key={event.id} style={styles.event}>
                <Text style={styles.eventTitle}>
                  {event.type === 'missed' ? 'Missed' : 'Declined'} · {event.phoneNumber ?? 'Hidden number'}
                </Text>
                <Text style={styles.eventMeta}>
                  {timeOf(event.occurredAt)}
                  {describeEvent(event) ? ` — ${describeEvent(event)}` : ''}
                </Text>
              </View>
            ))}
        </SettingsCard>
      ) : null}
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  gap: { marginTop: spacing.sm, gap: spacing.sm },
  inline: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm },
  afterControl: { height: spacing.sm },
  divider: { height: 1, backgroundColor: colors.borderSoft, marginVertical: spacing.md },
  subheading: { ...type.body, color: colors.text, fontWeight: '600', marginBottom: spacing.xs },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
  },
  statusLabel: { ...type.small, color: colors.text, flexShrink: 1 },
  event: { paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.borderSoft },
  eventTitle: { ...type.small, color: colors.text, fontWeight: '600' },
  eventMeta: { ...type.small, color: colors.textMuted, marginTop: 2 },
});

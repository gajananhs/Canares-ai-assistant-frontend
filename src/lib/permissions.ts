/**
 * Centralized permission management — the single place that checks or
 * requests an OS/browser permission, on either platform.
 *
 * This app needs three real permissions for everyday use:
 *  - 'notifications' (POST_NOTIFICATIONS on Android 13+, Notification API on
 *    web) — used by pushNotifications.ts / webPush.ts.
 *  - 'microphone' (RECORD_AUDIO on Android, the Web Speech API's implicit
 *    mic prompt on web) — used by nativeVoice.ts / speech.ts.
 *  - 'contacts' (READ_CONTACTS on Android, unsupported on web — there is no
 *    browser contacts API worth relying on) — used to pick who to call from
 *    the device's own address book on the Calls tab.
 *
 *
 * And one that only "Missed & declined calls" uses, asked for only when the
 * person switches that feature on (never at first launch):
 *  - 'callMonitoring' (READ_PHONE_STATE + READ_CALL_LOG on Android,
 *    unsupported everywhere else) — lets the app notice a call on this
 *    phone's SIM that was missed or declined, so the assistant can ring the
 *    caller back. See src/lib/callMonitor.ts, which owns the details.
 *
 * Deliberately NOT here: CALL_PHONE. Outbound calling in this app goes
 * through the backend's Twilio integration (POST /calls/outbound) — the
 * phone never places a native call itself, so that permission would do
 * nothing. If the app ever adds a native dial-from-the-phone feature, add a
 * 'callPhone' kind here then.
 *
 * `PermissionKind` is deliberately a closed union: per the Phase 1/2 audit,
 * nothing else this app does (document picking, storage, camera — there is
 * no camera use anywhere in the app) needs a runtime permission at all, and
 * Android's "normal" permissions (INTERNET, VIBRATE) can never show a
 * dialog for any app, by OS design — so there is nothing to add here for
 * them. Adding a kind this service doesn't know about is a type error, not
 * a runtime surprise.
 *
 * Every function here is safe to call on web — each one degrades to the
 * right web-equivalent (or 'unsupported') rather than throwing, so callers
 * (including code shared between platforms) never need their own
 * Platform.OS branch just to ask "do I have this permission".
 */
import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import Constants, { AppOwnership, ExecutionEnvironment } from 'expo-constants';
import { checkCallMonitorPermissions, requestCallMonitorPermissions } from './callMonitor';
import { detectSpeech } from './speech';

/**
 * True only inside the Expo Go client app — false in a real dev-client or
 * production build, where `expo-speech-recognition`'s native module is
 * actually compiled in.
 *
 * `executionEnvironment` is the primary signal: it is 'storeClient' in Expo
 * Go, and 'standalone' in any build EAS makes from this project (preview and
 * production alike). The one case where 'storeClient' doesn't mean Expo Go
 * is an `expo-dev-client` development build — this project has no
 * `expo-dev-client` dependency and no `developmentClient` build profile, so
 * that case doesn't arise here; if a dev-client profile is ever added, this
 * check needs revisiting.
 *
 * `expoGoConfig` was tried first and dropped: its doc comment calls it
 * non-deprecated and Expo-Go-only, but the actual getter returns the
 * embedded manifest object (truthy) for ANY build that isn't using EAS
 * Update — which this project isn't (no `updates`/`runtimeVersion` in
 * app.config.js) — so it read true in real preview/production installs too,
 * which is exactly why the mic always answered "needs the full app build"
 * even inside the full app build. `appOwnership` is kept only as a last
 * fallback for older/edge SDK combinations; per Expo's own changelog
 * ("Remove most of Constants.appOwnership") it may not be populated at all.
 *
 * Expo Go ships only the standard Expo SDK's own native modules, never a
 * third-party one like this, so loading it there always throws "Cannot
 * find native module 'ExpoSpeechRecognition'" — checked for up front so
 * the app degrades to 'unsupported' instead of surfacing that as an error.
 */
export function isExpoGo(): boolean {
  return (
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    Constants.appOwnership === AppOwnership.Expo
  );
}

export type PermissionKind = 'notifications' | 'microphone' | 'contacts' | 'callMonitoring';

/**
 * One Android notification channel per category, so a person can mute/tune
 * "Calls" without losing "Reminders", and each kind can carry its own
 * importance/sound (a missed-call alert should interrupt more insistently
 * than a reminder). The backend tags each Expo push message's `channelId`
 * with one of these exact ids (notifications.service.js) — the id strings
 * must match on both sides; Android resolves the channel by id, not name.
 * `'default'` is the fallback for anything that doesn't set one.
 */
export const ANDROID_NOTIFICATION_CHANNELS = {
  default: { name: 'General', importance: 'HIGH' as const },
  reminders: { name: 'Reminders', importance: 'HIGH' as const },
  events: { name: 'Calendar events', importance: 'HIGH' as const },
  calls: { name: 'Calls', importance: 'MAX' as const },
  important: { name: 'Important alerts', importance: 'MAX' as const },
} as const;

/**
 * Creates every channel above, idempotently (Android no-ops on an unchanged
 * channel id, so calling this on every permission grant is safe). Android
 * requires channels to exist before a notification of any kind can show, so
 * this runs right before the OS permission prompt itself.
 */
async function ensureAndroidNotificationChannels(
  Notifications: typeof import('expo-notifications')
): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Promise.all(
    Object.entries(ANDROID_NOTIFICATION_CHANNELS).map(([id, { name, importance }]) =>
      Notifications.setNotificationChannelAsync(id, {
        name,
        importance: Notifications.AndroidImportance[importance],
        sound: 'default',
      })
    )
  );
}

export type PermissionStatus =
  /** Usable right now. */
  | 'granted'
  /** Not granted yet, but requesting it can still show a dialog. */
  | 'denied'
  /** Not granted, and the OS/browser will no longer show a dialog — only
   *  Settings (or, on web, the browser's own site settings) can change it. */
  | 'blocked'
  /** This platform/browser has no such permission at all (e.g. Safari has
   *  no Web Speech API, so 'microphone' there is simply unsupported). */
  | 'unsupported'
  /** Status couldn't be determined without actually requesting (some
   *  browsers expose no way to read permission state ahead of time). Treat
   *  this the same as 'denied' for UI purposes — it's safe to request. */
  | 'unknown';

export interface PermissionCheckResult {
  kind: PermissionKind;
  status: PermissionStatus;
  /** True when calling requestPermission() could still show a dialog. */
  canAskAgain: boolean;
}

interface ExpoLikePermissionResponse {
  granted: boolean;
  canAskAgain: boolean;
  status: string;
}

function fromExpoResponse(kind: PermissionKind, response: ExpoLikePermissionResponse): PermissionCheckResult {
  if (response.granted) return { kind, status: 'granted', canAskAgain: true };
  if (!response.canAskAgain) return { kind, status: 'blocked', canAskAgain: false };
  return { kind, status: 'denied', canAskAgain: true };
}

function unsupported(kind: PermissionKind): PermissionCheckResult {
  return { kind, status: 'unsupported', canAskAgain: false };
}

function unknown(kind: PermissionKind): PermissionCheckResult {
  return { kind, status: 'unknown', canAskAgain: true };
}

// ---------------------------------------------------------------- notifications

async function checkNotifications(): Promise<PermissionCheckResult> {
  if (Platform.OS === 'web') {
    if (typeof Notification === 'undefined') return unsupported('notifications');
    if (Notification.permission === 'granted') return { kind: 'notifications', status: 'granted', canAskAgain: true };
    if (Notification.permission === 'default') return { kind: 'notifications', status: 'denied', canAskAgain: true };
    // 'denied': re-calling requestPermission() silently returns 'denied' again
    // with no dialog — from the page's point of view that's permanent until
    // the person changes it in the browser's own site settings.
    return { kind: 'notifications', status: 'blocked', canAskAgain: false };
  }

  try {
    const Notifications = await import('expo-notifications');
    return fromExpoResponse('notifications', await Notifications.getPermissionsAsync());
  } catch {
    return unknown('notifications');
  }
}

async function requestNotifications(): Promise<PermissionCheckResult> {
  const current = await checkNotifications();
  if (current.status !== 'denied' && current.status !== 'unknown') return current;

  if (Platform.OS === 'web') {
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') return { kind: 'notifications', status: 'granted', canAskAgain: true };
      return { kind: 'notifications', status: 'blocked', canAskAgain: false };
    } catch {
      return unknown('notifications');
    }
  }

  try {
    const Notifications = await import('expo-notifications');
    // Android needs its channels to exist before a notification of any kind
    // can actually show, even though channel setup isn't itself part of the
    // permission dance — see pushNotifications.ts for why there's one per
    // category rather than a single 'default'.
    await ensureAndroidNotificationChannels(Notifications);
    return fromExpoResponse('notifications', await Notifications.requestPermissionsAsync());
  } catch {
    return unknown('notifications');
  }
}

// ------------------------------------------------------------------ microphone

/** Best-effort only: the Permissions API (and the 'microphone' name specifically)
 *  isn't available in every browser (notably Safari), so a failure here just
 *  means "ask when the user tries to use it" rather than a real error. */
async function webMicrophoneQueryState(): Promise<'granted' | 'denied' | 'prompt' | null> {
  try {
    const nav = navigator as Navigator & {
      permissions?: { query(opts: { name: string }): Promise<{ state: 'granted' | 'denied' | 'prompt' }> };
    };
    if (!nav.permissions?.query) return null;
    const result = await nav.permissions.query({ name: 'microphone' });
    return result.state;
  } catch {
    return null;
  }
}

async function checkMicrophone(): Promise<PermissionCheckResult> {
  if (Platform.OS === 'web') {
    if (!detectSpeech().canListen) return unsupported('microphone');
    const state = await webMicrophoneQueryState();
    if (state === 'granted') return { kind: 'microphone', status: 'granted', canAskAgain: true };
    if (state === 'denied') return { kind: 'microphone', status: 'blocked', canAskAgain: false };
    if (state === 'prompt') return { kind: 'microphone', status: 'denied', canAskAgain: true };
    return unknown('microphone'); // Permissions API unavailable (e.g. Safari)
  }

  if (isExpoGo()) return unsupported('microphone');

  try {
    // Combined mic + (on iOS) speech-recognizer permission — matches what
    // nativeVoice.ts already requests, so checking and requesting always
    // agree on what "granted" means.
    const { ExpoSpeechRecognitionModule } = await import('expo-speech-recognition');
    return fromExpoResponse('microphone', await ExpoSpeechRecognitionModule.getPermissionsAsync());
  } catch {
    return unknown('microphone');
  }
}

async function requestMicrophone(): Promise<PermissionCheckResult> {
  const current = await checkMicrophone();
  if (current.status !== 'denied' && current.status !== 'unknown') return current;

  if (Platform.OS === 'web') {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      // No pre-flight possible on this browser — it will prompt the moment
      // speech.ts actually starts listening instead. Nothing to do here.
      return unknown('microphone');
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return { kind: 'microphone', status: 'granted', canAskAgain: true };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        return { kind: 'microphone', status: 'blocked', canAskAgain: false };
      }
      return unknown('microphone');
    }
  }

  try {
    const { ExpoSpeechRecognitionModule } = await import('expo-speech-recognition');
    return fromExpoResponse('microphone', await ExpoSpeechRecognitionModule.requestPermissionsAsync());
  } catch {
    return unknown('microphone');
  }
}

// --------------------------------------------------------------------- contacts

async function checkContacts(): Promise<PermissionCheckResult> {
  if (Platform.OS === 'web') return unsupported('contacts');
  try {
    // expo-contacts (SDK 58) deprecated the old functional API on the
    // package's main entry point in favor of a new class-based one — calling
    // getPermissionsAsync/getContactsAsync from 'expo-contacts' now throws
    // instead of just warning. 'expo-contacts/legacy' keeps the exact same
    // functional API (getPermissionsAsync, requestPermissionsAsync,
    // getContactsAsync, Fields) this file and calls.tsx already use.
    const Contacts = await import('expo-contacts/legacy');
    return fromExpoResponse('contacts', await Contacts.getPermissionsAsync());
  } catch {
    return unknown('contacts');
  }
}

async function requestContacts(): Promise<PermissionCheckResult> {
  const current = await checkContacts();
  if (current.status !== 'denied' && current.status !== 'unknown') return current;
  try {
    const Contacts = await import('expo-contacts/legacy');
    return fromExpoResponse('contacts', await Contacts.requestPermissionsAsync());
  } catch {
    return unknown('contacts');
  }
}

// --------------------------------------------------------------- call monitoring

async function checkCallMonitoring(): Promise<PermissionCheckResult> {
  const state = await checkCallMonitorPermissions().catch(() => 'unsupported' as const);
  if (state === 'unsupported') return unsupported('callMonitoring');
  if (state === 'granted') return { kind: 'callMonitoring', status: 'granted', canAskAgain: true };
  // Android only reveals "will not ask again" in answer to a request, so an
  // ungranted permission reads as plain 'denied' until one has been made.
  return { kind: 'callMonitoring', status: 'denied', canAskAgain: true };
}

async function requestCallMonitoring(): Promise<PermissionCheckResult> {
  const current = await checkCallMonitoring();
  if (current.status !== 'denied') return current;
  const state = await requestCallMonitorPermissions().catch(() => 'denied' as const);
  if (state === 'granted') return { kind: 'callMonitoring', status: 'granted', canAskAgain: true };
  if (state === 'blocked') return { kind: 'callMonitoring', status: 'blocked', canAskAgain: false };
  if (state === 'unsupported') return unsupported('callMonitoring');
  return { kind: 'callMonitoring', status: 'denied', canAskAgain: true };
}

// --------------------------------------------------------------------- public

const CHECKERS: Record<PermissionKind, () => Promise<PermissionCheckResult>> = {
  notifications: checkNotifications,
  microphone: checkMicrophone,
  contacts: checkContacts,
  callMonitoring: checkCallMonitoring,
};

const REQUESTERS: Record<PermissionKind, () => Promise<PermissionCheckResult>> = {
  notifications: requestNotifications,
  microphone: requestMicrophone,
  contacts: requestContacts,
  callMonitoring: requestCallMonitoring,
};

/** Reads current status without ever showing a dialog. */
export async function checkPermission(kind: PermissionKind): Promise<PermissionCheckResult> {
  return CHECKERS[kind]();
}

/** Checks every permission this app uses — e.g. for a Settings screen that
 *  lists them all at once. */
export async function checkAllPermissions(): Promise<PermissionCheckResult[]> {
  return Promise.all((Object.keys(CHECKERS) as PermissionKind[]).map((kind) => CHECKERS[kind]()));
}

/**
 * Requests a permission, but only actually shows a dialog when there's a
 * dialog to show: already-granted and already-blocked are both returned
 * as-is. A 'blocked' permission can only change via openPermissionSettings()
 * — re-requesting it does nothing (or, on some Android OEMs, something
 * confusing), so this never tries.
 */
export async function requestPermission(kind: PermissionKind): Promise<PermissionCheckResult> {
  return REQUESTERS[kind]();
}

export function needsSettings(result: PermissionCheckResult): boolean {
  return result.status === 'blocked';
}

/** Opens the OS Settings screen for this app. No-op on web — there is no
 *  such screen; the person manages site permissions in the browser itself. */
export async function openPermissionSettings(): Promise<void> {
  if (Platform.OS === 'web') return;
  await Linking.openSettings();
}

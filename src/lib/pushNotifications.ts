/**
 * Expo push registration — native only. Web push is a separate undertaking
 * (a service worker plus a VAPID key) that this does not attempt; on web
 * this module's one export is a no-op, so callers can import it
 * unconditionally the way speech.ts is.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { notifications as notificationsApi } from '../api/endpoints';
import { checkPermission, requestPermission, type PermissionCheckResult } from './permissions';
import { STORAGE_KEYS, storage } from './storage';

export interface PushRegistrationResult {
  token: string | null;
  /** Why it didn't happen, for a one-line status rather than a silent no-op. */
  reason?: 'web' | 'simulator' | 'permission_denied' | 'permission_blocked' | 'no_project_id' | 'error';
  /**
   * The real error message when reason is 'error', surfaced so a failure here
   * is diagnosable from the device itself instead of requiring adb logcat (a
   * release build strips console/JS logging, but this travels through normal
   * React state same as any other UI text).
   */
  detail?: string;
}

function describeError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function reasonForStatus(status: PermissionCheckResult['status']): PushRegistrationResult['reason'] {
  return status === 'blocked' ? 'permission_blocked' : 'permission_denied';
}

/** Shared tail: once permission is confirmed granted, mint and upload the Expo push token. */
async function fetchAndRegisterToken(Notifications: typeof import('expo-notifications')): Promise<PushRegistrationResult> {
  // Requires `eas init` to have set this; there is no way to mint one from
  // here, since it is tied to the developer's own Expo account.
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
  if (!projectId) return { token: null, reason: 'no_project_id' };

  try {
    const tokenResponse = await Notifications.getExpoPushTokenAsync({ projectId });
    const token = tokenResponse.data;
    await notificationsApi.registerPushToken({ token, platform: Platform.OS as 'ios' | 'android' });
    // Remembered so sign-out can unregister this exact token (see
    // unregisterCurrentPushToken) without having to mint a fresh one just to
    // learn its value — Expo tokens don't rotate on every call, but the
    // backend's own copy would otherwise outlive the session that created it.
    await storage.set(STORAGE_KEYS.pushToken, token);
    return { token };
  } catch (err) {
    return { token: null, reason: 'error', detail: describeError(err) };
  }
}

/**
 * Deactivates this device's push token on the backend and forgets it
 * locally. Call on sign-out (and anywhere else a device should stop
 * receiving this account's pushes) — never on every launch, since an
 * account the person is still signed into should keep receiving pushes.
 * Best-effort: if the backend call fails (offline, token already gone),
 * the local record is still cleared so a future sign-in starts clean.
 */
export async function unregisterCurrentPushToken(): Promise<void> {
  if (Platform.OS === 'web') return;
  const token = await storage.get(STORAGE_KEYS.pushToken);
  if (!token) return;
  try {
    await notificationsApi.unregisterPushToken(token);
  } catch {
    /* best-effort — still clear locally below */
  } finally {
    await storage.remove(STORAGE_KEYS.pushToken);
  }
}

/**
 * Whether this device currently holds a push token it believes is
 * registered with the backend — set only after a successful
 * registerPushToken() call (see fetchAndRegisterToken), cleared on
 * sign-out. This is "device registration status" for the Settings screen:
 * distinct from, and not inferred from, the OS permission being granted.
 */
export async function hasLocallyRegisteredPushToken(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return Boolean(await storage.get(STORAGE_KEYS.pushToken));
}

/**
 * Requests notification permission (via permissions.ts, the one place that
 * decides granted/denied/blocked) and registers this device's Expo push
 * token with the backend. This is the one path that can show the real OS
 * permission dialog — call it only from a deliberate user action (the
 * permission-onboarding screen's "Allow notifications" button, or Settings'
 * "Enable push notifications" button), never automatically on app start:
 * re-prompting on every launch is exactly what requestPermission() is built
 * to avoid once a choice has been made, but it still shows the dialog for an
 * undecided ('denied', never yet asked) status, which an automatic caller
 * has no business triggering outside those two explicit entry points.
 */
export async function registerForPushNotifications(): Promise<PushRegistrationResult> {
  if (Platform.OS === 'web') return { token: null, reason: 'web' };

  try {
    // Native-only package; importing it at module scope would break the web
    // bundle, so it's loaded lazily here instead.
    const { default: Device } = await import('expo-device');
    if (!Device.isDevice) return { token: null, reason: 'simulator' };

    const Notifications = await import('expo-notifications');
    const result = await requestPermission('notifications');
    if (result.status !== 'granted') return { token: null, reason: reasonForStatus(result.status) };

    return await fetchAndRegisterToken(Notifications);
  } catch (err) {
    // Previously nothing here caught a failure from the dynamic imports or
    // requestPermission() itself (fetchAndRegisterToken already guards its
    // own work, but this function didn't guard the steps before it) — so a
    // native-level throw (e.g. expo-notifications' Android init failing,
    // which can happen if Firebase isn't wired up correctly) propagated all
    // the way out of the Settings screen's button handler with nothing to
    // catch it. In a release build that meant the button appeared to do
    // nothing at all: no status text, no crash, no visible sign of failure.
    // Converting it to a known reason restores the one thing the UI relies
    // on — that this always resolves to a result, never throws.
    return { token: null, reason: 'error', detail: describeError(err) };
  }
}

/**
 * The app-start / token-refresh counterpart: re-registers the push token
 * (Expo tokens can rotate) without ever showing a permission dialog. If
 * notifications aren't granted yet, this does nothing — silently, not even
 * a status to show — because only a person tapping an explicit "enable"
 * button should ever trigger that prompt. Safe, and intended, to call on
 * every app launch.
 */
export async function refreshPushRegistrationIfGranted(): Promise<PushRegistrationResult> {
  if (Platform.OS === 'web') return { token: null, reason: 'web' };

  try {
    const { default: Device } = await import('expo-device');
    if (!Device.isDevice) return { token: null, reason: 'simulator' };

    const current = await checkPermission('notifications');
    if (current.status !== 'granted') return { token: null, reason: reasonForStatus(current.status) };

    const Notifications = await import('expo-notifications');
    return await fetchAndRegisterToken(Notifications);
  } catch (err) {
    // Same guard as registerForPushNotifications above — this one runs
    // automatically on every app launch with nothing watching for a thrown
    // exception at the call site, so a native-level failure here must not
    // propagate any further than this function.
    return { token: null, reason: 'error', detail: describeError(err) };
  }
}

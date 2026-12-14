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

export interface PushRegistrationResult {
  token: string | null;
  /** Why it didn't happen, for a one-line status rather than a silent no-op. */
  reason?: 'web' | 'simulator' | 'permission_denied' | 'permission_blocked' | 'no_project_id' | 'error';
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
    return { token };
  } catch {
    return { token: null, reason: 'error' };
  }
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

  // Native-only package; importing it at module scope would break the web
  // bundle, so it's loaded lazily here instead.
  const { default: Device } = await import('expo-device');
  if (!Device.isDevice) return { token: null, reason: 'simulator' };

  const Notifications = await import('expo-notifications');
  const result = await requestPermission('notifications');
  if (result.status !== 'granted') return { token: null, reason: reasonForStatus(result.status) };

  return fetchAndRegisterToken(Notifications);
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

  const { default: Device } = await import('expo-device');
  if (!Device.isDevice) return { token: null, reason: 'simulator' };

  const current = await checkPermission('notifications');
  if (current.status !== 'granted') return { token: null, reason: reasonForStatus(current.status) };

  const Notifications = await import('expo-notifications');
  return fetchAndRegisterToken(Notifications);
}

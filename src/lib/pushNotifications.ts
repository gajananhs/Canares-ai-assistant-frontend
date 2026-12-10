/**
 * Expo push registration — native only. Web push is a separate undertaking
 * (a service worker plus a VAPID key) that this does not attempt; on web
 * this module's one export is a no-op, so callers can import it
 * unconditionally the way speech.ts is.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { notifications as notificationsApi } from '../api/endpoints';

export interface PushRegistrationResult {
  token: string | null;
  /** Why it didn't happen, for a one-line status rather than a silent no-op. */
  reason?: 'web' | 'simulator' | 'permission_denied' | 'no_project_id' | 'error';
}

/**
 * Requests notification permission and registers this device's Expo push
 * token with the backend. Safe to call every time the app starts — Expo
 * returns the same token for the same install, and the backend registration
 * endpoint is an upsert.
 */
export async function registerForPushNotifications(): Promise<PushRegistrationResult> {
  if (Platform.OS === 'web') return { token: null, reason: 'web' };

  // Both are native-only packages; importing them at module scope would
  // break the web bundle, so they are loaded lazily here instead.
  const [{ default: Device }, Notifications] = await Promise.all([
    import('expo-device'),
    import('expo-notifications'),
  ]);

  if (!Device.isDevice) return { token: null, reason: 'simulator' };

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  let status = existing.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== 'granted') return { token: null, reason: 'permission_denied' };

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

/**
 * Web Push registration — web only, the browser-tab counterpart to
 * pushNotifications.ts's native Expo registration. On native this module's
 * one export is a no-op, so callers can import it unconditionally the way
 * pushNotifications.ts and speech.ts are.
 *
 * IMPORTANT LIMITATION: this can only make the browser show a visual/
 * system-sound notification while the tab is closed or backgrounded — a
 * service worker has no window, so it cannot call window.speechSynthesis.
 * Spoken announcements still need the tab open, same as before; see
 * sw.js and NotificationAlerts.tsx.
 */
import { Platform } from 'react-native';
import { notifications as notificationsApi } from '../api/endpoints';

export interface WebPushRegistrationResult {
  subscribed: boolean;
  reason?: 'not_web' | 'unsupported' | 'permission_denied' | 'not_configured' | 'error';
}

function urlBase64ToUint8Array(base64Url: string): BufferSource {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return buffer;
}

/**
 * Registers the service worker and subscribes it to push, if not already
 * subscribed. Safe to call every time the web app starts — re-subscribing
 * with the same keys is a no-op at the browser level, and the backend
 * registration endpoint is an upsert keyed by endpoint.
 */
export async function registerForWebPush(): Promise<WebPushRegistrationResult> {
  if (Platform.OS !== 'web') return { subscribed: false, reason: 'not_web' };
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { subscribed: false, reason: 'unsupported' };
  }

  let permission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }
  if (permission !== 'granted') return { subscribed: false, reason: 'permission_denied' };

  try {
    const { publicKey } = await notificationsApi.webPushPublicKey();
    if (!publicKey) return { subscribed: false, reason: 'not_configured' };

    const registration = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;

    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const json = subscription.toJSON() as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      expirationTime?: number | null;
    };
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { subscribed: false, reason: 'error' };
    }

    await notificationsApi.registerWebPushSubscription({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      expirationTime: json.expirationTime ?? null,
    });
    return { subscribed: true };
  } catch {
    return { subscribed: false, reason: 'error' };
  }
}

import React, { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { router } from 'expo-router';
import { notifications as notificationsApi, reminders as remindersApi } from '../api/endpoints';
import { entityId } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { ensureNativeAlarm, syncNativeAlarms } from '../lib/nativeAlarm';
import { expandSimpleRecurrence } from '../lib/recurrence';
import { refreshPushRegistrationIfGranted } from '../lib/pushNotifications';
import { registerForWebPush } from '../lib/webPush';
import { hasCompletedPermissionsOnboarding } from '../../app/permissions-onboarding';
import { speakNotification } from '../lib/notificationSpeech';
import { storage, userScopedKey } from '../lib/storage';
import { usePoll } from '../lib/usePoll';

const VOICE_KEY_BASE = 'canaresai.voiceReplies';
const POLL_MS = 20_000;

/**
 * Where tapping a delivered notification should land, by the backend's own
 * `type` enum (notifications.model.js: reminder/document/ocr/call/calendar/
 * system). 'system' doubles as the WhatsApp-inbound notification type (see
 * whatsapp.service.js) — metadata.conversationId is how those are told apart
 * from any other system alert.
 */
function routeForNotification(data: Record<string, unknown> | undefined): string {
  const type = typeof data?.type === 'string' ? data.type : null;
  const metadata = (data?.metadata ?? {}) as Record<string, unknown>;
  switch (type) {
    case 'reminder':
    case 'reminder_created':
      return '/(tabs)/reminders';
    case 'calendar':
      return '/(tabs)/events';
    case 'call':
      return '/(tabs)/calls';
    case 'document':
    case 'ocr':
      return '/(tabs)/documents';
    case 'system':
      return metadata.conversationId ? '/(tabs)/whatsapp' : '/(tabs)';
    default:
      return '/(tabs)';
  }
}

/**
 * Renders nothing. Mounted once, for the whole app, so a new WhatsApp
 * message, an upcoming event, or a due reminder gets spoken aloud no matter
 * which tab is open — not just the Assistant tab's own chat replies.
 *
 * Two mechanisms, covering different cases:
 *  - Native push (expo-notifications): reaches the person even if the app
 *    is backgrounded or closed, as an ordinary OS notification. If the app
 *    happens to be in the foreground when it arrives, it is also spoken.
 *  - Web push (a service worker + VAPID, see webPush.ts): the web
 *    equivalent — reaches a browser tab even when it's closed or
 *    backgrounded, as a visual/system-sound notification. It cannot be
 *    spoken (service workers have no window.speechSynthesis); voice still
 *    comes from the poller below once the tab is open.
 *  - Polling GET /notifications every 20s, on both platforms: the backstop
 *    for whenever the app is open but push isn't configured (a native
 *    build without an EAS project id yet, or web push not granted/
 *    configured) — see pushNotifications.ts for why that can fail on
 *    native too.
 *
 * Speaking is gated on the "Voice replies" switch in Settings (it is opt-in
 * for the assistant's own replies, so it stays opt-in everywhere).
 */
export function NotificationAlerts() {
  const { user } = useAuth();
  const voiceKey = userScopedKey(VOICE_KEY_BASE, user?.id ?? null);
  const lastSeenIdRef = useRef<Set<string>>(new Set());
  const seededRef = useRef(false);
  // Read by the foreground notification handler below (a ref, not state, so
  // changing it never needs to re-register the handler). Defaults true —
  // same default as the backend's own soundEnabled preference — so a device
  // that hasn't fetched the real value yet behaves like today, not silently.
  const soundEnabledRef = useRef(true);

  const refreshSoundPreference = async () => {
    try {
      const prefs = await notificationsApi.preferences();
      soundEnabledRef.current = (prefs as { soundEnabled?: boolean }).soundEnabled !== false;
    } catch {
      /* best-effort — keep whatever was last known */
    }
  };

  async function voiceIsOn(): Promise<boolean> {
    return (await storage.get(voiceKey)) === '1';
  }

  /**
   * A reminder made by the assistant (chat, voice, WhatsApp) never passes
   * through the Reminders screen, so the backend announces every new or
   * rescheduled reminder with a 'reminder_created' push, and this turns it
   * into an alarm in the phone's Clock app. ensureNativeAlarm itself makes
   * sure one reminder becomes one alarm, however many times it is announced
   * (received, then tapped) or whichever screen got there first.
   */
  function maybeSetNativeAlarm(data: Record<string, unknown> | undefined) {
    if (!data || data.type !== 'reminder_created') return;
    const metadata = (data.metadata ?? {}) as Record<string, unknown>;
    const title = typeof metadata.title === 'string' ? metadata.title : 'Reminder';
    const reminderId = typeof metadata.reminderId === 'string' ? metadata.reminderId : null;
    const scheduledAtUtc = typeof metadata.scheduledAtUtc === 'string' ? metadata.scheduledAtUtc : null;
    if (!reminderId || !scheduledAtUtc) return;
    const at = new Date(scheduledAtUtc);
    if (Number.isNaN(at.getTime())) return;
    void ensureNativeAlarm({ id: reminderId, title, at });
  }

  /**
   * The Clock app can only be told an hour and a minute, so an alarm is
   * only set once a reminder is within a day of being due (see
   * nativeAlarm.ts). This is the catch-up: each time the app opens or comes
   * back to the foreground, every scheduled reminder's next occurrence is
   * offered again, and the ones that have come inside that day get their
   * alarm then. It is also what covers a reminder whose push never arrived.
   */
  async function syncAlarmsFromReminders() {
    if (Platform.OS !== 'android') return;
    try {
      const list = await remindersApi.list();
      const now = new Date();
      const dayAhead = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const requests = [];
      for (const reminder of list) {
        if (reminder.status !== 'scheduled') continue;
        const first = new Date(reminder.scheduledAtUtc);
        if (Number.isNaN(first.getTime())) continue;
        const upcoming = expandSimpleRecurrence(first, reminder.recurrenceRule ?? 'none', now, dayAhead).find(
          (date) => date.getTime() > now.getTime()
        );
        if (upcoming) requests.push({ id: entityId(reminder), title: reminder.title, at: upcoming });
      }
      await syncNativeAlarms(requests);
    } catch {
      /* best-effort — the next foreground or the push itself tries again */
    }
  }

  async function checkForNew() {
    const items = await notificationsApi.list();
    const ids = items.map((n) => String(n.id ?? n._id ?? ''));

    if (!seededRef.current) {
      // First check after mount (or after switching users): record what's
      // already there without speaking any of it — otherwise logging in
      // reads out a backlog of everything that happened while away.
      lastSeenIdRef.current = new Set(ids);
      seededRef.current = true;
      return;
    }

    const fresh = items.filter((n) => {
      const id = String(n.id ?? n._id ?? '');
      return id && !lastSeenIdRef.current.has(id);
    });
    for (const id of ids) lastSeenIdRef.current.add(id);
    if (!fresh.length) return;

    if (!(await voiceIsOn())) return;
    // Oldest first, so they're read in the order they happened.
    for (const n of [...fresh].reverse()) {
      speakNotification(n.title ?? 'Notification', n.body ?? '');
    }
  }

  // Re-seed whenever the signed-in user changes, so one person's backlog is
  // never read aloud to the next person signed in on the same device.
  useEffect(() => {
    seededRef.current = false;
    lastSeenIdRef.current = new Set();
    if (!user) return;
    void checkForNew();
    void refreshSoundPreference();
    void syncAlarmsFromReminders();
    // Settings' "Enable sound" toggle has no push of its own to this
    // listener, so pick up a change made while backgrounded the same way
    // MicrophoneCard re-checks its own permission: on returning to the app.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void refreshSoundPreference();
        void syncAlarmsFromReminders();
      }
    });
    return () => sub.remove();
  }, [user?.id]);

  usePoll(checkForNew, POLL_MS, Boolean(user));

  useEffect(() => {
    if (!user) return;
    if (Platform.OS === 'web') {
      void registerForWebPush();
      return;
    }
    let subscription: { remove(): void } | null = null;
    let responseSubscription: { remove(): void } | null = null;

    // permissions-onboarding.tsx (first launch) and the Settings "Enable
    // push notifications" button are the only two places that should ever
    // show the real OS permission dialog — a deliberate tap, not something
    // that happens in the background. This effect only refreshes the push
    // token for someone already granted (Expo tokens can rotate), and does
    // nothing at all otherwise: never prompts, and never re-prompts on a
    // later launch just because the user hasn't decided, or declined, before.
    void hasCompletedPermissionsOnboarding().then((done) => {
      if (done) void refreshPushRegistrationIfGranted();
    });

    void import('expo-notifications').then((Notifications) => {
      Notifications.setNotificationHandler({
        // Only governs the alert shown while the app is actually in the
        // foreground. Android fixes a channel's own sound/vibration at
        // creation time (ANDROID_NOTIFICATION_CHANNELS, permissions.ts), so
        // this can't affect a notification delivered while the app is
        // backgrounded or closed — that's Android's own per-channel
        // settings, reachable from Settings' "Open Android App Settings".
        handleNotification: async () => ({
          shouldShowAlert: true,
          shouldPlaySound: soundEnabledRef.current,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }),
      });

      subscription = Notifications.addNotificationReceivedListener(async (event) => {
        const content = event.request?.content;
        maybeSetNativeAlarm(content?.data as Record<string, unknown> | undefined);
        if (!(await voiceIsOn())) return;
        speakNotification(content?.title ?? 'Notification', content?.body ?? '');
      });

      // Covers all three states Expo's docs distinguish: tapping a
      // notification while the app is foregrounded, backgrounded, or killed
      // (this listener's pending response is delivered once the app
      // launches) all funnel through the same handler here.
      responseSubscription = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as Record<string, unknown> | undefined;
        maybeSetNativeAlarm(data);
        router.push(routeForNotification(data) as never);
      });
    });

    return () => {
      subscription?.remove();
      responseSubscription?.remove();
    };
  }, [user?.id]);

  return null;
}

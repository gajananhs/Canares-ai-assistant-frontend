import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as IntentLauncher from 'expo-intent-launcher';

/**
 * Puts a reminder into the phone's own Clock app as a real alarm, so it
 * rings like any alarm the person set by hand — loud, over silent mode's
 * usual exceptions, and visible in the Clock app — rather than arriving
 * only as a notification.
 *
 * How: Android's AlarmClock intent (`android.intent.action.SET_ALARM`), with
 * SKIP_UI so the Clock app saves the alarm quietly instead of taking over
 * the screen. Several things this needs, all easy to get wrong:
 *
 *  - The manifest must declare `com.android.alarm.permission.SET_ALARM`
 *    (app.config.js does). Without it Android throws a SecurityException and
 *    no alarm is ever set — which is what used to happen here: reminders
 *    showed up in Google Calendar (the backend mirrors them there when a
 *    calendar is connected) but never in the Clock app.
 *  - The intent's HOUR/MINUTES extras must reach the Clock app as genuine
 *    Android `Integer`s — the Clock app reads them with `getIntExtra()`,
 *    which returns its default (not found) for any other stored type. This
 *    used to go through React Native core's own `Linking.sendIntent`, whose
 *    native module always boxes a JS number as a `Double` before calling
 *    `Intent.putExtra` (see `IntentModule.kt`'s own comment: "We cannot know
 *    from JS if is an Integer or Double"). So the Clock app's own
 *    `resolveActivity` check passed, the intent "launched" successfully, and
 *    `sendIntent`'s promise resolved — but `getIntExtra(EXTRA_HOUR, -1)` came
 *    back empty every time, so no alarm was ever actually created, silently.
 *    `expo-intent-launcher` exists for exactly this: its native module casts
 *    a small JS number back to `Int` before building the Bundle, so this is
 *    now routed through `IntentLauncher.startActivityAsync` instead.
 *  - The intent carries only an hour and a minute, no date. It means "the
 *    next time the clock reads HH:MM", so it is only correct for a reminder
 *    due within the next 24 hours. A reminder further out is left alone for
 *    now and picked up later by `syncNativeAlarms`, which runs whenever the
 *    app is opened and sets the alarm once the reminder is inside that day.
 *
 * A repeating reminder gets one alarm per occurrence the same way (the
 * intent's repeat-days extra needs a list type this still can't send), so
 * the repeat itself stays with this app and its backend.
 *
 * iOS has no public way to hand the Clock app an alarm, so all of this is a
 * no-op there, and on web.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Do not bother the Clock app for something due in under a minute — the
 *  alarm would be for a time that has effectively already arrived. */
const MIN_LEAD_MS = 45 * 1000;
const HANDLED_KEY = 'canaresai.nativeAlarmsSet';
/** How many past alarm keys to remember; old ones can never fire again. */
const HANDLED_KEEP = 200;

export interface AlarmRequest {
  /** The reminder's id; with the due time, identifies one alarm. */
  id: string;
  title: string;
  at: Date;
}

let handledCache: string[] | null = null;
/** Keys being set right now, so two callers racing on the same reminder
 *  (the screen that created it and the push that announces it) set one alarm. */
const inFlight = new Set<string>();

function alarmKey(request: AlarmRequest): string {
  return `${request.id}:${request.at.getTime()}`;
}

async function loadHandled(): Promise<string[]> {
  if (handledCache) return handledCache;
  try {
    // Plain AsyncStorage, not the app's secure token store: this is a list
    // of ids with nothing secret in it, and it can outgrow the keystore's
    // small per-value limit.
    const raw = await AsyncStorage.getItem(HANDLED_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    handledCache = Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    handledCache = [];
  }
  return handledCache;
}

async function rememberHandled(key: string): Promise<void> {
  const list = await loadHandled();
  list.push(key);
  if (list.length > HANDLED_KEEP) list.splice(0, list.length - HANDLED_KEEP);
  try {
    await AsyncStorage.setItem(HANDLED_KEY, JSON.stringify(list));
  } catch {
    /* best-effort: worst case the alarm is offered to the Clock app again */
  }
}

/**
 * Sets the alarm for one reminder if it is due within the next 24 hours and
 * has not been set from this phone already. Resolves to whether an alarm was
 * handed to the Clock app by this call. Never throws: a phone whose Clock
 * app does not accept the intent must not cost the person the reminder
 * itself, which still fires as a notification at its due time.
 */
export async function ensureNativeAlarm(request: AlarmRequest): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const lead = request.at.getTime() - Date.now();
  if (!Number.isFinite(lead) || lead < MIN_LEAD_MS || lead > DAY_MS) return false;

  const key = alarmKey(request);
  if (inFlight.has(key)) return false;
  inFlight.add(key);
  try {
    const handled = await loadHandled();
    if (handled.includes(key)) return false;
    await IntentLauncher.startActivityAsync('android.intent.action.SET_ALARM', {
      extra: {
        'android.intent.extra.alarm.HOUR': request.at.getHours(),
        'android.intent.extra.alarm.MINUTES': request.at.getMinutes(),
        'android.intent.extra.alarm.MESSAGE': request.title.slice(0, 200),
        // Save it without opening the Clock app over whatever is on screen.
        'android.intent.extra.alarm.SKIP_UI': true,
      },
    });
    await rememberHandled(key);
    return true;
  } catch {
    return false;
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Sets alarms for every reminder in `requests` that has come within a day of
 * being due. Called with the full list of scheduled reminders when the app
 * opens or returns to the foreground, which is what covers the reminders
 * that were too far off to get an alarm on the day they were created — and
 * the ones the assistant created while the phone was offline.
 */
export async function syncNativeAlarms(requests: AlarmRequest[]): Promise<void> {
  if (Platform.OS !== 'android') return;
  for (const request of requests) {
    // One at a time: each call starts the Clock app's alarm activity, and
    // firing several intents at once can drop all but the last.
    await ensureNativeAlarm(request);
  }
}

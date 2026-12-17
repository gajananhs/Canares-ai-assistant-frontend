import { Platform } from 'react-native';
import * as Linking from 'expo-linking';

/**
 * Asks Android's own Clock app to set an alarm for `at`, so a reminder is
 * backed by a real system alarm the user can see and manage outside this
 * app — not only an in-app push notification.
 *
 * Uses the AlarmClock intent (`android.intent.action.SET_ALARM`) rather than
 * `SKIP_UI`/the SET_ALARM permission, so this deliberately opens the Clock
 * app's own "New alarm" confirmation screen, pre-filled with the hour,
 * minute and message — matching what the user asked to see, and asking for
 * no extra Android permission.
 *
 * Only ever sets a one-time alarm for the given moment. The intent's EXTRA_DAYS
 * (for a repeating alarm) needs an ArrayList<Integer>, which `sendIntent`'s
 * extras (string | number | boolean only) cannot encode — so a recurring
 * reminder still gets a single alarm for its next occurrence, with the
 * reminder's own recurrence continuing to be handled by this app and its
 * backend, not by the Clock app.
 *
 * iOS has no equivalent public intent — there is no way for a third-party
 * app to hand the Clock app an alarm to confirm — so this is a no-op there.
 * Resolves to whether the intent was fired, not whether the user went on to
 * save the alarm (that confirmation happens in the Clock app itself, outside
 * this app's view).
 */
export async function openNativeAlarm(title: string, at: Date): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await Linking.sendIntent('android.intent.action.SET_ALARM', [
      { key: 'android.intent.extra.alarm.HOUR', value: at.getHours() },
      { key: 'android.intent.extra.alarm.MINUTES', value: at.getMinutes() },
      { key: 'android.intent.extra.alarm.MESSAGE', value: title.slice(0, 200) },
    ]);
    return true;
  } catch {
    // Best-effort: a device without a Clock app that understands this intent,
    // or any other failure here, must never block the reminder itself — the
    // in-app reminder (and its push notification at due time) still stands.
    return false;
  }
}

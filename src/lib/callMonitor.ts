/**
 * The phone side of "Missed & declined calls".
 *
 * A small native module (modules/call-monitor, Android only) wakes when a
 * call on this phone's SIM ends — also while this app is closed — reads from
 * the call log whether it was missed, declined, answered or dialled, and
 * reports that to the backend, which decides whether the assistant rings the
 * caller back. Nothing about the call itself is recorded or listened to.
 *
 * This file is the only thing that talks to that module. On web, on iOS, in
 * Expo Go, and in any Android build made before the module existed, the
 * module is simply absent and every function here answers "not supported"
 * instead of throwing — so shared screens never need their own platform check.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import * as Device from 'expo-device';
import { API_BASE_URL } from '../api/client';
import { personalCalls } from '../api/endpoints';

interface NativeStatus {
  enabled: boolean;
  phoneStatePermission: boolean;
  callLogPermission: boolean;
  batteryUnrestricted: boolean;
  /** Epoch milliseconds; 0 when it has never happened. */
  lastCallAt: number;
  lastResult: string | null;
  lastResultAt: number;
}

interface CallMonitorNativeModule {
  playTone?(tone: number): void;
  configure(reportUrl: string, deviceToken: string): void;
  disable(): void;
  getStatus(): NativeStatus;
  /** Missing from builds made before it was added. */
  dialCode?(code: string): void;
}

const native: CallMonitorNativeModule | null =
  Platform.OS === 'android' ? requireOptionalNativeModule<CallMonitorNativeModule>('CanaresCallMonitor') : null;

/** Places a forwarding code from the phone itself. Returns why not, or null once sent. */
export function placeCallCode(code: string): string | null {
  if (!native?.dialCode) return 'This version of the app cannot send it. Install the latest build.';
  try {
    native.dialCode(code);
    return null;
  } catch (err) {
    return `The phone refused: ${err instanceof Error ? err.message : String(err)}`;
  }
}

export interface CallMonitorStatus extends NativeStatus {
  /** False wherever the native module is not built in (web, iOS, Expo Go, an old APK). */
  supported: boolean;
}

const UNSUPPORTED: CallMonitorStatus = {
  supported: false,
  enabled: false,
  phoneStatePermission: false,
  callLogPermission: false,
  batteryUnrestricted: false,
  lastCallAt: 0,
  lastResult: null,
  lastResultAt: 0,
};

export function isCallMonitorSupported(): boolean {
  return native !== null;
}

export function getCallMonitorStatus(): CallMonitorStatus {
  if (!native) return UNSUPPORTED;
  try {
    return { supported: true, ...native.getStatus() };
  } catch {
    return UNSUPPORTED;
  }
}

/**
 * The two runtime permissions. Written out as strings rather than read from
 * PermissionsAndroid.PERMISSIONS: this file is imported on web too, where
 * react-native-web has no PermissionsAndroid at all, and touching it at
 * module load would take the whole web app down. It is only ever used inside
 * the functions below, behind the `native` check.
 */
export const CALL_MONITOR_PERMISSIONS = [
  // "Phone": that a call has started or ended.
  'android.permission.READ_PHONE_STATE',
  // "Call logs": who it was, and whether it was missed or declined.
  'android.permission.READ_CALL_LOG',
] as const;

export type CallMonitorPermissionState = 'granted' | 'denied' | 'blocked' | 'unsupported';

export async function checkCallMonitorPermissions(): Promise<CallMonitorPermissionState> {
  if (!native) return 'unsupported';
  const results = await Promise.all(CALL_MONITOR_PERMISSIONS.map((p) => PermissionsAndroid.check(p)));
  return results.every(Boolean) ? 'granted' : 'denied';
}

/**
 * Shows Android's own dialogs (one per group). 'blocked' means the person
 * chose "Don't allow" in a way Android will not ask about again — only the
 * system Settings screen can change it from there.
 */
export async function requestCallMonitorPermissions(): Promise<CallMonitorPermissionState> {
  if (!native) return 'unsupported';
  const results = await PermissionsAndroid.requestMultiple([...CALL_MONITOR_PERMISSIONS]);
  const values = CALL_MONITOR_PERMISSIONS.map((p) => results[p]);
  if (values.every((v) => v === 'granted')) return 'granted';
  if (values.some((v) => v === 'never_ask_again')) return 'blocked';
  return 'denied';
}

/**
 * Sets this phone up as the one that reports calls: gets a device token from
 * the backend and hands it to the native module, which keeps it for use while
 * the app is closed. The token can only report call events for this account.
 * Call after the permissions are granted and the mobile number is confirmed.
 */
export async function enableCallMonitor(): Promise<void> {
  if (!native) throw new Error('Call monitoring is not available in this build of the app.');
  const label = [Device.manufacturer, Device.modelName].filter(Boolean).join(' ') || null;
  const { deviceToken, reportPath } = await personalCalls.registerDevice({ label });
  native.configure(`${API_BASE_URL}${reportPath}`, deviceToken);
}

/**
 * Stops this phone reporting. `unregister` also tells the backend to forget
 * the token — pass false when the session is already gone (it could only 401).
 */
export async function disableCallMonitor({ unregister = true }: { unregister?: boolean } = {}): Promise<void> {
  if (native) {
    try {
      native.disable();
    } catch {
      /* nothing useful to do; the backend-side revoke below still applies */
    }
  }
  if (unregister) await personalCalls.unregisterDevice().catch(() => undefined);
}

/** Opens Android's "let this app run unrestricted" prompt, which keeps the
 *  phone from delaying a report when the app has not been opened for a while. */
export async function requestBatteryUnrestricted(packageName: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  const IntentLauncher = await import('expo-intent-launcher');
  try {
    await IntentLauncher.startActivityAsync('android.settings.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS', {
      data: `package:${packageName}`,
    });
  } catch {
    // Some phones do not offer the direct prompt; the full list always exists.
    await IntentLauncher.startActivityAsync('android.settings.IGNORE_BATTERY_OPTIMIZATION_SETTINGS');
  }
}

/** A sentence for the phone's last report, or null when there is nothing worth saying. */
export function describeLastResult(status: CallMonitorStatus): string | null {
  const result = status.lastResult;
  if (!result) return null;
  if (result.startsWith('sent:')) return 'The last call was reported to your assistant.';
  if (result === 'waiting_for_network') return 'The last call is waiting for a connection to be reported.';
  if (result === 'no_call_log_permission') return 'The last call could not be read: call log access is off.';
  if (result === 'signed_out') return 'This phone was signed out of call reporting. Set it up again below.';
  if (result.startsWith('server_error')) return 'The last report did not get through. It will be retried.';
  return null;
}

/** The tone a phone makes for a keypad key. Android only; silent elsewhere. */
export function playDialTone(key: string): void {
  // Long-pressing 0 types "+", which sounds like the 0 key.
  const tone = key === '*' ? 10 : key === '#' ? 11 : key === '+' ? 0 : Number(key);
  try {
    native?.playTone?.(tone);
  } catch {
    // A silent keypad still dials.
  }
}

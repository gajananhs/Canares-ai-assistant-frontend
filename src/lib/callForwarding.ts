/**
 * Call forwarding is a setting held by the mobile network, changed by dialling
 * a code. The Android app places the code itself through its own native code.
 * If it cannot (permission refused, older build), the code is copied for the
 * person to paste into the dialler. A tel: link is not used: on a OnePlus phone
 * the dialler showed the code without the "+" and the last digit.
 */
import { Alert, PermissionsAndroid, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { placeCallCode } from './callMonitor';

/** Sends the code from the app, with the person's permission. Returns why not, or null once sent. */
async function placeFromApp(code: string): Promise<string | null> {
  if (Platform.OS !== 'android') return 'Only the Android app can send it.';
  const result = await PermissionsAndroid.request('android.permission.CALL_PHONE' as never);
  if (result !== PermissionsAndroid.RESULTS.GRANTED) {
    return "Phone calls are not allowed. Allow them in Android's settings for this app, under Permissions.";
  }
  return placeCallCode(code);
}

/** Resolves true once the code is sent or the dialler is opened, false if the person backs out. */
export async function dialForwardingCode(code: string): Promise<boolean> {
  const problem = await placeFromApp(code);
  if (!problem) return true;
  await Clipboard.setStringAsync(code);
  return new Promise((resolve, reject) => {
    Alert.alert(
      'Code copied',
      `${problem}\n\nOr use the dialler: paste the code, check it reads ${code} and press call. If the + is missing, put the cursor before 91 and hold 0.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Open dialler', onPress: () => void Linking.openURL('tel:').then(() => resolve(true), reject) },
      ],
      { cancelable: false }
    );
  });
}

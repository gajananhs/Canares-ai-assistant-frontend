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

/** True when the app placed the code itself, with the person's permission. */
async function placeFromApp(code: string): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const result = await PermissionsAndroid.request('android.permission.CALL_PHONE' as never);
  return result === PermissionsAndroid.RESULTS.GRANTED && placeCallCode(code);
}

/** Resolves true once the code is sent or the dialler is opened, false if the person backs out. */
export async function dialForwardingCode(code: string): Promise<boolean> {
  if (await placeFromApp(code)) return true;
  await Clipboard.setStringAsync(code);
  return new Promise((resolve, reject) => {
    Alert.alert(
      'Code copied',
      `In the dialler, press and hold the number area, tap Paste, check it reads ${code} and press call.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Open dialler', onPress: () => void Linking.openURL('tel:').then(() => resolve(true), reject) },
      ],
      { cancelable: false }
    );
  });
}

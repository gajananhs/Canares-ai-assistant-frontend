/**
 * Call forwarding is a setting held by the mobile network, changed by dialling
 * a code. With the CALL_PHONE permission the Android app dials it itself;
 * without it (refused, or web/iOS) the code opens in the dialler instead.
 */
import { PermissionsAndroid, Platform } from 'react-native';
import * as Linking from 'expo-linking';

export async function dialForwardingCode(code: string): Promise<void> {
  const url = `tel:${encodeURIComponent(code)}`;
  if (Platform.OS === 'android') {
    try {
      const result = await PermissionsAndroid.request('android.permission.CALL_PHONE' as never);
      if (result === PermissionsAndroid.RESULTS.GRANTED) {
        const IntentLauncher = await import('expo-intent-launcher');
        await IntentLauncher.startActivityAsync('android.intent.action.CALL', { data: url });
        return;
      }
    } catch {
      // An older build without the permission, or a phone that refuses: use the dialler.
    }
  }
  await Linking.openURL(url);
}

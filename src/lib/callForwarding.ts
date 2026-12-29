/**
 * Call forwarding is a setting held by the mobile network, changed by dialling
 * a code. The code is copied, and the person pastes it into the dialler.
 * Handing it to the dialler in a tel: link did not work: on a OnePlus phone the
 * dialler showed it without the "+" and the last digit.
 */
import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';

/** Resolves true once the dialler is opened, false if the person backs out. */
export async function dialForwardingCode(code: string): Promise<boolean> {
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

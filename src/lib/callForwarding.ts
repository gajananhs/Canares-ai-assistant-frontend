/**
 * Call forwarding is a setting held by the mobile network, changed by dialling
 * a code. The app opens the phone's dialler with the code filled in and the
 * person presses call. Placing the call from the app itself was refused with
 * "Connection problem or invalid MMI code", while the same code dialled by hand
 * worked.
 */
import * as Linking from 'expo-linking';

export async function dialForwardingCode(code: string): Promise<void> {
  await Linking.openURL(`tel:${encodeURIComponent(code)}`);
}

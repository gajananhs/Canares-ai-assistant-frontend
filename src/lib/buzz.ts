import { Platform, Vibration } from 'react-native';

/** A short buzz to confirm that a long press has started selecting. */
export function buzz(): void {
  if (Platform.OS !== 'web') Vibration.vibrate(40);
}

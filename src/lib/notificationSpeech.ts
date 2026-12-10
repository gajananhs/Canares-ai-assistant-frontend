/**
 * Speaks a notification's title and body aloud, wherever the person is in
 * the app (not just the Assistant tab's own chat replies) — the point of
 * this whole feature is that they don't have to be looking at the screen.
 *
 * Web uses the same Web Speech API as the Assistant tab (speech.ts); native
 * has no speechSynthesis, so it uses expo-speech instead. Both share the
 * same text cleanup so a link or markdown doesn't get read character by
 * character either way.
 */
import { Platform } from 'react-native';
import { speak as speakWeb, speakableText } from './speech';

export function speakNotification(title: string, body: string): void {
  const text = speakableText(`${title}. ${body}`);
  if (!text) return;

  if (Platform.OS === 'web') {
    speakWeb(text, { lang: 'en-IN' });
    return;
  }

  // Native-only package — loaded lazily so importing this module never
  // touches it on web.
  void import('expo-speech').then((Speech) => {
    Speech.stop();
    Speech.speak(text, { language: 'en-IN' });
  });
}

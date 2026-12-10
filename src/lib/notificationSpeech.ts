/**
 * Speaks a notification's title and body aloud, wherever the person is in
 * the app (not just the Assistant tab's own chat replies) — the point of
 * this whole feature is that they don't have to be looking at the screen.
 *
 * Web uses the same Web Speech API as the Assistant tab (speech.ts); native
 * has no speechSynthesis, so it uses expo-speech instead. Both share the
 * same text cleanup so a link or markdown doesn't get read character by
 * character either way.
 *
 * Unlike the Assistant tab's own chat voice (a deliberate Minion-style
 * character, see MINION_VOICE), a notification is unprompted — it should
 * read as a calm, natural, human voice, not a cartoon one. This picks a
 * female-named voice where the platform has one and uses NATURAL_VOICE's
 * pitch/rate; see speech.ts for why "female" can only ever be a best-effort
 * name match, not a real gender field.
 */
import { Platform } from 'react-native';
import { loadVoices, NATURAL_VOICE, pickFemaleVoice, speak as speakWeb, speakableText } from './speech';

const VOICE_LANG = 'en-IN';

// Voices load asynchronously (Chrome especially), so this subscribes once,
// for the life of the app, rather than re-querying on every notification.
let webVoices: ReadonlyArray<{ name: string; lang: string }> = [];
if (Platform.OS === 'web') {
  loadVoices((voices) => {
    webVoices = voices;
  });
}

export function speakNotification(title: string, body: string): void {
  const text = speakableText(`${title}. ${body}`);
  if (!text) return;

  if (Platform.OS === 'web') {
    const voice = pickFemaleVoice(webVoices, VOICE_LANG);
    speakWeb(text, { lang: VOICE_LANG, voice, pitch: NATURAL_VOICE.pitch, rate: NATURAL_VOICE.rate });
    return;
  }

  // Native-only package — loaded lazily so importing this module never
  // touches it on web.
  void import('expo-speech').then(async (Speech) => {
    Speech.stop();

    let voiceIdentifier: string | undefined;
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const match = pickFemaleVoice(
        voices.map((v) => ({ name: v.name, lang: v.language })),
        VOICE_LANG
      );
      voiceIdentifier = match
        ? voices.find((v) => v.name === match.name && v.language === match.lang)?.identifier
        : undefined;
    } catch {
      // getAvailableVoicesAsync can throw on some Android builds — fall
      // back to the platform's default voice for the language instead.
    }

    Speech.speak(text, {
      language: VOICE_LANG,
      pitch: NATURAL_VOICE.pitch,
      rate: NATURAL_VOICE.rate,
      voice: voiceIdentifier,
    });
  });
}

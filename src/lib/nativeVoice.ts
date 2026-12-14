/**
 * Native (Android/iOS) counterpart to speech.ts's browser-only
 * listening/speaking. speech.ts's own `createListener`/`speak` are inert on
 * native (they read `window.SpeechRecognition` / `window.speechSynthesis`,
 * neither of which exist there) — this file is what actually makes the mic
 * button and "Voice replies" work on a built app, using expo-speech-recognition
 * for listening and expo-speech for speaking (the same expo-speech already
 * used by notificationSpeech.ts, for the same reason: no browser APIs here).
 *
 * Both native packages are loaded lazily (dynamic import), never at module
 * scope, so importing this file — which app/(tabs)/index.tsx does
 * unconditionally, the same as speech.ts — never touches a native-only
 * module on web.
 */
import { Platform } from 'react-native';
import { requestPermission } from './permissions';
import { pickFemaleVoice, speakableText, VOICE_TONE, type Listener, type ListenHandlers, type SpeakOptions } from './speech';

let recognitionModulePromise: Promise<typeof import('expo-speech-recognition')> | null = null;
function loadRecognitionModule() {
  if (!recognitionModulePromise) recognitionModulePromise = import('expo-speech-recognition');
  return recognitionModulePromise;
}

/** Native speech-to-text is always present once built into the app (unlike a browser, there is nothing to feature-detect) — permission is requested the first time listening actually starts. */
export function createNativeListener(handlers: ListenHandlers): Listener {
  let subscriptions: { remove(): void }[] = [];
  let active = false;

  function cleanup() {
    for (const sub of subscriptions) {
      try {
        sub.remove();
      } catch {
        /* already removed */
      }
    }
    subscriptions = [];
  }

  return {
    start() {
      if (active) return;
      active = true;
      void (async () => {
        try {
          const { ExpoSpeechRecognitionModule } = await loadRecognitionModule();
          const permission = await requestPermission('microphone');
          if (permission.status !== 'granted') {
            active = false;
            handlers.onError?.('permission_denied');
            handlers.onEnd?.();
            return;
          }

          cleanup();
          subscriptions.push(
            ExpoSpeechRecognitionModule.addListener('result', (event: { results?: ArrayLike<{ transcript?: string }> }) => {
              const transcript = event.results?.[0]?.transcript?.trim();
              if (transcript) handlers.onResult(transcript);
            }),
            ExpoSpeechRecognitionModule.addListener('error', (event: { error?: string }) => {
              handlers.onError?.(String(event.error ?? 'unknown'));
            }),
            ExpoSpeechRecognitionModule.addListener('end', () => {
              active = false;
              cleanup();
              handlers.onEnd?.();
            })
          );

          ExpoSpeechRecognitionModule.start({
            lang: handlers.lang ?? 'en-IN',
            interimResults: false,
            maxAlternatives: 1,
            continuous: false,
          });
        } catch {
          active = false;
          handlers.onError?.('unknown');
          handlers.onEnd?.();
        }
      })();
    },
    stop() {
      void loadRecognitionModule().then(({ ExpoSpeechRecognitionModule }) => {
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch {
          /* not running */
        }
      });
    },
    abort() {
      active = false;
      cleanup();
      void loadRecognitionModule().then(({ ExpoSpeechRecognitionModule }) => {
        try {
          ExpoSpeechRecognitionModule.abort();
        } catch {
          /* not running */
        }
      });
    },
  };
}

/** Human-readable text for a native recognition error code, for the same voiceNote banner speech.ts's listenErrorText feeds on web. */
export function nativeListenErrorText(code: string): string {
  if (code === 'permission_denied' || code === 'not-allowed') {
    return 'Microphone access is off for this app. Enable it in your phone’s app settings.';
  }
  if (code === 'no-speech') return ''; // nothing said — not worth a banner
  if (code === 'network') return 'No connection for voice input right now.';
  return 'Could not hear that.';
}

export function nativeSpeak(text: string, options: SpeakOptions = {}): void {
  if (Platform.OS === 'web') return;
  const spoken = speakableText(text);
  if (!spoken) {
    options.onEnd?.();
    return;
  }

  void import('expo-speech').then(async (Speech) => {
    Speech.stop();

    let voiceIdentifier: string | undefined;
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const match = pickFemaleVoice(
        voices.map((v) => ({ name: v.name, lang: v.language })),
        options.lang ?? 'en-IN'
      );
      voiceIdentifier = match
        ? voices.find((v) => v.name === match.name && v.language === match.lang)?.identifier
        : undefined;
    } catch {
      // getAvailableVoicesAsync can throw on some Android builds — fall back
      // to the platform's default voice for the language instead.
    }

    Speech.speak(spoken, {
      language: options.lang ?? 'en-IN',
      pitch: options.pitch ?? VOICE_TONE.pitch,
      rate: options.rate ?? VOICE_TONE.rate,
      voice: voiceIdentifier,
      onDone: () => options.onEnd?.(),
      onStopped: () => options.onEnd?.(),
      onError: () => options.onEnd?.(),
    });
  });
}

export function nativeStopSpeaking(): void {
  if (Platform.OS === 'web') return;
  void import('expo-speech').then((Speech) => Speech.stop());
}

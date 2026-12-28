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
import { keptListener, type SegmentEvents } from './keptListener';
import { isExpoGo, requestPermission } from './permissions';
import { pickFemaleVoice, speakableText, VOICE_TONE, type Listener, type ListenHandlers, type SpeakOptions } from './speech';

let recognitionModulePromise: Promise<typeof import('expo-speech-recognition')> | null = null;
function loadRecognitionModule() {
  if (!recognitionModulePromise) recognitionModulePromise = import('expo-speech-recognition');
  return recognitionModulePromise;
}

/** Native speech-to-text is always present once built into the app (unlike a browser, there is nothing to feature-detect) — permission is requested the first time listening actually starts. */
export function createNativeListener(handlers: ListenHandlers): Listener {
  let subscriptions: { remove(): void }[] = [];
  /** Changes whenever a session is stopped or replaced, so a slow start gives up. */
  let turn = 0;
  let running = false;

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

  async function begin(events: SegmentEvents, mine: number) {
    const fail = (code: string) => {
      events.error(code);
      events.end();
    };
    // expo-speech-recognition isn't bundled into the Expo Go client; loading
    // it there always throws "Cannot find native module".
    if (isExpoGo()) return fail('unsupported');
    try {
      const { ExpoSpeechRecognitionModule } = await loadRecognitionModule();
      const permission = await requestPermission('microphone');
      if (mine !== turn) return events.end();
      // 'blocked' means Android won't show the system dialog again, so only
      // then is "open Settings" the right next step.
      if (permission.status !== 'granted') {
        return fail(permission.status === 'blocked' ? 'permission_blocked' : 'permission_denied');
      }

      // Android hands over one finished phrase at a time in a long session.
      let finished = '';
      cleanup();
      subscriptions.push(
        ExpoSpeechRecognitionModule.addListener(
          'result',
          (event: { isFinal?: boolean; results?: ArrayLike<{ transcript?: string }> }) => {
            const piece = event.results?.[0]?.transcript?.trim() ?? '';
            if (!piece) return;
            if (event.isFinal) finished = finished ? `${finished} ${piece}` : piece;
            events.words(finished, event.isFinal ? '' : piece);
          }
        ),
        ExpoSpeechRecognitionModule.addListener('volumechange', (event: { value?: number }) => {
          // value ranges roughly -2 (inaudible) to 10; clamp and normalize to 0-1.
          handlers.onLevel?.(Math.max(0, Math.min(1, (event.value ?? -2) / 10)));
        }),
        ExpoSpeechRecognitionModule.addListener('error', (event: { error?: string }) => {
          events.error(String(event.error ?? 'unknown'));
        }),
        ExpoSpeechRecognitionModule.addListener('end', () => {
          running = false;
          cleanup();
          events.end();
        })
      );

      ExpoSpeechRecognitionModule.start({
        lang: handlers.lang ?? 'en-IN',
        interimResults: true,
        maxAlternatives: 1,
        continuous: true,
        // Asks Android to wait longer through a pause; not every phone listens.
        androidIntentOptions: {
          EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 5000,
          EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 5000,
        },
        volumeChangeEventOptions: handlers.onLevel ? { enabled: true, intervalMillis: 100 } : undefined,
      });
      running = true;
    } catch {
      fail('unknown');
    }
  }

  function halt(how: 'stop' | 'abort') {
    turn += 1;
    if (!running) return;
    if (how === 'abort') {
      running = false;
      cleanup();
    }
    void loadRecognitionModule().then(({ ExpoSpeechRecognitionModule }) => {
      try {
        ExpoSpeechRecognitionModule[how]();
      } catch {
        /* not running */
      }
    });
  }

  return keptListener(
    {
      start(events) {
        turn += 1;
        void begin(events, turn);
      },
      stop: () => halt('stop'),
      abort: () => halt('abort'),
    },
    handlers
  );
}

/** Human-readable text for a native recognition error code, for the same voiceNote banner speech.ts's listenErrorText feeds on web. */
export function nativeListenErrorText(code: string): string {
  if (code === 'permission_blocked') {
    return 'Microphone access is off for this app.';
  }
  if (code === 'permission_denied' || code === 'not-allowed') {
    return 'Microphone access is needed to listen — tap the mic again to allow it.';
  }
  if (code === 'unsupported') {
    return 'Voice input needs the full app build — it isn’t available in this preview.';
  }
  if (code === 'no-speech') return ''; // nothing said — not worth a banner
  if (code === 'network') return 'No connection for voice input right now.';
  return 'Could not hear that.';
}

/** Whether a native recognition error code means the permission is permanently denied — i.e. Settings, not another tap, is the only way forward. */
export function isPermissionBlockedError(code: string): boolean {
  return code === 'permission_blocked';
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

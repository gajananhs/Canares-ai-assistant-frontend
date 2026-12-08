/**
 * Browser speech: listening with the Web Speech API and speaking with
 * speechSynthesis. Web only — on native every entry point here is inert, so
 * callers can import it unconditionally.
 *
 * The pure helpers (pickVoice, speakableText) hold the logic worth testing;
 * everything else is a thin wrapper over browser objects.
 */

export interface SpeechSupport {
  /** webkitSpeechRecognition exists (Chrome and Edge; not Firefox or Safari). */
  canListen: boolean;
  canSpeak: boolean;
}

/** Narrow shapes for the bits of the Web Speech API actually used. */
interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: unknown) => void) | null;
  onend: (() => void) | null;
}

interface VoiceLike {
  name: string;
  lang: string;
  default?: boolean;
}

type GlobalWindow = Record<string, unknown> | undefined;

function globalWindow(): GlobalWindow {
  return typeof window === 'undefined' ? undefined : (window as unknown as Record<string, unknown>);
}

export function detectSpeech(win: GlobalWindow = globalWindow()): SpeechSupport {
  if (!win) return { canListen: false, canSpeak: false };
  const recognition = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  const synth = win.speechSynthesis;
  return { canListen: typeof recognition === 'function', canSpeak: Boolean(synth) };
}

/**
 * Chooses the closest voice to the wanted language.
 *
 * Exact locale first ("en-IN"), then the same base language ("en-GB" for
 * "en-IN"), then whatever the browser calls default. Returning null is fine:
 * speechSynthesis falls back to its own default.
 */
export function pickVoice<T extends VoiceLike>(voices: readonly T[], wanted: string): T | null {
  if (!voices || voices.length === 0) return null;
  const want = wanted.toLowerCase();
  const base = want.split('-')[0];

  const exact = voices.find((v) => v.lang?.toLowerCase().replace('_', '-') === want);
  if (exact) return exact;

  const sameLanguage = voices.filter((v) => v.lang?.toLowerCase().split(/[-_]/)[0] === base);
  if (sameLanguage.length > 0) {
    return sameLanguage.find((v) => v.default) ?? sameLanguage[0];
  }
  return voices.find((v) => v.default) ?? null;
}

/**
 * Strips what reads badly aloud. A URL spoken character by character is
 * unbearable, and markdown punctuation is pronounced by some voices.
 */
export function speakableText(text: string): string {
  return String(text ?? '')
    .replace(/https?:\/\/\S+/gi, 'a link')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, 'an email address')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>]/g, '')
    .replace(/^\s*[-•]\s*/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ListenHandlers {
  /** Fired once per final phrase. */
  onResult: (transcript: string) => void;
  onError?: (code: string) => void;
  onEnd?: () => void;
  lang?: string;
}

export interface Listener {
  start(): void;
  stop(): void;
  abort(): void;
}

/** Returns null when the browser cannot listen, so callers can hide the control. */
export function createListener(handlers: ListenHandlers): Listener | null {
  const win = globalWindow();
  if (!win) return null;
  const Ctor = (win.SpeechRecognition ?? win.webkitSpeechRecognition) as
    | (new () => RecognitionLike)
    | undefined;
  if (typeof Ctor !== 'function') return null;

  const recognition = new Ctor();
  recognition.lang = handlers.lang ?? 'en-IN';
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event: unknown) => {
    const results = (event as { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }).results;
    if (!results) return;
    let text = '';
    for (let i = 0; i < results.length; i += 1) {
      text += results[i]?.[0]?.transcript ?? '';
    }
    const trimmed = text.trim();
    if (trimmed) handlers.onResult(trimmed);
  };
  recognition.onerror = (event: unknown) => {
    handlers.onError?.(String((event as { error?: string }).error ?? 'unknown'));
  };
  recognition.onend = () => handlers.onEnd?.();

  return {
    start() {
      try {
        recognition.start();
      } catch {
        // start() throws if it is already running; treat that as already started.
      }
    },
    stop() {
      try {
        recognition.stop();
      } catch {
        /* not running */
      }
    },
    abort() {
      try {
        recognition.abort();
      } catch {
        /* not running */
      }
    },
  };
}

/** Voices load asynchronously in Chrome, so the first call often sees none. */
export function loadVoices(onReady: (voices: VoiceLike[]) => void): () => void {
  const win = globalWindow();
  const synth = win?.speechSynthesis as
    | { getVoices(): VoiceLike[]; addEventListener?: (t: string, f: () => void) => void; removeEventListener?: (t: string, f: () => void) => void }
    | undefined;
  if (!synth) return () => {};

  const emit = () => {
    const voices = synth.getVoices?.() ?? [];
    if (voices.length > 0) onReady(voices);
  };
  emit();
  synth.addEventListener?.('voiceschanged', emit);
  return () => synth.removeEventListener?.('voiceschanged', emit);
}

export interface SpeakOptions {
  lang?: string;
  voice?: VoiceLike | null;
  rate?: number;
  onEnd?: () => void;
}

/** Speaks `text`, cancelling anything already in progress. */
export function speak(text: string, options: SpeakOptions = {}): void {
  const win = globalWindow();
  const synth = win?.speechSynthesis as
    | { speak(u: unknown): void; cancel(): void }
    | undefined;
  const Utterance = win?.SpeechSynthesisUtterance as (new (t: string) => Record<string, unknown>) | undefined;
  if (!synth || typeof Utterance !== 'function') {
    options.onEnd?.();
    return;
  }

  const spoken = speakableText(text);
  if (!spoken) {
    options.onEnd?.();
    return;
  }

  // Browsers throw here in states that are hard to predict (no voices yet,
  // an unsupported utterance, synthesis disabled by policy). This runs from an
  // effect, so an escaping error would unmount the whole screen over a nicety.
  try {
    synth.cancel();
    const utterance = new Utterance(spoken);
    utterance.lang = options.lang ?? 'en-IN';
    if (options.voice) utterance.voice = options.voice;
    utterance.rate = options.rate ?? 1;
    // Chrome does not always fire onend; onerror has to release the caller too.
    utterance.onend = () => options.onEnd?.();
    utterance.onerror = () => options.onEnd?.();
    synth.speak(utterance);
  } catch {
    options.onEnd?.();
  }
}

export function stopSpeaking(): void {
  const win = globalWindow();
  const synth = win?.speechSynthesis as { cancel(): void } | undefined;
  try {
    synth?.cancel();
  } catch {
    /* nothing was speaking */
  }
}

/** Plain-language reason for a recognition error code. */
export function listenErrorText(code: string): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone access was blocked. Allow it in the address bar and try again.';
    case 'no-speech':
      return 'I did not hear anything.';
    case 'audio-capture':
      return 'No microphone was found.';
    case 'network':
      return 'Speech recognition could not reach the network.';
    case 'aborted':
      return '';
    default:
      return 'Listening stopped unexpectedly.';
  }
}

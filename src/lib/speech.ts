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
  /** True for voices installed on the device; false for network voices. */
  localService?: boolean;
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
export function pickVoice<T extends VoiceLike>(
  voices: readonly T[],
  wanted: string,
  /**
   * Prefer voices installed on the device. Chrome's online voices (the
   * "Google ..." ones) ignore pitch and rate, so a pitched-up character voice
   * only works with a local one.
   */
  preferLocal = false,
): T | null {
  if (!voices || voices.length === 0) return null;
  const want = wanted.toLowerCase();
  const base = want.split('-')[0];
  const isExact = (v: T) => v.lang?.toLowerCase().replace('_', '-') === want;
  const isSameLanguage = (v: T) => v.lang?.toLowerCase().split(/[-_]/)[0] === base;

  if (preferLocal) {
    // A device voice in the right language beats an online voice in exactly
    // the right locale: the online one would ignore the pitch.
    const local = voices.filter((v) => v.localService);
    const hit = local.find(isExact) ?? local.find(isSameLanguage);
    if (hit) return hit;
  }

  const exact = voices.find(isExact);
  if (exact) return exact;

  const sameLanguage = voices.filter(isSameLanguage);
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

/**
 * One consistent voice for everything the app speaks — chat replies and
 * notifications alike. High pitch (near the Web Speech API's 0-2 ceiling)
 * reads as a small child's voice; rate above 1 keeps the cadence quick.
 */
export const VOICE_TONE = { pitch: 1.9, rate: 1.2 } as const;

/**
 * Name substrings that, across the voice catalogs shipped by browsers,
 * Android and iOS, reliably indicate a voice is female. Neither the Web
 * Speech API nor expo-speech exposes an actual gender field, so this is a
 * best-effort match on the voice's own name — every one of these is a real
 * voice name from a mainstream platform (Chrome/Edge's "Zira"/"Hazel", macOS/
 * iOS's "Samantha"/"Moira"/"Veena"/"Fiona", Android's "en-in-x-*-local" female
 * variants, Amazon/Microsoft voices like "Aditi"/"Heera"/"Joanna"), not a
 * guess.
 */
const FEMALE_VOICE_HINTS = [
  'female',
  'woman',
  'zira',
  'hazel',
  'samantha',
  'victoria',
  'karen',
  'moira',
  'tessa',
  'veena',
  'fiona',
  'susan',
  'allison',
  'ava',
  'serena',
  'kathy',
  'heera',
  'aditi',
  'raveena',
  'salli',
  'joanna',
  'kendra',
  'ivy',
  'kimberly',
] as const;

/**
 * Picks a female-sounding voice for `wanted`'s language, preferring an exact
 * locale match (so an en-IN voice is tried before a generic en-US one) over
 * a same-language one. Returns null if nothing matches — callers should
 * treat that as "use the platform default", not an error.
 */
export function pickFemaleVoice<T extends VoiceLike>(voices: readonly T[], wanted: string): T | null {
  if (!voices || voices.length === 0) return null;
  const want = wanted.toLowerCase();
  const base = want.split(/[-_]/)[0];
  const isExact = (v: T) => v.lang?.toLowerCase().replace('_', '-') === want;
  const isSameLanguage = (v: T) => v.lang?.toLowerCase().split(/[-_]/)[0] === base;
  const isFemaleNamed = (v: T) => FEMALE_VOICE_HINTS.some((hint) => v.name?.toLowerCase().includes(hint));

  const exactFemale = voices.find((v) => isExact(v) && isFemaleNamed(v));
  if (exactFemale) return exactFemale;

  const sameLanguageFemale = voices.find((v) => isSameLanguage(v) && isFemaleNamed(v));
  if (sameLanguageFemale) return sameLanguageFemale;

  return voices.find(isFemaleNamed) ?? null;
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
  /** 0-2, 1 is normal. Ignored by some online voices. */
  pitch?: number;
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
    utterance.pitch = options.pitch ?? 1;
    // Chrome does not always fire onend; onerror has to release the caller too.
    utterance.onend = () => options.onEnd?.();
    utterance.onerror = () => options.onEnd?.();
    synth.speak(utterance);
  } catch {
    options.onEnd?.();
  }
}

/** The currently-playing ElevenLabs clip, if any — tracked so stopSpeaking() can interrupt it too. */
let activeClip: { pause(): void } | null = null;
let activeClipUrl: string | null = null;

function releaseActiveClip() {
  activeClip = null;
  if (activeClipUrl) {
    try {
      (globalWindow()?.URL as { revokeObjectURL(u: string): void } | undefined)?.revokeObjectURL(activeClipUrl);
    } catch {
      /* already revoked or unsupported */
    }
    activeClipUrl = null;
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
  try {
    activeClip?.pause();
  } catch {
    /* already stopped */
  }
  releaseActiveClip();
}

/**
 * Plays a synthesized voice clip (the ElevenLabs mp3 the backend returns for
 * a chat reply) in the browser. Web only, like the rest of this file —
 * native has no entry point here yet, so callers should check the platform
 * (or just rely on this becoming a no-op) and fall back to speak() when this
 * fails for any reason: no ElevenLabs configured, a network error, or a
 * platform where blob audio isn't available.
 */
export function speakBlob(blob: Blob, options: { onEnd?: () => void } = {}): void {
  const win = globalWindow();
  const AudioCtor = win?.Audio as (new (src?: string) => {
    play(): Promise<void>;
    pause(): void;
    onended: (() => void) | null;
    onerror: (() => void) | null;
  }) | undefined;
  const URLCtor = win?.URL as { createObjectURL(b: Blob): string; revokeObjectURL(u: string): void } | undefined;

  if (typeof AudioCtor !== 'function' || !URLCtor) {
    options.onEnd?.();
    return;
  }

  try {
    stopSpeaking(); // only one voice plays at a time
    const url = URLCtor.createObjectURL(blob);
    const audio = new AudioCtor(url);
    activeClip = audio;
    activeClipUrl = url;

    const finish = () => {
      releaseActiveClip();
      options.onEnd?.();
    };
    audio.onended = finish;
    audio.onerror = finish;
    void audio.play().catch(finish);
  } catch {
    releaseActiveClip();
    options.onEnd?.();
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

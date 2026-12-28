/**
 * Keeps the microphone open until the person is really done.
 *
 * Phones and browsers end a recognition session by themselves after a short
 * pause, whatever they were asked for. Each of those sessions is treated here
 * as one piece of a longer turn: it is started again and the words are joined,
 * until the person taps stop or has said nothing for a good while.
 */
import type { Listener, ListenHandlers } from './speech';

/** Quiet allowed after the last new word, and before the first one. */
export const QUIET_AFTER_WORDS_MS = 6000;
export const QUIET_BEFORE_WORDS_MS = 10000;
/** A mic is never left open longer than this. */
const LONGEST_MS = 120000;
const RESTART_MS = 150;
/** Errors that another try will not cure. */
const FATAL = ['not-allowed', 'service-not-allowed', 'audio-capture', 'network', 'language-not-supported', 'permission_blocked', 'permission_denied', 'unsupported'];

export interface SegmentEvents {
  /** Everything heard in this session so far. */
  words: (final: string, interim: string) => void;
  error: (code: string) => void;
  end: () => void;
}

/** One platform's recognition, a single session at a time. */
export interface Engine {
  start(events: SegmentEvents): void;
  stop(): void;
  abort(): void;
  /** Called once when the turn is over. */
  close?(): void;
}

const join = (a: string, b: string) => [a, b].map((s) => s.trim()).filter(Boolean).join(' ');

export function keptListener(engine: Engine, handlers: ListenHandlers): Listener {
  let kept = '';
  let final = '';
  let interim = '';
  let running = false;
  /** False once stop, silence or a fatal error has said this turn is ending. */
  let wanted = false;
  let inSegment = false;
  let fatal = false;
  let failures = 0;
  let quiet: ReturnType<typeof setTimeout> | null = null;
  let limit: ReturnType<typeof setTimeout> | null = null;
  let again: ReturnType<typeof setTimeout> | null = null;

  const clear = () => {
    for (const t of [quiet, limit, again]) if (t) clearTimeout(t);
    quiet = limit = again = null;
  };

  function finish(deliver: boolean) {
    if (!running) return;
    running = false;
    wanted = false;
    clear();
    engine.close?.();
    const said = join(kept, join(final, interim));
    if (deliver && said) handlers.onResult(said);
    handlers.onEnd?.();
  }

  function end() {
    wanted = false;
    if (inSegment) engine.stop();
    // Between two sessions there is nothing to stop.
    else finish(true);
  }

  function waitForQuiet(ms: number) {
    if (quiet) clearTimeout(quiet);
    quiet = setTimeout(end, ms);
  }

  function segment() {
    again = null;
    inSegment = true;
    final = '';
    interim = '';
    engine.start({
      words(nextFinal, nextInterim) {
        if (!running || (nextFinal === final && nextInterim === interim)) return;
        final = nextFinal;
        interim = nextInterim;
        const said = join(kept, join(final, interim));
        if (!said) return;
        failures = 0;
        handlers.onPartial?.(said);
        if (wanted) waitForQuiet(QUIET_AFTER_WORDS_MS);
      },
      error(code) {
        if (!running) return;
        if (FATAL.includes(code)) {
          fatal = true;
          wanted = false;
          handlers.onError?.(code);
        } else {
          failures += 1;
        }
      },
      end() {
        if (!running || !inSegment) return;
        inSegment = false;
        kept = join(kept, join(final, interim));
        final = '';
        interim = '';
        // Repeated failures with nothing heard would otherwise loop.
        if (wanted && failures < 5) again = setTimeout(segment, RESTART_MS);
        else {
          if (!fatal && !kept && wanted) handlers.onError?.('no-speech');
          finish(true);
        }
      },
    });
  }

  return {
    start() {
      if (running) return;
      running = true;
      wanted = true;
      fatal = false;
      failures = 0;
      kept = '';
      waitForQuiet(QUIET_BEFORE_WORDS_MS);
      limit = setTimeout(end, LONGEST_MS);
      segment();
    },
    stop() {
      if (running) end();
    },
    abort() {
      if (!running) return;
      running = false;
      wanted = false;
      clear();
      engine.abort();
      engine.close?.();
    },
  };
}

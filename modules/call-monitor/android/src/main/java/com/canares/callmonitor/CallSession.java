package com.canares.callmonitor;

/**
 * Turns the phone-state broadcasts into "a call session began" and "a call
 * session ended". Deliberately knows nothing else: Android sends each state
 * twice to an app holding the call-log permission (once with the number, once
 * without), a second call can ring during the first, and dialers differ — so
 * the broadcast is only used as the trigger, and what actually happened is
 * read from the call log afterwards (see CallLogReader).
 */
final class CallSession {
  static final int NONE = 0;
  static final int BEGIN = 1;
  static final int END = 2;

  /** A session left open longer than this was lost to a reboot or a kill, not still in progress. */
  static final long MAX_SESSION_MS = 6L * 60L * 60L * 1000L;
  private static final long FALLBACK_LOOKBACK_MS = 10L * 60L * 1000L;

  private CallSession() {}

  static int onState(boolean inCall, boolean idleNow) {
    if (!idleNow && !inCall) return BEGIN;
    if (idleNow && inCall) return END;
    return NONE;
  }

  /** How far back in the call log to look once a session ends. */
  static long lookbackStart(long sessionStartedAt, long now) {
    if (sessionStartedAt <= 0L || sessionStartedAt > now || now - sessionStartedAt > MAX_SESSION_MS) {
      return now - FALLBACK_LOOKBACK_MS;
    }
    return sessionStartedAt;
  }
}

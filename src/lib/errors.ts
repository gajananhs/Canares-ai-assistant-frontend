import { ApiError } from '../api/client';
import { describeError, isTransientError } from './errorText';

export { describeError, isTransientError };

/** Human-readable text for any thrown value. */
export function friendlyError(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!(err instanceof ApiError)) return fallback;
  const base = describeError(err.code, err.message, fallback);
  // describeError maps NETWORK_ERROR/TIMEOUT to fixed, code-level text,
  // discarding whatever classifyNativeFetchError (client.ts) already worked
  // out for this specific failure — the one place that's actually known.
  // Appending it here, rather than in describeError itself, keeps
  // describeError a pure code→text mapping that's still unit-testable
  // without constructing a real ApiError.
  const underlying =
    err.details && typeof err.details === 'object' && 'underlying' in err.details
      ? String((err.details as { underlying?: unknown }).underlying)
      : null;
  return underlying ? `${base} (${underlying})` : base;
}

/** True when retrying in a moment is likely to succeed. */
export function isTransient(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return isTransientError(err.code, err.message);
}

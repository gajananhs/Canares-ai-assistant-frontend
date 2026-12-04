import { ApiError } from '../api/client';
import { describeError, isTransientError } from './errorText';

export { describeError, isTransientError };

/** Human-readable text for any thrown value. */
export function friendlyError(err: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!(err instanceof ApiError)) return fallback;
  return describeError(err.code, err.message, fallback);
}

/** True when retrying in a moment is likely to succeed. */
export function isTransient(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  return isTransientError(err.code, err.message);
}

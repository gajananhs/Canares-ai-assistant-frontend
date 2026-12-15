/**
 * Pure mapping from an error's code and message to text worth showing a
 * person. No imports, so it can be unit-tested on its own.
 *
 * Backend errors sometimes carry a provider payload verbatim — a Gemini 503
 * arrives as `Structured AI generation failed: {"error":{"code":503,...}}` —
 * and that is noise in a chat bubble.
 */
export function describeError(code: string, message: string, fallback: string): string {
  const raw = message ?? '';

  if (/"code"\s*:\s*503|UNAVAILABLE|high demand/i.test(raw)) {
    return 'Gemini is busy right now. Give it a few seconds and try again.';
  }
  if (/"code"\s*:\s*429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return 'The Gemini quota for this key is exhausted. Try again later, or check the key’s limits.';
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|API key/i.test(raw)) {
    return 'The backend’s Gemini API key was rejected. Check GEMINI_API_KEY on the server.';
  }
  if (code === 'TIMEOUT') {
    return 'The server took too long to respond. It may have been asleep — try again.';
  }
  if (code === 'NETWORK_ERROR') {
    // `message` here is already classifyNativeFetchError's own label
    // (client.ts) — e.g. "Connection problem." or "Could not resolve the
    // server address (DNS)." — specific to this failure, not a generic
    // fallback string that would throw that classification away.
    return raw || 'Cannot reach the backend. Check your connection and try again.';
  }

  // Strip an embedded JSON blob from anything else rather than printing it.
  const withoutJson = raw.replace(/\{.*\}/s, '').replace(/[:\s-]+$/, '').trim();
  return withoutJson.length > 0 ? withoutJson : fallback;
}

/** True when retrying in a moment is likely to succeed. */
export function isTransientError(code: string, message: string): boolean {
  if (code === 'TIMEOUT' || code === 'NETWORK_ERROR') return true;
  return /"code"\s*:\s*(502|503|504)|UNAVAILABLE|high demand/i.test(message ?? '');
}

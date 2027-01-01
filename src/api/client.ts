import { STORAGE_KEYS, storage } from '../lib/storage';

/**
 * Base URL of the CanaresAI backend. Set EXPO_PUBLIC_API_BASE_URL at build time
 * (Render env var / .env). Falls back to the deployed Render backend.
 */
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL || 'https://canares-ai-assistant-backend.onrender.com'
).replace(/\/+$/, '');

export const API_PREFIX = '/api/v1';

/**
 * Where this very app is hosted on the web — used to build links to its own
 * standalone web pages (e.g. app/whatsapp-connect.tsx) from native, where
 * there's no window.location to read it from. Set EXPO_PUBLIC_APP_WEB_URL
 * at build time if the web build ever moves off this Render service.
 */
export const APP_WEB_URL = (
  process.env.EXPO_PUBLIC_APP_WEB_URL || 'https://canares-ai-assistant.onrender.com'
).replace(/\/+$/, '');

/**
 * Render's free instances sleep after idling and can take the best part of a
 * minute to answer the first request. The default allows for that; endpoints
 * that also wait on a model get longer still via `timeoutMs`.
 */
export const DEFAULT_TIMEOUT_MS = 75_000;
export const SLOW_TIMEOUT_MS = 120_000;

/**
 * Best-effort classification of a native fetch failure into something more
 * useful than "network error". Important limitation, stated plainly rather
 * than glossed over: React Native's `fetch` on Android collapses almost
 * every underlying native cause (DNS failure, TLS/certificate failure, the
 * connection being refused, the device being offline) into the *same*
 * `TypeError: Network request failed`, with no machine-readable code — this
 * is a known limitation of RN's networking layer, not something this app can
 * fix from JS. So this function pattern-matches substrings that occasionally
 * DO come through (a Java exception class name, when the bridge happens to
 * forward one) and labels those; anything that doesn't match a known
 * pattern keeps the real message, verbatim, in `detail` — it is never
 * replaced with a guess, and it's always available even when `label` can't
 * be more specific than "Connection problem".
 */
function classifyNativeFetchError(err: unknown): { label: string; detail: string } {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  const text = detail.toLowerCase();

  if (/unknownhostexception|unable to resolve host|enotfound/.test(text)) {
    return { label: 'Could not resolve the server address (DNS)', detail };
  }
  if (/sslhandshake|ssl|certpathvalidator|certificateexception|trust anchor/.test(text)) {
    return { label: 'Secure connection (TLS) failed', detail };
  }
  if (/connect_rejected|econnrefused|connection refused/.test(text)) {
    return { label: 'The server refused the connection', detail };
  }
  if (/enoent|no such file|filenotfoundexception|eisdir|eacces|permission denied/.test(text)) {
    return { label: 'The selected file could not be read', detail };
  }
  if (/formdata|serializ/.test(text)) {
    return { label: 'Could not prepare the file for upload', detail };
  }
  if (/network request failed|einval|socket|econnreset|network is unreachable|enetunreach/.test(text)) {
    return { label: 'Connection problem', detail };
  }
  return { label: 'Connection problem', detail };
}

/** Error carrying the backend's own code and HTTP status. */
export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface BackendEnvelope<T> {
  success: boolean;
  data: T;
  meta?: unknown;
  requestId?: string | null;
  error?: { code?: string; message?: string; details?: unknown };
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface RequestOptions {
  method?: Method;
  body?: unknown;
  /** FormData for multipart uploads; `body` is ignored when set. */
  form?: FormData;
  /** Skip the Authorization header (auth endpoints). */
  anonymous?: boolean;
  /** Internal: prevents refresh recursion. */
  skipRefresh?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/** Called when refresh fails, so the app can drop to the login screen. */
let onUnauthorized: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

/** Only these answers mean the sign-in itself was refused. */
export const isSessionOver = (err: unknown) => err instanceof ApiError && (err.status === 401 || err.status === 403);

/** Serialises refresh so parallel 401s trigger only one refresh round-trip. */
let refreshInFlight: Promise<boolean> | null = null;

/**
 * False means the server said this session is over. When it could not be asked
 * (no network, server asleep or restarting) this throws, and the person stays
 * signed in.
 */
async function refreshAccessToken(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = await storage.get(STORAGE_KEYS.refreshToken);
    if (!refreshToken) return false;
    try {
      const data = await request<{ accessToken: string; refreshToken: string }>(
        '/auth/refresh',
        { method: 'POST', body: { refreshToken }, anonymous: true, skipRefresh: true }
      );
      await storage.set(STORAGE_KEYS.accessToken, data.accessToken);
      await storage.set(STORAGE_KEYS.refreshToken, data.refreshToken);
      return true;
    } catch (err) {
      if (!isSessionOver(err)) {
        throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server right now. Try again in a minute.');
      }
      await storage.remove(STORAGE_KEYS.accessToken);
      await storage.remove(STORAGE_KEYS.refreshToken);
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    form,
    anonymous = false,
    skipRefresh = false,
    signal,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (form) {
    // Let fetch set the multipart boundary itself.
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (!anonymous) {
    const token = await storage.get(STORAGE_KEYS.accessToken);
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  // Render free instances cold-start, so the timeout is generous.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (signal) signal.addEventListener('abort', () => controller.abort(), { once: true });

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${API_PREFIX}${path}`, {
      method,
      headers,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiError(
        0,
        'TIMEOUT',
        'The server took too long to respond. It may have been asleep — try again.'
      );
    }
    // The generic message above is all a user needs, but on its own it's
    // indistinguishable from a real DNS/connectivity failure — which made a
    // very different native-only cause (a FormData upload whose native fetch
    // throws for a reason that has nothing to do with reachability) look
    // identical to "no internet". Logging the underlying error here costs
    // nothing and is the one thing that makes the next occurrence
    // diagnosable from a Metro/logcat capture instead of a guess.
    const { label, detail: underlying } = classifyNativeFetchError(err);
    if (__DEV__) console.warn('[api] fetch failed', { path, method, form: Boolean(form), underlying });
    throw new ApiError(0, 'NETWORK_ERROR', `${label}.`, { underlying });
  }
  clearTimeout(timer);

  if (response.status === 401 && !anonymous && !skipRefresh) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      return request<T>(path, { ...options, skipRefresh: true });
    }
    onUnauthorized?.();
  }

  const raw = await response.text();
  let payload: BackendEnvelope<T> | null = null;
  if (raw) {
    try {
      payload = JSON.parse(raw) as BackendEnvelope<T>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok || payload?.success === false) {
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? `Request failed with status ${response.status}`,
      payload?.error?.details
    );
  }

  return (payload?.data ?? (null as unknown)) as T;
}

/**
 * `fetch` gives no upload-progress events in React Native, so a progress bar
 * needs XMLHttpRequest instead — but only when a caller actually asks for
 * progress. Every other upload (OCR's included) keeps going through the
 * ordinary `request()`/`fetch` path unchanged, so nothing that already works
 * is put at risk for a feature only one screen needs.
 */
async function uploadWithProgress<T>(
  path: string,
  form: FormData,
  onUploadProgress: (fraction: number) => void,
  timeoutMs: number,
  skipRefresh = false
): Promise<T> {
  const token = await storage.get(STORAGE_KEYS.accessToken);

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${API_PREFIX}${path}`);
    xhr.timeout = timeoutMs;
    xhr.setRequestHeader('Accept', 'application/json');
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    // No manual Content-Type here either — same rule as the fetch path:
    // XHR sets the multipart boundary itself.

    if (xhr.upload) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onUploadProgress(e.loaded / e.total);
      };
    }

    xhr.ontimeout = () => {
      reject(new ApiError(0, 'TIMEOUT', 'The server took too long to respond. It may have been asleep — try again.'));
    };
    xhr.onerror = () => {
      reject(new ApiError(0, 'NETWORK_ERROR', 'Connection problem.', { underlying: 'XMLHttpRequest error event' }));
    };
    xhr.onload = () => {
      void (async () => {
        if (xhr.status === 401 && !skipRefresh) {
          let refreshed = false;
          try {
            refreshed = await refreshAccessToken();
          } catch (err) {
            reject(err);
            return;
          }
          if (refreshed) {
            try {
              resolve(await uploadWithProgress<T>(path, form, onUploadProgress, timeoutMs, true));
            } catch (err) {
              reject(err);
            }
            return;
          }
          onUnauthorized?.();
        }

        let payload: BackendEnvelope<T> | null = null;
        try {
          payload = xhr.responseText ? (JSON.parse(xhr.responseText) as BackendEnvelope<T>) : null;
        } catch {
          payload = null;
        }

        if (xhr.status < 200 || xhr.status >= 300 || payload?.success === false) {
          reject(
            new ApiError(
              xhr.status,
              payload?.error?.code ?? 'REQUEST_FAILED',
              payload?.error?.message ?? `Request failed with status ${xhr.status}`,
              payload?.error?.details
            )
          );
          return;
        }
        resolve((payload?.data ?? (null as unknown)) as T);
      })();
    };

    xhr.send(form);
  });
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'PATCH', body }),
  del: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'DELETE', body }),
  upload: <T>(
    path: string,
    form: FormData,
    options?: RequestOptions & { onUploadProgress?: (fraction: number) => void }
  ) => {
    const { onUploadProgress, ...rest } = options ?? {};
    if (onUploadProgress) {
      return uploadWithProgress<T>(path, form, onUploadProgress, rest.timeoutMs ?? SLOW_TIMEOUT_MS);
    }
    return request<T>(path, { ...rest, method: 'POST', form });
  },
};

export interface FetchedFile {
  blob: Blob;
  contentType: string | null;
  fileName: string | null;
}

/**
 * For endpoints that return raw bytes (a document's own file) rather than
 * the usual JSON envelope — request()/api.* can't be reused here since they
 * always parse the body as JSON.
 */
export async function fetchPrivateFile(path: string, timeoutMs = SLOW_TIMEOUT_MS): Promise<FetchedFile> {
  async function attempt(skipRefresh: boolean): Promise<Response> {
    const headers: Record<string, string> = {};
    const token = await storage.get(STORAGE_KEYS.accessToken);
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`${API_BASE_URL}${API_PREFIX}${path}`, { headers, signal: controller.signal });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new ApiError(0, 'TIMEOUT', 'The server took too long to respond. Try again.');
      }
      throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the CanaresAI backend.');
    } finally {
      clearTimeout(timer);
    }
  }

  let response = await attempt(false);
  if (response.status === 401) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      response = await attempt(true);
    } else {
      onUnauthorized?.();
    }
  }

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    try {
      const payload = JSON.parse(await response.text()) as BackendEnvelope<unknown>;
      message = payload?.error?.message ?? message;
    } catch {
      /* body wasn't the usual JSON error envelope */
    }
    throw new ApiError(response.status, 'REQUEST_FAILED', message);
  }

  const blob = await response.blob();
  return {
    blob,
    contentType: response.headers.get('content-type'),
    fileName: response.headers.get('content-disposition')?.match(/filename="?([^"]+)"?/)?.[1] ?? null,
  };
}

/**
 * The backend wraps collections under a named key inside `data`
 * (`{ reminders: [...] }`, `{ calls: [...] }`, `{ notifications: [...] }`).
 * Some endpoints return a bare array instead, so accept either and always
 * hand back an array — a screen should never crash on a shape change.
 */
export function unwrapList<T>(data: unknown, key: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === 'object') {
    const named = (data as Record<string, unknown>)[key];
    if (Array.isArray(named)) return named as T[];
    // Fall back to the first array-valued property.
    for (const value of Object.values(data as Record<string, unknown>)) {
      if (Array.isArray(value)) return value as T[];
    }
  }
  return [];
}

/** Same idea for single objects wrapped under a key, e.g. `{ user: {...} }`. */
export function unwrapObject<T>(data: unknown, key: string): T {
  if (data && typeof data === 'object' && key in (data as Record<string, unknown>)) {
    return (data as Record<string, T>)[key];
  }
  return data as T;
}

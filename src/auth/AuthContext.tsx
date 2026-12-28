import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { isSessionOver, setUnauthorizedHandler } from '../api/client';
import { auth as authApi } from '../api/endpoints';
import type { User } from '../api/types';
import { clearUserScopedData, STORAGE_KEYS, storage } from '../lib/storage';
import { disableCallMonitor } from '../lib/callMonitor';
import { unregisterCurrentPushToken } from '../lib/pushNotifications';

interface AuthState {
  user: User | null;
  /** True until the stored session has been read from disk. */
  initializing: boolean;
  /** True while a login/register/logout request is in flight. */
  busy: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: { name: string; email: string; password: string; timezone?: string }) => Promise<void>;
  /** Completes phone-OTP sign-in/sign-up (the code itself was already sent
   *  via authApi.requestPhoneOtp). Returns whether this created a new
   *  account, so the caller can route first-timers somewhere appropriate. */
  signInWithPhone: (input: { phoneNumber: string; code: string; name?: string }) => Promise<{ isNewUser: boolean }>;
  /** Completes Google sign-in/sign-up given the ID token from the Google
   *  prompt (see src/auth/useGoogleSignIn.ts). */
  signInWithGoogle: (idToken: string) => Promise<{ isNewUser: boolean }>;
  signOut: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [busy, setBusy] = useState(false);
  // clearSession must know who is leaving, and it is called from callbacks
  // that would otherwise close over a stale user.
  const userRef = useRef<User | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const clearSession = useCallback(async () => {
    // Remove this account's local content before forgetting who they were,
    // so the next person to use this browser cannot open it.
    await clearUserScopedData(userRef.current?.id ?? null);
    // This phone must stop reporting calls for an account that is no longer
    // signed in on it. Local only: by the time clearSession runs the session
    // may already be gone, so the backend-side revoke is signOut's job below.
    await disableCallMonitor({ unregister: false }).catch(() => undefined);
    setUser(null);
    await storage.remove(STORAGE_KEYS.accessToken);
    await storage.remove(STORAGE_KEYS.refreshToken);
    await storage.remove(STORAGE_KEYS.user);
  }, []);

  // A failed token refresh drops the app back to the login screen.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void clearSession();
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  // Restore the session on cold start, then revalidate against the backend.
  useEffect(() => {
    let cancelled = false;

    (async () => {
      const [token, cachedUser] = await Promise.all([
        storage.get(STORAGE_KEYS.accessToken),
        storage.get(STORAGE_KEYS.user),
      ]);

      if (!cancelled && cachedUser) {
        try {
          setUser(JSON.parse(cachedUser) as User);
        } catch {
          /* corrupt cache — ignored */
        }
      }

      if (token) {
        try {
          const fresh = await authApi.me();
          if (!cancelled) {
            setUser(fresh);
            await storage.set(STORAGE_KEYS.user, JSON.stringify(fresh));
          }
        } catch (err) {
          // Sign out only when the server refused the session. A server that is
          // asleep or unreachable leaves the person signed in.
          if (!cancelled && isSessionOver(err)) await clearSession();
        }
      }

      if (!cancelled) setInitializing(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const persistSession = useCallback(
    async (session: { user: User; accessToken: string; refreshToken: string }) => {
      await storage.set(STORAGE_KEYS.accessToken, session.accessToken);
      await storage.set(STORAGE_KEYS.refreshToken, session.refreshToken);
      await storage.set(STORAGE_KEYS.user, JSON.stringify(session.user));
      setUser(session.user);
    },
    []
  );

  const signIn = useCallback(
    async (email: string, password: string) => {
      setBusy(true);
      try {
        const session = await authApi.login({ email: email.trim().toLowerCase(), password });
        await persistSession(session);
      } finally {
        setBusy(false);
      }
    },
    [persistSession]
  );

  const signUp = useCallback(
    async (input: { name: string; email: string; password: string; timezone?: string }) => {
      setBusy(true);
      try {
        const session = await authApi.register({
          name: input.name.trim(),
          email: input.email.trim().toLowerCase(),
          password: input.password,
          timezone: input.timezone ?? deviceTimezone(),
        });
        await persistSession(session);
      } finally {
        setBusy(false);
      }
    },
    [persistSession]
  );

  const signInWithPhone = useCallback(
    async (input: { phoneNumber: string; code: string; name?: string }) => {
      setBusy(true);
      try {
        const session = await authApi.verifyPhoneOtp({
          phoneNumber: input.phoneNumber.trim(),
          code: input.code.trim(),
          name: input.name?.trim() || undefined,
        });
        await persistSession(session);
        return { isNewUser: session.isNewUser };
      } finally {
        setBusy(false);
      }
    },
    [persistSession]
  );

  const signInWithGoogle = useCallback(
    async (idToken: string) => {
      setBusy(true);
      try {
        const session = await authApi.googleSignIn(idToken);
        await persistSession(session);
        return { isNewUser: session.isNewUser };
      } finally {
        setBusy(false);
      }
    },
    [persistSession]
  );

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      // Deactivate this device's push token first, while the account's auth
      // header is still present — the backend route is authenticated, so
      // this would 401 once clearSession() below removes it. Best-effort:
      // never block sign-out on it.
      await unregisterCurrentPushToken().catch(() => undefined);
      // Same reasoning for "Missed & declined calls": revoke this phone's
      // reporting token on the backend while the request can still be authorized.
      await disableCallMonitor().catch(() => undefined);
      await authApi.logout().catch(() => undefined); // best-effort; always clear locally
    } finally {
      await clearSession();
      setBusy(false);
    }
  }, [clearSession]);

  const refreshUser = useCallback(async () => {
    const fresh = await authApi.me();
    setUser(fresh);
    await storage.set(STORAGE_KEYS.user, JSON.stringify(fresh));
  }, []);

  const value = useMemo<AuthState>(
    () => ({ user, initializing, busy, signIn, signUp, signInWithPhone, signInWithGoogle, signOut, refreshUser }),
    [user, initializing, busy, signIn, signUp, signInWithPhone, signInWithGoogle, signOut, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

import { useCallback, useRef, useState } from 'react';
import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';

/**
 * Google "Sign in with Google" for NATIVE builds (Android/iOS), via the
 * device's own native account picker (Google Play Services on Android) —
 * no browser tab involved, unlike the web build's implementation (see
 * useGoogleSignIn.web.ts). Metro picks this file for native builds and the
 * ".web" one for the web build automatically, by filename convention.
 *
 * GoogleSignin.configure() only ever needs the WEB OAuth client ID (not the
 * Android one) — Google Play Services matches the caller to the right
 * Android OAuth client itself, from the app's package name and
 * signing-certificate SHA-1 that were registered against it in Google Cloud
 * Console (see console.cloud.google.com/auth/clients). The ID token this
 * hands back is verified server-side in POST /auth/google (see
 * src/api/endpoints.ts -> auth.googleSignIn), same as the web build.
 */
let configuredWebClientId: string | null = null;

export function useGoogleSignIn() {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const configured = Boolean(webClientId);

  if (webClientId && configuredWebClientId !== webClientId) {
    GoogleSignin.configure({ webClientId });
    configuredWebClientId = webClientId;
  }

  const [idToken, setIdToken] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lets a user hit the button again after cancelling or an error without
  // the stale previous idToken (if any) looking unchanged to the caller.
  const attempt = useRef(0);

  const promptAsync = useCallback(async () => {
    const thisAttempt = ++attempt.current;
    setCancelled(false);
    setError(null);
    try {
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      // Google's native sign-in (Android's Credential Manager under the
      // hood) remembers the account from last time and, when there's only
      // one on the device, hands it straight back instead of showing the
      // picker — the same "one tap" behaviour Google apps use for a
      // returning user, but not what we want on *every* tap of "Sign in
      // with Google" here. signOut() first clears that remembered session
      // (it's a local, synchronous-feeling no-op if there wasn't one), so
      // signIn() always shows the full account chooser, "Add another
      // account" included.
      await GoogleSignin.signOut().catch(() => {});
      const response = await GoogleSignin.signIn();
      if (attempt.current !== thisAttempt) return; // a newer attempt started
      if (response.type === 'success') {
        setIdToken(response.data.idToken);
      } else {
        setCancelled(true);
      }
    } catch (err) {
      if (attempt.current !== thisAttempt) return;
      if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) {
        setCancelled(true);
      } else {
        setError(err instanceof Error ? err.message : 'Google sign-in failed.');
      }
    }
  }, []);

  return { configured, request: null, promptAsync, idToken, cancelled, error };
}

import { useMemo } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Google from 'expo-auth-session/providers/google';

/**
 * Lets the web popup / in-app browser tab close itself and hand the result
 * back to whichever screen called promptAsync() — required once per app,
 * and cheap to call unconditionally on every import of this module.
 */
WebBrowser.maybeCompleteAuthSession();

/**
 * Google "Sign in with Google" for the WEB build, via the browser-based
 * implicit/id_token flow: no client secret involved anywhere (these are
 * public OAuth client IDs, safe to ship in the app), the ID token Google
 * hands back is verified server-side in POST /auth/google (see
 * src/api/endpoints.ts -> auth.googleSignIn).
 *
 * Native (Android/iOS) uses a different implementation — see
 * useGoogleSignIn.ts (no ".web") — that drives the device's native Google
 * account picker via @react-native-google-signin/google-signin instead of a
 * browser tab; Metro picks whichever file matches the build platform.
 *
 * Needs an OAuth 2.0 client of type "Web application" (for this build)
 * created in the same Google Cloud project as the existing Calendar OAuth
 * client — see console.cloud.google.com/auth/clients for that project. Its
 * client ID goes in EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (a build-time env var,
 * safe to expose to the client bundle).
 */
export function useGoogleSignIn() {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const configured = Boolean(webClientId);

  // expo-auth-session's Google provider throws during render (not just when
  // prompted) if the client ID for the *current* platform is `undefined` —
  // it wants an empty string instead before real IDs are configured. Falling
  // back to '' here keeps the screen rendering either way; continueWithGoogle
  // in the screens checks `configured` before ever calling promptAsync(), so
  // an empty id is never actually sent anywhere.
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: webClientId ?? '',
  });

  const idToken = useMemo(
    () => (response?.type === 'success' ? response.params.id_token : null),
    [response]
  );
  const cancelled = response?.type === 'cancel' || response?.type === 'dismiss';
  const error = response?.type === 'error' ? response.error?.message || 'Google sign-in failed.' : null;

  return { configured, request, promptAsync, idToken, cancelled, error };
}

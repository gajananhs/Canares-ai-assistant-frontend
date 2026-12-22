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
 * Google "Sign in with Google" via the implicit/id_token flow: no client
 * secret involved anywhere (these are public OAuth client IDs, safe to ship
 * in the app), the ID token Google hands back is verified server-side in
 * POST /auth/google (see src/api/endpoints.ts -> auth.googleSignIn).
 *
 * Needs an OAuth 2.0 client of type "Web application" (for the Expo web
 * build) and one of type "Android" (package com.canares.aiassistant, with
 * the app's signing-certificate SHA-1 registered) created in the same
 * Google Cloud project as the existing Calendar OAuth client — see
 * console.cloud.google.com/auth/clients for that project. Their client IDs
 * go in EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID / EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID
 * (build-time env vars, safe to expose to the client bundle).
 */
export function useGoogleSignIn() {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const androidClientId = process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
  const configured = Boolean(webClientId || androidClientId);

  // On native, do NOT override the redirect URI: Google's Android OAuth
  // client policy requires it to use the app's *package name* as the custom
  // scheme (expo-auth-session's own default, `com.canares.aiassistant:/oauth
  // redirect`) — any other scheme (this used to point at the app's own
  // "canaresai" scheme instead) is rejected outright with "Error 400:
  // invalid_request / doesn't comply with Google's OAuth 2.0 policy for
  // keeping apps secure". For Android to actually catch that redirect, the
  // package name itself has to be registered as one of the app's schemes
  // too — see the `scheme` array in app.config.js.

  // expo-auth-session's Google provider throws during render (not just when
  // prompted) if the client ID for the *current* platform is `undefined` —
  // it wants an empty string instead before real IDs are configured. Falling
  // back to '' here keeps the screen rendering either way; continueWithGoogle
  // in the screens checks `configured` before ever calling promptAsync(), so
  // an empty id is never actually sent anywhere.
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    webClientId: webClientId ?? '',
    androidClientId: androidClientId ?? '',
  });

  const idToken = useMemo(
    () => (response?.type === 'success' ? response.params.id_token : null),
    [response]
  );
  const cancelled = response?.type === 'cancel' || response?.type === 'dismiss';
  const error = response?.type === 'error' ? response.error?.message || 'Google sign-in failed.' : null;

  return { configured, request, promptAsync, idToken, cancelled, error };
}

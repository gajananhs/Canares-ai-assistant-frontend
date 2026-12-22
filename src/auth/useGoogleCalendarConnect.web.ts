import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { calendar as calendarApi } from '../api/endpoints';
import type { CalendarConnection } from '../api/types';

/**
 * Lets the popup close itself and hand the result back to promptAsync()
 * below — same call useGoogleSignIn.web.ts makes for "Sign in with
 * Google", required once per app and cheap to call unconditionally.
 */
WebBrowser.maybeCompleteAuthSession();

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

/** Google's OAuth endpoints — fixed, so there's no discovery-document fetch
 *  to wait on before the popup can open. */
const discovery = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};

/**
 * Starts the Google Calendar connection on the WEB build via a real
 * expo-auth-session popup — the same mechanism useGoogleSignIn.web.ts
 * already uses for "Sign in with Google", just requesting an authorization
 * *code* (CALENDAR_SCOPE, offline access) instead of an id token. No full
 * page navigation to accounts.google.com and back: the popup closes itself
 * and this resolves in place, the same shape native's implementation
 * already returns (see useGoogleCalendarConnect.ts, no ".web").
 *
 * Reuses EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID — the same public "Web
 * application" OAuth client "Sign in with Google" already uses on web and
 * native both — rather than the old browser-redirect flow's separate
 * GOOGLE_OAUTH_* client, which depended on a client secret the backend
 * didn't have configured. The backend exchanges the code this returns
 * against the matching GOOGLE_SIGNIN_WEB_CLIENT_* secret (see
 * POST /calendar/google/connect-web).
 */
export async function connectGoogleCalendar(): Promise<{ note: string; connection?: CalendarConnection }> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (!webClientId) {
    throw new Error('Google sign-in is not set up yet.');
  }

  const redirectUri = AuthSession.makeRedirectUri();

  const request = new AuthSession.AuthRequest({
    clientId: webClientId,
    scopes: [CALENDAR_SCOPE],
    responseType: AuthSession.ResponseType.Code,
    redirectUri,
    // access_type/prompt aren't part of AuthRequest's typed options, but
    // Google's own auth endpoint reads them like any other query param —
    // offline access is what gets back a refresh token at all, and
    // prompt=consent forces that consent (and the refresh token with it)
    // even for an account that's already granted this scope once before.
    extraParams: { access_type: 'offline', prompt: 'consent' },
  });

  const result = await request.promptAsync(discovery);

  if (result.type === 'dismiss' || result.type === 'cancel') {
    return { note: 'Cancelled.' };
  }
  if (result.type !== 'success') {
    const message =
      result.type === 'error' ? result.error?.message ?? 'Google sign-in failed.' : 'Google sign-in failed.';
    throw new Error(message);
  }

  const code = result.params.code;
  if (!code) {
    throw new Error('Google did not return an authorization code. Try again.');
  }

  const { connection } = await calendarApi.googleConnectWeb(code, redirectUri);
  return { note: 'Connected.', connection };
}

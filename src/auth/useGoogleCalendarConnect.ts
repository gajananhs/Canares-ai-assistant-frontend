import { GoogleSignin, isErrorWithCode, statusCodes } from '@react-native-google-signin/google-signin';
import { calendar as calendarApi } from '../api/endpoints';
import type { CalendarConnection } from '../api/types';

/**
 * Starts the Google Calendar connection on NATIVE builds (Android/iOS), via
 * the device's own native account picker — no browser tab, unlike the web
 * build's implementation (see useGoogleCalendarConnect.web.ts). Metro picks
 * this file for native builds and the ".web" one for the web build
 * automatically, by filename convention.
 *
 * This asks for a *different* GoogleSignin configuration than
 * useGoogleSignIn.ts's "Sign in with Google": offlineAccess (so Google
 * hands back a one-time serverAuthCode alongside the id token) and the
 * Calendar scope — both reconfigured here, immediately before signIn(), so
 * neither this nor the sign-in flow ever accidentally inherits the other's
 * scope/offlineAccess setting from a stale shared configuration.
 */
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';

export async function connectGoogleCalendar(): Promise<{ note: string; connection?: CalendarConnection }> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  if (!webClientId) {
    throw new Error('Google sign-in is not set up yet.');
  }

  // forceCodeForRefreshToken: Google otherwise sends a refresh token only the first time
  // consent is given, so reconnecting an already-approved account always failed.
  GoogleSignin.configure({ webClientId, offlineAccess: true, forceCodeForRefreshToken: true, scopes: [CALENDAR_SCOPE] });

  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  // Same reasoning as useGoogleSignIn.ts: force the full account picker
  // rather than silently reusing whichever account Credential Manager
  // remembers from last time.
  await GoogleSignin.signOut().catch(() => {});

  let serverAuthCode: string | null;
  try {
    const response = await GoogleSignin.signIn();
    if (response.type !== 'success') {
      return { note: 'Cancelled.' };
    }
    serverAuthCode = response.data.serverAuthCode;
  } catch (err) {
    if (isErrorWithCode(err) && err.code === statusCodes.SIGN_IN_CANCELLED) {
      return { note: 'Cancelled.' };
    }
    throw err instanceof Error ? err : new Error('Google sign-in failed.');
  }

  if (!serverAuthCode) {
    throw new Error('Google did not return an authorization code. Try again.');
  }

  const { connection } = await calendarApi.googleConnectNative(serverAuthCode);
  return { note: 'Connected.', connection };
}

import { Linking } from 'react-native';
import { calendar as calendarApi } from '../api/endpoints';
import type { CalendarConnection } from '../api/types';

/**
 * Starts the Google Calendar connection on the WEB build: the backend's
 * own browser-redirect consent flow (GOOGLE_OAUTH_* client — see
 * canaresai-backend's calendar.adapter.js), since there's no native account
 * picker to fall back on in a browser. Native uses a different
 * implementation — see useGoogleCalendarConnect.ts (no ".web") — that goes
 * through the device's own native Google Sign-In instead, no browser
 * involved. Metro picks this file for the web build and the native one for
 * Android/iOS builds, by filename convention.
 */
export async function connectGoogleCalendar(): Promise<{ note: string; connection?: CalendarConnection }> {
  const { authUrl } = await calendarApi.googleConnect();
  await Linking.openURL(authUrl);
  return { note: 'Finish the Google consent screen, then come back here.' };
}

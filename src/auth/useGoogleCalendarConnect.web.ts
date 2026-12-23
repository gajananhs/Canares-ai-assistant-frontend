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
 *
 * Opens Google's consent screen in a small centered popup window rather
 * than a full browser tab, so the person never leaves the app's own tab.
 * The backend's callback still finishes with a full-page redirect back to
 * this app's /events route — but inside that popup, not the opener — so
 * once the popup closes (consent given or window closed by hand) this
 * re-checks the connection status itself and reports what actually
 * happened, instead of relying on the popup's URL (which this code never
 * reads, same-origin or not).
 */
export async function connectGoogleCalendar(): Promise<{ note: string; connection?: CalendarConnection }> {
  const { authUrl } = await calendarApi.googleConnect();

  if (typeof window === 'undefined' || typeof window.open !== 'function') {
    await Linking.openURL(authUrl);
    return { note: 'Finish the Google consent screen, then come back here.' };
  }

  const width = 480;
  const height = 640;
  const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
  const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
  const popup = window.open(
    authUrl,
    'google_calendar_connect',
    `width=${width},height=${height},left=${left},top=${top},menubar=no,toolbar=no,location=yes,status=no,scrollbars=yes`
  );

  // Popup blocked by the browser — fall back to a normal tab so the flow
  // still works rather than silently doing nothing.
  if (!popup) {
    await Linking.openURL(authUrl);
    return { note: 'Finish the Google consent screen, then come back here.' };
  }

  await new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      if (popup.closed) {
        clearInterval(timer);
        resolve();
      }
    }, 500);
  });

  try {
    const { connections } = await calendarApi.connections();
    const active = (connections ?? []).find((c) => c.provider === 'google' && c.status === 'active');
    if (active) return { note: 'Google Calendar connected', connection: active };
  } catch {
    // Connection check failed — fall through to the generic note below;
    // the caller's own reload will pick up the real state either way.
  }
  return { note: 'Google Calendar window closed.' };
}

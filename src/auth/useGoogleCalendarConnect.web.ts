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
 * this app's /events route — but inside that popup, not the opener.
 *
 * Closing that popup is done from HERE (the opener), not by anything the
 * popup's own script does. An earlier version had the popup detect itself
 * (via window.opener, then window.name) and call window.close() on itself,
 * but browsers reset both window.opener and window.name on a top-level
 * cross-site navigation as an anti-tracking/anti-tabnabbing measure — and
 * this flow is exactly that: our origin -> accounts.google.com -> our
 * origin again, two cross-site hops — so neither signal reliably survives
 * the round trip, which is why the popup kept sitting open. Reading
 * popup.location from the opener has the opposite property: it throws
 * (cross-origin) the whole time the popup is on Google's domain, and
 * starts working again — readable, not reset — the instant it navigates
 * back to our own origin. That transition is what this polls for, and is
 * also the signal to close the popup outright, independent of whatever
 * state the popup's own document is in.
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

  // Boxed in an object rather than plain `let`s: TypeScript's control-flow
  // narrowing doesn't track reassignment that happens inside the
  // setInterval closure below, so bare `let`s declared with a union type
  // get permanently narrowed to their initial value at every later read.
  // A mutable object's properties aren't narrowed that way.
  const state: { outcome: 'connected' | 'error' | 'closed'; errorMessage: string | null } = {
    outcome: 'closed',
    errorMessage: null,
  };

  await new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      if (popup.closed) {
        clearInterval(timer);
        resolve();
        return;
      }

      // Still on Google's domain (or any other origin) — reading .location
      // throws a cross-origin SecurityError. That's the expected, common
      // case on every tick until the callback redirect lands; just keep
      // polling.
      let href: string;
      try {
        href = popup.location.href;
      } catch {
        return;
      }

      let url: URL;
      try {
        url = new URL(href);
      } catch {
        return;
      }
      if (url.pathname !== '/events') return;
      const calendarParam = url.searchParams.get('calendar');
      if (!calendarParam) return;

      if (calendarParam === 'connected') {
        state.outcome = 'connected';
      } else if (calendarParam === 'error') {
        state.outcome = 'error';
        state.errorMessage = url.searchParams.get('message');
      }
      clearInterval(timer);
      popup.close();
      resolve();
    }, 400);
  });

  if (state.outcome === 'error') {
    return { note: state.errorMessage || 'Could not connect Google Calendar.' };
  }

  try {
    const { connections } = await calendarApi.connections();
    const active = (connections ?? []).find((c) => c.provider === 'google' && c.status === 'active');
    if (active) return { note: 'Google Calendar connected', connection: active };
  } catch {
    // Connection check failed — fall through to the generic note below;
    // the caller's own reload will pick up the real state either way.
  }
  return state.outcome === 'connected'
    ? { note: 'Google Calendar connected' }
    : { note: 'Google Calendar window closed.' };
}

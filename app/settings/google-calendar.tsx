import FontAwesome5 from '@expo/vector-icons/FontAwesome5';
import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { ApiError } from '../../src/api/client';
import { calendar as calendarApi } from '../../src/api/endpoints';
import type { CalendarConnectionsResponse } from '../../src/api/types';
import { connectGoogleCalendar } from '../../src/auth/useGoogleCalendarConnect';
import { Body } from '../../src/components/ui';
import { Row, SettingsCard, SettingsPage, StatusPill, WideButton } from '../../src/components/SettingsCommon';
import { colors, spacing } from '../../src/theme';

/**
 * Google Calendar: connect the account, see when it last synced, and sync on
 * demand. The card loads its own status, and re-checks when the app comes
 * back to the front, since connecting sends the person out to Google's
 * consent screen and back.
 */
export default function GoogleCalendarSettings() {
  const [info, setInfo] = useState<CalendarConnectionsResponse | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(() => {
    calendarApi
      .connections()
      .then((res) => {
        setInfo(res);
        setLoadFailed(false);
      })
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const list = info?.connections ?? [];
  const connection = list.find((c) => c.provider === 'google' && c.status === 'active') ?? null;
  // Which flag gates "connect" depends on which flow this platform actually
  // uses (see useGoogleCalendarConnect): native goes through
  // GOOGLE_SIGNIN_WEB_CLIENT_*, web through the separate GOOGLE_OAUTH_*
  // client.
  const configured = Platform.OS === 'web' ? !!info?.googleOAuthConfigured : !!info?.googleSigninConfigured;

  /**
   * On native, goes straight through the device's own Google account picker
   * (see useGoogleCalendarConnect) and is done by the time this returns — no
   * waiting on the person to come back from a browser. On web, there's no
   * native picker to use, so it opens Google's own consent page in a popup
   * window, same as before.
   */
  async function connect() {
    setNote(null);
    setBusy(true);
    try {
      const { note, connection } = await connectGoogleCalendar();
      setNote(note);
      if (connection) refresh();
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : err instanceof Error ? err.message : 'Could not start the Google connection.');
    } finally {
      setBusy(false);
    }
  }

  /** Queues a pull from Google; the job runs on the backend. */
  async function sync() {
    setNote(null);
    setBusy(true);
    try {
      await calendarApi.sync();
      setNote('Sync started. Your events will show in Reminders shortly.');
      // The pull runs in the background; look again once it has had a moment.
      setTimeout(refresh, 4000);
    } catch (err) {
      setNote(err instanceof ApiError ? err.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsPage title="Google Calendar">
      <SettingsCard>
        <FontAwesome5 name="calendar-alt" solid size={28} color={colors.blue500} />
        <View style={{ marginBottom: spacing.sm }}>
          <Body muted>Shows your Google Calendar events alongside your reminders.</Body>
        </View>
        {!info ? (
          <Body muted>{loadFailed ? 'Could not check the calendar connection.' : 'Checking…'}</Body>
        ) : !configured ? (
          <StatusPill text="Not set up on the backend" tone="warn" />
        ) : (
          <>
            <StatusPill text={connection ? 'Connected' : 'Not connected'} tone={connection ? 'good' : 'neutral'} />
            {connection ? (
              <View style={{ marginTop: spacing.sm }}>
                {connection.accountEmail ? <Row label="Account" value={connection.accountEmail} /> : null}
                <Row
                  label="Last synced"
                  value={connection.lastSyncedAt ? new Date(connection.lastSyncedAt).toLocaleString() : 'Not synced yet'}
                />
              </View>
            ) : null}
            <View style={{ marginTop: spacing.sm }}>
              {connection ? (
                <WideButton outline icon="sync" title="Sync now" onPress={() => void sync()} loading={busy} />
              ) : (
                <WideButton icon="link" title="Connect Google Calendar" onPress={() => void connect()} loading={busy} />
              )}
            </View>
            {note ? (
              <View style={{ marginTop: spacing.sm }}>
                <Body muted>{note}</Body>
              </View>
            ) : null}
          </>
        )}
      </SettingsCard>
    </SettingsPage>
  );
}

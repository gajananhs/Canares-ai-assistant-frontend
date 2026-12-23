import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { Text } from '../src/components/Text';
import { ApiError } from '../src/api/client';
import { whatsappEmbeddedSignup } from '../src/api/endpoints';
import type { WhatsappEmbeddedSignupConfig, WhatsappTenantAccount } from '../src/api/types';
import { storage, STORAGE_KEYS } from '../src/lib/storage';
import { Body, Button, Card, ErrorNote, H1, H2, Loading, Pill } from '../src/components/ui';
import { colors, spacing } from '../src/theme';

/**
 * Meta Embedded Signup for WhatsApp Business — a public, standalone page
 * (not inside the (tabs) app shell) because Meta's signup flow only runs
 * inside the Facebook JS SDK, which only exists in a real web page. The
 * mobile app links out here rather than trying to embed the flow itself.
 *
 * Auth: this page needs to know which CanaresAI account is connecting a
 * number, same as every other screen, but it may be opened in a browser
 * that has never signed in here (e.g. the Android app opening this URL in
 * the system browser). So the link the app opens carries the current
 * access token in the URL fragment (`#token=...`, never a query string —
 * fragments are never sent to the server or logged); this page copies it
 * into the same storage every other screen reads from and then strips it
 * from the address bar. Opened instead from an already-logged-in web
 * session (no token in the link), it just uses that session as-is.
 */

type SignupStage = 'checking' | 'needsAuth' | 'notConfigured' | 'ready' | 'connecting' | 'done' | 'error';

function readTokenFromLocation(): string | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const hash = window.location.hash?.replace(/^#/, '') ?? '';
  const hashParams = new URLSearchParams(hash);
  const fromHash = hashParams.get('token');
  if (fromHash) return fromHash;
  // Fallback only — a query param can end up in server/proxy logs and
  // browser history, so the app should prefer the fragment form above.
  const query = new URLSearchParams(window.location.search);
  return query.get('token');
}

function stripTokenFromLocation() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  window.history.replaceState(null, '', window.location.pathname);
}

export default function WhatsappConnect() {
  const [stage, setStage] = useState<SignupStage>('checking');
  const [config, setConfig] = useState<WhatsappEmbeddedSignupConfig | null>(null);
  const [accounts, setAccounts] = useState<WhatsappTenantAccount[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sdkReady, setSdkReady] = useState(false);
  // FB.login's callback and the WA_EMBEDDED_SIGNUP postMessage arrive
  // separately and in no guaranteed order — Meta sends the ids (waba_id,
  // phone_number_id) only via the message event, and the code only via the
  // login callback — so each is stashed here until both are in hand.
  const pendingCode = useRef<string | null>(null);
  const pendingIds = useRef<{ wabaId: string; phoneNumberId: string } | null>(null);

  const loadAccounts = useCallback(() => {
    whatsappEmbeddedSignup
      .accounts()
      .then(setAccounts)
      .catch(() => {
        /* non-fatal — the connect flow itself doesn't depend on this list */
      });
  }, []);

  // Step 1: get a token into storage (from the link, or whatever's already
  // there), then load the public config needed to show the Connect button.
  useEffect(() => {
    if (Platform.OS !== 'web') {
      setStage('error');
      setError('Open this link in a web browser to connect WhatsApp.');
      return;
    }
    (async () => {
      const tokenFromLink = readTokenFromLocation();
      if (tokenFromLink) {
        await storage.set(STORAGE_KEYS.accessToken, tokenFromLink);
        stripTokenFromLocation();
      }
      const existingToken = await storage.get(STORAGE_KEYS.accessToken);
      if (!existingToken) {
        setStage('needsAuth');
        return;
      }
      try {
        const cfg = await whatsappEmbeddedSignup.config();
        setConfig(cfg);
        setStage(cfg.configured ? 'ready' : 'notConfigured');
        if (cfg.configured) loadAccounts();
      } catch (err) {
        setStage('error');
        setError(err instanceof ApiError ? err.message : 'Could not reach the server.');
      }
    })();
  }, [loadAccounts]);

  // Step 2: once config says signup is possible, load Meta's Facebook JS SDK.
  useEffect(() => {
    if (stage !== 'ready' || typeof window === 'undefined' || sdkReady) return;
    if ((window as any).FB) {
      setSdkReady(true);
      return;
    }
    (window as any).fbAsyncInit = function fbAsyncInit() {
      (window as any).FB.init({
        appId: config?.appId,
        autoLogAppUser: false,
        xfbml: false,
        version: config?.graphVersion || 'v21.0',
      });
      setSdkReady(true);
    };
    const script = document.createElement('script');
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.async = true;
    script.defer = true;
    document.body.appendChild(script);
  }, [stage, sdkReady, config]);

  // Step 3: Meta's iframe posts the connected WABA/number here — separately
  // from (and not necessarily after) FB.login's own callback below.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;
    function onMessage(event: MessageEvent) {
      if (event.origin !== 'https://www.facebook.com' && event.origin !== 'https://web.facebook.com') return;
      let data: any;
      try {
        data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
      } catch {
        return;
      }
      if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
      if (data.event === 'FINISH' || data.event === 'FINISH_ONLY_WABA' || data.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        const wabaId = data.data?.waba_id;
        const phoneNumberId = data.data?.phone_number_id;
        if (wabaId && phoneNumberId) {
          pendingIds.current = { wabaId, phoneNumberId };
          tryComplete();
        }
      } else if (data.event === 'CANCEL' || data.event === 'ERROR') {
        setStage('error');
        setError(data.data?.error_message || 'WhatsApp connection was cancelled.');
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function tryComplete() {
    const code = pendingCode.current;
    const ids = pendingIds.current;
    if (!code || !ids) return; // still waiting on the other half
    setStage('connecting');
    whatsappEmbeddedSignup
      .complete({ code, wabaId: ids.wabaId, phoneNumberId: ids.phoneNumberId })
      .then(() => {
        setStage('done');
        loadAccounts();
      })
      .catch((err) => {
        setStage('error');
        setError(err instanceof ApiError ? err.message : 'Could not finish connecting WhatsApp.');
      })
      .finally(() => {
        pendingCode.current = null;
        pendingIds.current = null;
      });
  }

  function startSignup() {
    const FB = (window as any).FB;
    if (!FB || !config?.configId) return;
    setError(null);
    FB.login(
      (response: any) => {
        const code = response?.authResponse?.code;
        if (!code) {
          setStage('error');
          setError('WhatsApp sign-in was closed before finishing.');
          return;
        }
        pendingCode.current = code;
        tryComplete();
      },
      {
        config_id: config.configId,
        response_type: 'code',
        override_default_response_type: true,
        extras: { feature: 'whatsapp_embedded_signup', sessionInfoVersion: '3' },
      }
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <Stack.Screen options={{ title: 'Connect WhatsApp' }} />
      <H1>Connect a customer's WhatsApp</H1>
      <View style={{ marginBottom: spacing.md }}>
        <Body muted>
          Link a customer business's own WhatsApp number to CanaresAI, so they can message through
          their own number instead of yours.
        </Body>
      </View>

      {stage === 'checking' ? <Loading label="Checking…" /> : null}

      {stage === 'needsAuth' ? (
        <Card>
          <ErrorNote message="This link needs to come from the CanaresAI app — open it from Settings > Connect a customer's WhatsApp number." />
        </Card>
      ) : null}

      {stage === 'notConfigured' ? (
        <Card>
          <Pill text="Not set up on the backend" tone="warn" />
          <View style={{ marginTop: spacing.sm }}>
            <Body muted>
              The server needs WHATSAPP_APP_ID, WHATSAPP_EMBEDDED_SIGNUP_CONFIG_ID and
              WHATSAPP_ACCESS_TOKEN set before this page can connect a number.
            </Body>
          </View>
        </Card>
      ) : null}

      {stage === 'ready' || stage === 'connecting' || stage === 'done' || stage === 'error' ? (
        <Card>
          <H2>Connect</H2>
          <View style={{ marginTop: spacing.sm }}>
            <Button
              title={stage === 'done' ? 'Connected' : 'Connect WhatsApp number'}
              onPress={startSignup}
              loading={stage === 'connecting'}
              disabled={!sdkReady || stage === 'connecting' || stage === 'done'}
            />
          </View>
          {!sdkReady && stage === 'ready' ? (
            <View style={{ marginTop: spacing.sm }}>
              <Body muted>Loading Facebook sign-in…</Body>
            </View>
          ) : null}
          {stage === 'done' ? (
            <View style={{ marginTop: spacing.sm }}>
              <Body muted>The number is connected. You can close this page and return to the app.</Body>
            </View>
          ) : null}
          {error ? (
            <View style={{ marginTop: spacing.sm }}>
              <ErrorNote message={error} />
            </View>
          ) : null}
        </Card>
      ) : null}

      {accounts.length > 0 ? (
        <Card style={{ marginTop: spacing.md }}>
          <H2>Already connected</H2>
          {accounts.map((acc) => (
            <View key={acc.phoneNumberId} style={styles.accountRow}>
              <Text style={styles.accountName}>{acc.verifiedName || acc.displayPhoneNumber || acc.phoneNumberId}</Text>
              <Pill
                text={acc.status === 'active' ? 'Active' : acc.status === 'pending' ? 'Pending' : 'Disabled'}
                tone={acc.status === 'active' ? 'good' : acc.status === 'pending' ? 'neutral' : 'bad'}
              />
            </View>
          ))}
        </Card>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { padding: spacing.lg, maxWidth: 560, width: '100%', alignSelf: 'center' },
  accountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  accountName: { color: colors.text, flexShrink: 1, marginRight: spacing.sm },
});

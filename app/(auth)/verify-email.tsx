import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { ArrowAction, AuthLink, AuthLinks, AuthNote, AuthShell, LineField } from '../../src/components/AuthShell';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, spacing } from '../../src/theme';

/**
 * Where sign-up lands right after creating the account (register.tsx), and
 * where a signed-in-but-unverified user is sent back to on every cold start
 * (see app/index.tsx) until they verify. Mandatory: there is no skip. The
 * backend account technically works without verifying (login isn't gated on
 * emailVerified), but the app itself won't let an unverified session past
 * this screen, so entering the code is required to actually use the app
 * after sign-up. Backing out signs the account back out rather than letting
 * it through, so "cancel" means cancel, not skip.
 */
export default function VerifyEmail() {
  const router = useRouter();
  const { refreshUser, signOut } = useAuth();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const email = (Array.isArray(params.email) ? params.email[0] : params.email) ?? '';

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [sent, setSent] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const sentOnMount = useRef(false);

  // The code register() emailed expires in 15 minutes, so reaching this
  // screen any other way (Settings' "Verify now", or the app routing an
  // already-signed-up-but-unverified session back here on launch) needs a
  // fresh one — otherwise there is no valid code left to enter at all.
  useEffect(() => {
    if (sentOnMount.current || !email) return;
    sentOnMount.current = true;
    void resend();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email]);

  async function proceed() {
    router.replace(await routeAfterSignIn());
  }

  async function cancel() {
    await signOut();
    router.replace('/(auth)/login');
  }

  async function verify() {
    setError(null);
    if (code.trim().length < 6) {
      setError('Enter the 6-digit code from your email.');
      return;
    }
    setBusy(true);
    try {
      await authApi.verifyEmail({ email, code: code.trim() });
      await refreshUser().catch(() => undefined); // best-effort — emailVerified just shows in Settings
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That code is incorrect or has expired.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    setDevHint(null);
    setResending(true);
    try {
      const result = await authApi.resendVerification(email);
      if (result.verificationHint) setDevHint(result.verificationHint.otpCode);
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the code. Check your connection and try again.');
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthShell headline={['Verify', 'your email']} onBack={cancel}>
      <AuthNote message={error} />
      {done ? (
        <>
          <AuthNote tone="info" message="Email verified — you're all set." />
          <ArrowAction title="Continue" onPress={proceed} />
        </>
      ) : (
        <>
          <Text style={styles.sentTo}>
            {sent
              ? `We sent a 6-digit code to ${email}.`
              : resending
                ? `Sending a code to ${email}…`
                : `We'll send a 6-digit code to ${email}.`}
          </Text>
          {devHint ? (
            <View style={styles.devNote}>
              <Text style={styles.devNoteText}>
                The backend is running outside production, so it echoes the code here too — this won't show once
                it's deployed with NODE_ENV=production: {devHint}
              </Text>
            </View>
          ) : null}
          <LineField
            label="Verification code"
            value={code}
            onChangeText={setCode}
            placeholder="123456"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            onSubmitEditing={verify}
            returnKeyType="go"
          />
          <ArrowAction title="Verify" onPress={verify} loading={busy} />
          <AuthLinks>
            <AuthLink title="Resend code" onPress={resend} busy={resending} />
            <AuthLink title="Use a different email" onPress={cancel} />
          </AuthLinks>
        </>
      )}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  sentTo: { fontSize: 14, lineHeight: 20, color: colors.textMuted, marginBottom: spacing.lg },
  devNote: {
    backgroundColor: colors.warningSoft,
    borderRadius: 10,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  devNoteText: { fontSize: 13, lineHeight: 18, color: colors.warningText },
});

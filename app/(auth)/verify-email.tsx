import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import {
  AuthCardHeader,
  AuthCardScreen,
  AuthToast,
  CardField,
  PrimaryButton,
  TextLink,
  useAuthToast,
} from '../../src/components/AuthCard';
import { Text } from '../../src/components/Text';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, spacing } from '../../src/theme';

/**
 * Where sign-up lands right after creating the account (register.tsx), and
 * where a signed-in-but-unverified user is sent back to on every cold start
 * (see app/(auth)/_layout.tsx and app/index.tsx) until they verify.
 * Mandatory: there is no skip. Backing out signs the account back out
 * rather than letting it through, so "cancel" means cancel, not skip.
 *
 * Same card chrome as login.tsx/register.tsx (src/components/AuthCard.tsx)
 * but with no tabs — this screen isn't one of the two the tabs switch
 * between.
 */
export default function VerifyEmail() {
  const router = useRouter();
  const { refreshUser, signOut } = useAuth();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const email = (Array.isArray(params.email) ? params.email[0] : params.email) ?? '';

  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [sent, setSent] = useState(false);
  const [devHint, setDevHint] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const sentOnMount = useRef(false);
  const { toast, show: showToast, hide: hideToast } = useAuthToast();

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
    setCodeError(null);
    if (code.trim().length < 6) {
      setCodeError('Enter the 6-digit code from your email.');
      return;
    }
    setBusy(true);
    try {
      await authApi.verifyEmail({ email, code: code.trim() });
      await refreshUser().catch(() => undefined); // best-effort — emailVerified just shows in Settings
      setDone(true);
    } catch (err) {
      showToast('Could not verify', err instanceof ApiError ? err.message : 'That code is incorrect or has expired.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setDevHint(null);
    setResending(true);
    try {
      const result = await authApi.resendVerification(email);
      if (result.verificationHint) setDevHint(result.verificationHint.otpCode);
      setSent(true);
    } catch (err) {
      showToast('Could not send the code', err instanceof ApiError ? err.message : 'Check your connection and try again.', 'error');
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthCardScreen>
      <AuthToast toast={toast} onDismiss={hideToast} />
      <AuthCardHeader heading="Verify your email" subheading={email || 'Check your inbox for a code'} />

      {done ? (
        <>
          <View style={styles.successBadge}>
            <Text style={styles.successText}>Email verified — you&rsquo;re all set.</Text>
          </View>
          <PrimaryButton title="Continue" onPress={proceed} />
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
          <CardField
            label="Verification code"
            value={code}
            onChangeText={setCode}
            error={codeError}
            placeholder="123456"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={6}
            style={styles.codeInput}
            onSubmitEditing={verify}
            returnKeyType="go"
          />
          <PrimaryButton title="Verify" onPress={verify} loading={busy} />
          <View style={styles.links}>
            <TextLink title="Resend code" onPress={resend} disabled={resending} />
            <TextLink title="Use a different email" onPress={cancel} />
          </View>
        </>
      )}
    </AuthCardScreen>
  );
}

const styles = StyleSheet.create({
  sentTo: { fontSize: 13.5, lineHeight: 19, color: colors.textMuted, marginBottom: spacing.lg, textAlign: 'center' },
  devNote: { backgroundColor: colors.warningSoft, borderRadius: 12, padding: spacing.md, marginBottom: spacing.lg },
  devNoteText: { fontSize: 12.5, lineHeight: 17, color: colors.warningText },
  codeInput: { fontSize: 22, fontWeight: '700', letterSpacing: 10, textAlign: 'center' },
  successBadge: { backgroundColor: colors.successSoft, borderRadius: 12, padding: spacing.md, marginBottom: spacing.lg },
  successText: { fontSize: 13.5, fontWeight: '600', color: colors.successText, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.lg },
});

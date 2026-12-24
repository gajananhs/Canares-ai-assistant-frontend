import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ApiError } from '../src/api/client';
import { auth as authApi } from '../src/api/endpoints';
import { useAuth } from '../src/auth/AuthContext';
import {
  AuthCardHeader,
  AuthCardScreen,
  AuthToast,
  CardField,
  PhoneFieldIcon,
  PrimaryButton,
  TextLink,
  useAuthToast,
} from '../src/components/AuthCard';
import { Text } from '../src/components/Text';
import { skipPhoneVerification } from '../src/lib/phoneGate';
import { colors, spacing } from '../src/theme';
import { routeAfterSignIn } from './permissions-onboarding';

/**
 * Confirms the mobile number of an account that is already signed in.
 *
 * Reached two ways: automatically after signing in by email or Google with no
 * confirmed number yet (see src/lib/phoneGate.ts — the tabs will not open
 * until this is done), and from Settings to add or change the number, in
 * which case `from=settings` sends the person back where they were.
 *
 * Not the same screen as (auth)/phone-login.tsx: that one signs a person IN
 * with a number; this one attaches a number to the account they are in.
 */
export default function VerifyPhone() {
  const router = useRouter();
  const { user, refreshUser, signOut } = useAuth();
  const params = useLocalSearchParams<{ from?: string | string[] }>();
  const fromSettings = (Array.isArray(params.from) ? params.from[0] : params.from) === 'settings';

  const [phoneNumber, setPhoneNumber] = useState(user?.phoneNumber ?? '');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [devMode, setDevMode] = useState(false);
  // Set once it is clear a code is not reaching this person — the server
  // says it cannot text one, sending failed, or they have had to ask for a
  // second one. Only then is leaving without confirming offered: not being
  // able to receive a text must not lock anyone out of the app.
  const [cannotDeliver, setCannotDeliver] = useState(false);
  const [codesSent, setCodesSent] = useState(0);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const { toast, show: showToast, hide: hideToast } = useAuthToast();

  async function leave() {
    if (fromSettings && router.canGoBack()) router.back();
    else router.replace(await routeAfterSignIn());
  }

  async function sendCode() {
    setPhoneError(null);
    const number = phoneNumber.trim();
    if (number.replace(/[^0-9]/g, '').length < 10) {
      setPhoneError('Enter your mobile number with its country code, e.g. +919876543210.');
      return;
    }
    setSending(true);
    try {
      const result = await authApi.linkPhoneStart(number);
      // Shown back as the server stored it, so "+91" added for them is visible.
      setPhoneNumber(result.phoneNumber);
      if (result.alreadyVerified) {
        await refreshUser();
        await leave();
        return;
      }
      setDevMode(result.devMode);
      if (result.devMode || codesSent >= 1) setCannotDeliver(true);
      setCodesSent((n) => n + 1);
      setCodeSent(true);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setPhoneError(err.message);
      } else if (err instanceof ApiError && err.status === 400) {
        setPhoneError(err.message);
      } else {
        setCannotDeliver(true);
        showToast('Could not send the code', err instanceof ApiError ? err.message : 'Check your connection and try again.', 'error');
      }
    } finally {
      setSending(false);
    }
  }

  async function verify() {
    setCodeError(null);
    if (code.trim().length < 4) {
      setCodeError('Enter the code you received.');
      return;
    }
    setVerifying(true);
    try {
      await authApi.linkPhoneVerify({ phoneNumber: phoneNumber.trim(), code: code.trim() });
      await refreshUser();
      await leave();
    } catch (err) {
      setCodeError(err instanceof ApiError ? err.message : 'That code is incorrect or has expired.');
    } finally {
      setVerifying(false);
    }
  }

  async function skip() {
    if (user) await skipPhoneVerification(user.id);
    await leave();
  }

  async function handleSignOut() {
    await signOut();
    router.replace('/(auth)/login');
  }

  function changeNumber() {
    setCodeSent(false);
    setCode('');
    setCodeError(null);
    setDevMode(false);
  }

  return (
    <AuthCardScreen>
      <AuthToast toast={toast} onDismiss={hideToast} />

      {!codeSent ? (
        <>
          <AuthCardHeader
            heading="Confirm your mobile number"
            subheading="The number of the phone you take calls on. Your assistant uses it to cover the calls you miss or decline."
          />

          <CardField
            label="Mobile number"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            error={phoneError}
            icon={<PhoneFieldIcon />}
            placeholder="+919876543210"
            keyboardType="phone-pad"
            inputMode="tel"
            autoComplete="tel"
            onSubmitEditing={sendCode}
            returnKeyType="go"
          />

          <PrimaryButton title="Text me a code" onPress={sendCode} loading={sending} />
        </>
      ) : (
        <>
          <AuthCardHeader heading="Enter the code" subheading={`Code sent to ${phoneNumber.trim()}`} />

          {devMode && (
            <View style={styles.note}>
              <Text style={styles.noteText}>
                Text-message verification isn&rsquo;t set up on the server yet, so no SMS went out. The code was
                written to the backend&rsquo;s log instead: enter it below, or skip this for now.
              </Text>
            </View>
          )}

          <CardField
            label="Verification code"
            value={code}
            onChangeText={setCode}
            error={codeError}
            placeholder="123456"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={10}
            onSubmitEditing={verify}
            returnKeyType="go"
          />

          <PrimaryButton title="Confirm number" onPress={verify} loading={verifying} />

          <View style={styles.links}>
            <TextLink title="Use a different number" onPress={changeNumber} />
            <TextLink title="Resend code" onPress={sendCode} disabled={sending} />
          </View>
        </>
      )}

      <View style={styles.links}>
        {fromSettings ? (
          <TextLink title="Cancel" onPress={() => void leave()} />
        ) : (
          <>
            {cannotDeliver ? <TextLink title="Skip for now" onPress={() => void skip()} /> : null}
            <TextLink title="Sign out" onPress={() => void handleSignOut()} />
          </>
        )}
      </View>
    </AuthCardScreen>
  );
}

const styles = StyleSheet.create({
  note: {
    backgroundColor: colors.warningSoft,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  noteText: { fontSize: 13, lineHeight: 18, color: colors.warningText },
  links: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 16, marginTop: 20 },
});

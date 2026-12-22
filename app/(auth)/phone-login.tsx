import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import {
  AuthCardHeader,
  AuthCardScreen,
  AuthToast,
  CardField,
  PhoneFieldIcon,
  PrimaryButton,
  TextLink,
  useAuthToast,
} from '../../src/components/AuthCard';
import { Text } from '../../src/components/Text';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, spacing } from '../../src/theme';

export default function PhoneLogin() {
  const { signInWithPhone, busy } = useAuth();
  const router = useRouter();

  const [phoneNumber, setPhoneNumber] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [sendingCode, setSendingCode] = useState(false);
  const [devModeNote, setDevModeNote] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const { toast, show: showToast, hide: hideToast } = useAuthToast();

  const backToEmail = () => router.replace('/(auth)/login');

  async function sendCode() {
    setPhoneError(null);
    if (phoneNumber.trim().length < 8) {
      setPhoneError('Enter your phone number with country code (e.g. +919876543210).');
      return;
    }
    setSendingCode(true);
    try {
      const result = await authApi.requestPhoneOtp(phoneNumber.trim());
      setDevModeNote(result.devMode);
      setCodeSent(true);
    } catch (err) {
      showToast('Could not send the code', err instanceof ApiError ? err.message : 'Try again.', 'error');
    } finally {
      setSendingCode(false);
    }
  }

  async function verify() {
    setCodeError(null);
    if (code.trim().length < 4) {
      setCodeError('Enter the code you received.');
      return;
    }
    try {
      await signInWithPhone({ phoneNumber: phoneNumber.trim(), code: code.trim(), name });
      router.replace(await routeAfterSignIn());
    } catch (err) {
      setCodeError(err instanceof ApiError ? err.message : 'That code is incorrect or has expired.');
    }
  }

  function changeNumber() {
    setCodeSent(false);
    setCode('');
    setCodeError(null);
    setDevModeNote(false);
  }

  return (
    <AuthCardScreen>
      <AuthToast toast={toast} onDismiss={hideToast} />

      {!codeSent ? (
        <>
          <AuthCardHeader heading="Sign in with phone" subheading="We'll text you a one-time code" />

          <CardField
            label="Phone number"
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
          <CardField
            label="Name (for a new account)"
            value={name}
            onChangeText={setName}
            placeholder="Aarav Mehta"
            autoComplete="name"
          />

          <PrimaryButton title="Send code" onPress={sendCode} loading={sendingCode} />

          <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 20 }}>
            <TextLink title="Sign in with email" onPress={backToEmail} />
          </View>
        </>
      ) : (
        <>
          <AuthCardHeader heading="Enter the code" subheading={`Code sent to ${phoneNumber.trim()}`} />

          {devModeNote && (
            <View style={styles.devNote}>
              <Text style={styles.devNoteText}>
                Twilio Verify isn&rsquo;t configured on the backend yet, so no SMS went out — the code was written to
                the Render logs instead. Check the backend&rsquo;s live log there and enter it below.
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

          <PrimaryButton title="Verify" onPress={verify} loading={busy} />

          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16, marginTop: 20 }}>
            <TextLink title="Use a different number" onPress={changeNumber} />
            <TextLink title="Resend code" onPress={sendCode} disabled={sendingCode} />
          </View>
        </>
      )}
    </AuthCardScreen>
  );
}

const styles = StyleSheet.create({
  devNote: {
    backgroundColor: colors.warningSoft,
    borderRadius: 12,
    padding: spacing.md,
    marginBottom: spacing.lg,
  },
  devNoteText: { fontSize: 13, lineHeight: 18, color: colors.warningText },
});

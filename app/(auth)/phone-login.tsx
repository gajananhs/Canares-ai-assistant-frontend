import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { ArrowAction, AuthLink, AuthLinks, AuthNote, AuthShell, LineField } from '../../src/components/AuthShell';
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
  const [error, setError] = useState<string | null>(null);

  async function sendCode() {
    setError(null);
    if (phoneNumber.trim().length < 8) {
      setError('Enter your phone number with country code (e.g. +919876543210).');
      return;
    }
    setSendingCode(true);
    try {
      const result = await authApi.requestPhoneOtp(phoneNumber.trim());
      setDevModeNote(result.devMode);
      setCodeSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the code.');
    } finally {
      setSendingCode(false);
    }
  }

  async function verify() {
    setError(null);
    if (code.trim().length < 4) {
      setError('Enter the code you received.');
      return;
    }
    try {
      await signInWithPhone({ phoneNumber: phoneNumber.trim(), code: code.trim(), name });
      router.replace(await routeAfterSignIn());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'That code is incorrect or has expired.');
    }
  }

  function changeNumber() {
    setCodeSent(false);
    setCode('');
    setDevModeNote(false);
    setError(null);
  }

  const backToEmail = () => router.replace('/(auth)/login');

  return (
    <AuthShell headline={codeSent ? ['Enter', 'the code'] : ['Sign in', 'with phone']} onBack={backToEmail}>
      <AuthNote message={error} />

      {!codeSent ? (
        <>
          <LineField
            label="Phone number"
            value={phoneNumber}
            onChangeText={setPhoneNumber}
            placeholder="+919876543210"
            keyboardType="phone-pad"
            inputMode="tel"
            autoComplete="tel"
            onSubmitEditing={sendCode}
            returnKeyType="go"
          />
          <LineField
            label="Name (for a new account)"
            value={name}
            onChangeText={setName}
            placeholder="Gajanan H S"
            autoComplete="name"
          />
          <ArrowAction title="Send code" onPress={sendCode} loading={sendingCode} />
          <AuthLinks>
            <AuthLink title="Sign in with email" onPress={backToEmail} />
          </AuthLinks>
        </>
      ) : (
        <>
          <Text style={styles.sentTo}>Code sent to {phoneNumber.trim()}</Text>
          {devModeNote && (
            <View style={styles.devNote}>
              <Text style={styles.devNoteText}>
                Twilio Verify isn't configured on the backend yet, so no SMS went out — the code was written to the
                Render logs instead. Check the backend's live log there and enter it below.
              </Text>
            </View>
          )}
          <LineField
            label="Verification code"
            value={code}
            onChangeText={setCode}
            placeholder="123456"
            keyboardType="number-pad"
            inputMode="numeric"
            maxLength={10}
            onSubmitEditing={verify}
            returnKeyType="go"
          />
          <ArrowAction title="Verify" onPress={verify} loading={busy} />
          <AuthLinks>
            <AuthLink title="Use a different number" onPress={changeNumber} />
            <AuthLink title="Resend code" onPress={sendCode} busy={sendingCode} />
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

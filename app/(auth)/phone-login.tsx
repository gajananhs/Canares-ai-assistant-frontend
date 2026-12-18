import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../src/components/Text';
import { Link, useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { Button, Card, ErrorNote, Field } from '../../src/components/ui';
import { Logo } from '../../src/components/Logo';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, radius, spacing, type } from '../../src/theme';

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

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Logo style={styles.header} />

        <Card>
          <Text style={styles.title}>{codeSent ? 'Enter the code' : 'Sign in with phone'}</Text>
          <ErrorNote message={error} />

          {!codeSent ? (
            <>
              <Field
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
              <Field label="Name (for a new account)" value={name} onChangeText={setName} placeholder="Gajanan H S" autoComplete="name" />
              <Button title="Send code" onPress={sendCode} loading={sendingCode} />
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
              <Field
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
              <Button title="Verify and continue" onPress={verify} loading={busy} />
              <View style={styles.footer}>
                <Button title="Use a different number" variant="link" onPress={changeNumber} />
                <Button title="Resend code" variant="link" onPress={sendCode} loading={sendingCode} />
              </View>
            </>
          )}

          <View style={styles.footer}>
            <Text style={styles.footerText}>Prefer email? </Text>
            <Link href="/(auth)/login" style={styles.link}>
              Sign in with email
            </Link>
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.page },
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, maxWidth: 480, width: '100%', alignSelf: 'center' },
  header: { marginBottom: spacing.xl },
  title: { ...type.h2, color: colors.text, marginBottom: spacing.md },
  sentTo: { ...type.small, color: colors.textMuted, marginBottom: spacing.md },
  devNote: {
    backgroundColor: colors.warningSoft,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  devNoteText: { ...type.small, color: colors.warningText },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  footerText: { ...type.small, color: colors.textMuted },
  link: { ...type.small, color: colors.blue500, fontWeight: '600' },
});

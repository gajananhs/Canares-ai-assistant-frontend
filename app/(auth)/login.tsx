import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError, API_BASE_URL } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { ArrowAction, AuthLink, AuthLinks, AuthNote, AuthShell, LineField } from '../../src/components/AuthShell';
import { Text } from '../../src/components/Text';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors, spacing } from '../../src/theme';

export default function Login() {
  const { signIn, busy } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);

  async function submit() {
    setError(null);
    setInfo(null);
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    try {
      await signIn(email, password);
      router.replace(await routeAfterSignIn());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign in failed. Try again.');
    }
  }

  /** Emails a reset link to the address in the Email field. The reply is
   *  worded the same whether or not that address has an account, so this
   *  screen cannot be used to find out who is registered. */
  async function forgotPassword() {
    setError(null);
    setInfo(null);
    const address = email.trim();
    if (!address) {
      setError('Enter your email above first, then tap Forgot password.');
      return;
    }
    setSendingReset(true);
    try {
      await authApi.forgotPassword(address);
      setInfo(`If ${address} has an account, a link to set a new password is on its way to it.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not send the reset email. Try again.');
    } finally {
      setSendingReset(false);
    }
  }

  return (
    <AuthShell headline={['Welcome', 'Back']}>
      <AuthNote message={error} />
      <AuthNote message={info} tone="info" />
      <LineField
        label="Email"
        value={email}
        onChangeText={setEmail}
        placeholder="you@canares.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <LineField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        onSubmitEditing={submit}
        returnKeyType="go"
      />
      <ArrowAction title="Sign in" onPress={submit} loading={busy} />
      <AuthLinks>
        <AuthLink title="Sign up" onPress={() => router.push('/(auth)/register')} />
        <AuthLink title="Forgot password" onPress={forgotPassword} busy={sendingReset} />
      </AuthLinks>
      <AuthLinks>
        <AuthLink title="Sign in with phone instead" onPress={() => router.push('/(auth)/phone-login')} />
      </AuthLinks>
      <Text style={styles.apiNote}>Backend: {API_BASE_URL}</Text>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  apiNote: { fontSize: 11, lineHeight: 15, color: colors.textMuted, marginTop: spacing.xl },
});

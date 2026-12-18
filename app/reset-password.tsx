import React, { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ApiError } from '../src/api/client';
import { auth as authApi } from '../src/api/endpoints';
import { ArrowAction, AuthLink, AuthLinks, AuthNote, AuthShell, LineField } from '../src/components/AuthShell';

/**
 * Where the link in a "Forgot password" email lands: /reset-password?token=…
 * The token in the address is what proves the visitor received that email;
 * this screen only asks for the new password and hands both to the backend.
 * Public, like the sign-in screens — the person is by definition signed out.
 */
export default function ResetPassword() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const toSignIn = () => router.replace('/(auth)/login');

  async function submit() {
    setError(null);
    if (!token) {
      setError('This link is missing its reset code. Open the link from the email again, or ask for a new one.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setBusy(true);
    try {
      await authApi.resetPassword({ token, newPassword: password });
      setDone(true);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Could not save the new password. The link may have expired; ask for a new one.'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell headline={['New', 'Password']} onBack={toSignIn}>
      <AuthNote message={error} />
      {done ? (
        <>
          <AuthNote tone="info" message="Your password is changed. Sign in with the new one." />
          <ArrowAction title="Sign in" onPress={toSignIn} />
        </>
      ) : (
        <>
          <LineField
            label="New password"
            value={password}
            onChangeText={setPassword}
            placeholder="At least 8 characters"
            secureTextEntry
            autoComplete="new-password"
            onSubmitEditing={submit}
            returnKeyType="go"
          />
          <ArrowAction title="Save password" onPress={submit} loading={busy} />
          <AuthLinks>
            <AuthLink title="Back to sign in" onPress={toSignIn} />
          </AuthLinks>
        </>
      )}
    </AuthShell>
  );
}

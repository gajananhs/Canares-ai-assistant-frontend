import React, { useState } from 'react';
import { useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { ArrowAction, AuthLink, AuthLinks, AuthNote, AuthShell, LineField } from '../../src/components/AuthShell';

export default function Register() {
  const { signUp, busy } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (name.trim().length < 2) {
      setError('Enter your full name.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    try {
      await signUp({ name, email, password });
      // register() on the backend always emails a verification code and
      // marks the account unverified — this is where that gets collected,
      // rather than silently dropping the person straight into the app
      // with no way back to it short of digging through Settings.
      router.replace({ pathname: '/(auth)/verify-email', params: { email: email.trim().toLowerCase() } });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the account.');
    }
  }

  const backToSignIn = () => router.replace('/(auth)/login');

  return (
    <AuthShell headline={['Create', 'Account']} onBack={backToSignIn}>
      <AuthNote message={error} />
      <LineField label="Full name" value={name} onChangeText={setName} placeholder="Gajanan H S" autoComplete="name" />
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
        placeholder="At least 8 characters"
        secureTextEntry
        autoComplete="new-password"
        onSubmitEditing={submit}
        returnKeyType="go"
      />
      <ArrowAction title="Sign up" onPress={submit} loading={busy} />
      <AuthLinks>
        <AuthLink title="Sign in" onPress={backToSignIn} />
        <AuthLink title="Use phone instead" onPress={() => router.replace('/(auth)/phone-login')} />
      </AuthLinks>
    </AuthShell>
  );
}

import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { useAuth } from '../../src/auth/AuthContext';
import { useGoogleSignIn } from '../../src/auth/useGoogleSignIn';
import { routeAfterSignIn } from '../permissions-onboarding';
import {
  AuthCardHeader,
  AuthCardScreen,
  AuthTabs,
  AuthToast,
  CardCheckbox,
  CardDivider,
  CardField,
  GoogleIcon,
  MailIcon,
  PasswordField,
  PrimaryButton,
  SocialButton,
  TextLink,
  useAuthToast,
} from '../../src/components/AuthCard';
import { Text } from '../../src/components/Text';
import { colors } from '../../src/theme';

export default function Register() {
  const { signUp, signInWithGoogle, busy } = useAuth();
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [termsError, setTermsError] = useState<string | null>(null);
  const { toast, show: showToast, hide: hideToast } = useAuthToast();
  const google = useGoogleSignIn();
  const handledGoogleToken = useRef<string | null>(null);

  useEffect(() => {
    if (!google.idToken || handledGoogleToken.current === google.idToken) return;
    handledGoogleToken.current = google.idToken;
    (async () => {
      try {
        await signInWithGoogle(google.idToken!);
        router.replace(await routeAfterSignIn());
      } catch (err) {
        showToast('Google sign-in failed', err instanceof ApiError ? err.message : 'Please try again.', 'error');
      }
    })();
  }, [google.idToken, router, showToast, signInWithGoogle]);

  useEffect(() => {
    if (google.error) {
      showToast('Google sign-in failed', google.error, 'error');
    }
  }, [google.error, showToast]);

  async function submit() {
    setNameError(null);
    setEmailError(null);
    setPasswordError(null);
    setConfirmError(null);
    setTermsError(null);
    let valid = true;

    if (name.trim().length < 2) {
      setNameError('Please enter your full name.');
      valid = false;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('Please enter a valid email address.');
      valid = false;
    }
    if (password.length < 8) {
      setPasswordError('Use at least 8 characters for your password.');
      valid = false;
    }
    if (confirm !== password || !confirm) {
      setConfirmError('Passwords do not match.');
      valid = false;
    }
    if (!acceptedTerms) {
      setTermsError('Please accept the Terms and Privacy Policy.');
      valid = false;
    }
    if (!valid) return;

    try {
      await signUp({ name, email, password });
      // register() on the backend always emails a verification code and
      // marks the account unverified — this is where that gets collected,
      // rather than silently dropping the person straight into the app
      // with no way back to it short of digging through Settings.
      router.replace({ pathname: '/(auth)/verify-email', params: { email: email.trim().toLowerCase() } });
    } catch (err) {
      showToast('Could not create the account', err instanceof ApiError ? err.message : 'Try again.', 'error');
    }
  }

  function continueWithGoogle() {
    if (!google.configured) {
      showToast('Google sign-in isn\u2019t set up yet', 'Use your email and password for now.', 'info');
      return;
    }
    void google.promptAsync();
  }

  return (
    <AuthCardScreen>
      <AuthToast toast={toast} onDismiss={hideToast} />
      <AuthCardHeader heading="Create your account" subheading="Start using Canares AI Assistant in seconds" />
      <AuthTabs value="signup" />

      <CardField
        label="Full name"
        value={name}
        onChangeText={setName}
        error={nameError}
        placeholder="Aarav Mehta"
        autoComplete="name"
      />
      <CardField
        label="Work or personal email"
        value={email}
        onChangeText={setEmail}
        error={emailError}
        icon={<MailIcon />}
        placeholder="name@example.com"
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <PasswordField
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={passwordError}
        strength
        placeholder="Create a strong password"
        autoComplete="new-password"
      />
      <PasswordField
        label="Confirm password"
        value={confirm}
        onChangeText={setConfirm}
        error={confirmError}
        placeholder="Re-enter your password"
        autoComplete="new-password"
        onSubmitEditing={submit}
        returnKeyType="go"
      />

      <View style={{ marginBottom: 16 }}>
        <CardCheckbox checked={acceptedTerms} onToggle={() => setAcceptedTerms((v) => !v)}>
          I agree to the <Text style={{ fontWeight: '700', color: colors.brandBlue }}>Terms</Text> and{' '}
          <Text style={{ fontWeight: '700', color: colors.brandBlue }}>Privacy Policy</Text>.
        </CardCheckbox>
        {termsError ? <Text style={{ fontSize: 12, fontWeight: '600', color: colors.dangerText, marginTop: 6 }}>{termsError}</Text> : null}
      </View>

      <PrimaryButton title="Create Account" onPress={submit} loading={busy} />

      <CardDivider label="or continue with" />
      <View style={{ flexDirection: 'row' }}>
        <SocialButton label="Google" icon={<GoogleIcon />} onPress={continueWithGoogle} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 20 }}>
        <Text style={{ fontSize: 12.5, color: colors.textMuted }}>Already have an account?</Text>
        <TextLink title="Sign in" onPress={() => router.replace('/(auth)/login')} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10 }}>
        <TextLink title="Use phone instead" onPress={() => router.replace('/(auth)/phone-login')} />
      </View>
    </AuthCardScreen>
  );
}

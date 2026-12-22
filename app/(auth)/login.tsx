import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError } from '../../src/api/client';
import { auth as authApi } from '../../src/api/endpoints';
import { useAuth } from '../../src/auth/AuthContext';
import { useGoogleSignIn } from '../../src/auth/useGoogleSignIn';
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
import { ForgotPasswordModal } from '../../src/components/ForgotPasswordModal';
import { Text } from '../../src/components/Text';
import { routeAfterSignIn } from '../permissions-onboarding';
import { colors } from '../../src/theme';

export default function Login() {
  const { signIn, signInWithGoogle, busy } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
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
    setEmailError(null);
    setPasswordError(null);
    let valid = true;
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setEmailError('Please enter a valid email address.');
      valid = false;
    }
    if (!password || password.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      valid = false;
    }
    if (!valid) return;
    try {
      await signIn(email, password);
      showToast('Signed in successfully', `Welcome back, ${email.trim()}.`, 'success');
      router.replace(await routeAfterSignIn());
    } catch (err) {
      showToast('Sign in failed', err instanceof ApiError ? err.message : 'Check your details and try again.', 'error');
    }
  }

  /** Emails a reset link to the address the person enters in the modal. The
   *  reply is worded the same whether or not that address has an account,
   *  so this screen cannot be used to find out who is registered. */
  async function sendResetLink(address: string) {
    try {
      await authApi.forgotPassword(address);
      setForgotOpen(false);
      showToast('Reset link sent', `If ${address} has an account, a link to set a new password is on its way to it.`, 'success');
    } catch (err) {
      showToast('Could not send the link', err instanceof ApiError ? err.message : 'Try again.', 'error');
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
      <AuthCardHeader heading="Welcome back" subheading="Sign in to your Canares AI Assistant workspace" />
      <AuthTabs value="signin" />

      <CardField
        label="Email address"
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
        placeholder="Enter your password"
        autoComplete="current-password"
        onSubmitEditing={submit}
        returnKeyType="go"
      />

      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginTop: -4,
          marginBottom: 16,
        }}
      >
        <CardCheckbox checked={rememberMe} onToggle={() => setRememberMe((v) => !v)}>
          Remember me
        </CardCheckbox>
        <TextLink title="Forgot password?" onPress={() => setForgotOpen(true)} />
      </View>

      <PrimaryButton title="Sign In" onPress={submit} loading={busy} />

      <CardDivider label="or continue with" />
      <View style={{ flexDirection: 'row' }}>
        <SocialButton label="Google" icon={<GoogleIcon />} onPress={continueWithGoogle} />
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 20 }}>
        <Text style={{ fontSize: 12.5, color: colors.textMuted }}>Don&rsquo;t have an account?</Text>
        <TextLink title="Sign up" onPress={() => router.replace('/(auth)/register')} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', marginTop: 10 }}>
        <TextLink title="Sign in with phone instead" onPress={() => router.push('/(auth)/phone-login')} />
      </View>

      <ForgotPasswordModal
        visible={forgotOpen}
        initialEmail={email}
        onClose={() => setForgotOpen(false)}
        onSubmit={sendResetLink}
      />
    </AuthCardScreen>
  );
}

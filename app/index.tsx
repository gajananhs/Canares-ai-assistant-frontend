import React, { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../src/auth/AuthContext';
import { Logo } from '../src/components/Logo';
import { isIdentityVerified, usePhoneGate } from '../src/lib/phoneGate';
import { hasCompletedPermissionsOnboarding } from './permissions-onboarding';
import { colors, spacing } from '../src/theme';

/** Entry gate: wait for the stored session, then route to tabs, login, or —
 *  for a signed-in user — whichever step they still owe first: proving who
 *  they are (an email code, unless they signed in with a phone number),
 *  confirming their mobile number, then, on a native install that hasn't
 *  seen it yet, the permissions onboarding screen. */
export default function Index() {
  const { user, initializing } = useAuth();
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  const phoneGate = usePhoneGate(user);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void hasCompletedPermissionsOnboarding().then((done) => {
      if (!cancelled) setOnboardingDone(done);
    });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (initializing || (user && (onboardingDone === null || phoneGate === 'checking'))) {
    return (
      <View style={styles.splash}>
        <Logo />
        <ActivityIndicator color={colors.blue400} style={{ marginTop: spacing.xl }} />
      </View>
    );
  }

  if (!user) return <Redirect href="/(auth)/login" />;
  if (!isIdentityVerified(user)) {
    return <Redirect href={{ pathname: '/(auth)/verify-email', params: { email: user.email } }} />;
  }
  if (phoneGate === 'required') return <Redirect href="/verify-phone" />;
  if (!onboardingDone) return <Redirect href="/permissions-onboarding" />;
  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  splash: { flex: 1, backgroundColor: colors.page, alignItems: 'center', justifyContent: 'center' },
});

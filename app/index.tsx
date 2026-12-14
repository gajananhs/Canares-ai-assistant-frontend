import React, { useEffect, useState } from 'react';
import { Redirect } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../src/auth/AuthContext';
import { hasCompletedPermissionsOnboarding } from './permissions-onboarding';
import { colors, spacing, type } from '../src/theme';

/** Entry gate: wait for the stored session, then route to tabs, login, or —
 *  for a signed-in user on a native install that hasn't seen it yet — the
 *  permissions onboarding screen first. */
export default function Index() {
  const { user, initializing } = useAuth();
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);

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

  if (initializing || (user && onboardingDone === null)) {
    return (
      <View style={styles.splash}>
        <Text style={styles.brand}>CANARES</Text>
        <Text style={styles.sub}>AI Assistant</Text>
        <ActivityIndicator color={colors.blue400} style={{ marginTop: spacing.xl }} />
      </View>
    );
  }

  if (!user) return <Redirect href="/(auth)/login" />;
  if (!onboardingDone) return <Redirect href="/permissions-onboarding" />;
  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  splash: { flex: 1, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  brand: { ...type.h1, color: colors.text, letterSpacing: 4 },
  sub: { ...type.body, color: colors.textMuted, letterSpacing: 2, marginTop: spacing.xs },
});

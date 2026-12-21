import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';

export default function AuthLayout() {
  const { user, initializing } = useAuth();
  if (!initializing && user) {
    // An unverified account must land on verify-email, not tabs — this
    // guard wraps every (auth) screen, verify-email included, so without
    // this check it would race register.tsx's own router.replace() to
    // verify-email right after sign-up and win, since both fire off the
    // same user-state change: the fresh, unverified account would get
    // booted straight into the dashboard instead of being asked to verify.
    if (!user.emailVerified) {
      return <Redirect href={{ pathname: '/(auth)/verify-email', params: { email: user.email } }} />;
    }
    return <Redirect href="/(tabs)" />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}

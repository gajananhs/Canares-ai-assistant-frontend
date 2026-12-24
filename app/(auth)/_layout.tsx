import React from 'react';
import { Redirect, Stack, useSegments } from 'expo-router';
import { useAuth } from '../../src/auth/AuthContext';
import { isIdentityVerified } from '../../src/lib/phoneGate';

export default function AuthLayout() {
  const { user, initializing } = useAuth();
  // This layout wraps every (auth) screen, verify-email included, so the
  // redirect below must not fire while already ON verify-email — otherwise
  // it keeps redirecting an unverified user to the very screen they're
  // already on, and the Stack (and so verify-email itself) never mounts,
  // leaving a blank page.
  const segments = useSegments();
  const onVerifyEmail = segments[segments.length - 1] === 'verify-email';

  if (!initializing && user) {
    // An unverified account must land on verify-email, not tabs — this
    // guard wraps every (auth) screen, verify-email included, so without
    // this check it would race register.tsx's own router.replace() to
    // verify-email right after sign-up and win, since both fire off the
    // same user-state change: the fresh, unverified account would get
    // booted straight into the dashboard instead of being asked to verify.
    //
    // "Unverified" means by neither route: an account that signed in with a
    // phone number proved itself with the texted code and has no real email
    // address to verify (the backend stores a placeholder), so sending it to
    // verify-email would strand it on a screen it can never complete.
    if (!isIdentityVerified(user)) {
      if (!onVerifyEmail) {
        return <Redirect href={{ pathname: '/(auth)/verify-email', params: { email: user.email } }} />;
      }
    } else {
      return <Redirect href="/(tabs)" />;
    }
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}

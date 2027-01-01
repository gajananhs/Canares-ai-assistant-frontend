import 'react-native-gesture-handler';
import React from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as WebBrowser from 'expo-web-browser';
import { AuthProvider } from '../src/auth/AuthContext';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { NotificationAlerts } from '../src/components/NotificationAlerts';
import { SettingsBackButton } from '../src/components/SettingsCommon';
import { colors } from '../src/theme';

/**
 * On web, Google's "Sign in with Google" popup lands on this site's bare
 * origin (the registered redirect URI — see src/auth/useGoogleSignIn.ts),
 * which the root route ("/") then routes onward from based on auth state —
 * not necessarily to the login/register screen that started the popup. This
 * call is what notices "I'm the auth popup" and hands the result back to the
 * window that opened it, then closes itself; it has to run on every route,
 * not just login/register, since the popup may land somewhere else first.
 * It's a no-op outside that popup context, so calling it here unconditionally
 * is safe.
 */
WebBrowser.maybeCompleteAuthSession();

export default function RootLayout() {
  return (
    // Required for react-native-gesture-handler's Pan/Swipeable gestures
    // (the (tabs) layout's swipe-between-tabs gesture included) to track
    // touches reliably on Android — without it a pan can silently miss
    // touches that start outside whatever view last requested the native
    // gesture responder.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
        <AuthProvider>
          <NotificationAlerts />
          <StatusBar style="dark" />
          {/* Android only: keeps every screen above the keyboard. It pads by
              however much the keyboard still overlaps, so it adds nothing
              where the system has already resized the window. iOS screens
              have their own. */}
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={Platform.OS === 'android'}>
            <AppStack />
          </KeyboardAvoidingView>
        </AuthProvider>
        </ErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Its own component because the insets only exist inside SafeAreaProvider. */
function AppStack() {
  const insets = useSafeAreaInsets();
  const fullPage = { backgroundColor: colors.page };
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.page },
        headerShadowVisible: true,
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '600', fontSize: 17 },
        // Android draws the app behind its own navigation buttons, so every page
        // stops above them. Screens with no header below handle this themselves.
        contentStyle: { backgroundColor: colors.page, paddingBottom: insets.bottom },
        // Set once here, not per screen — see SettingsBackButton's own
        // comment for why a per-screen headerLeft caused a visible
        // flash on every navigation.
        headerLeft: () => <SettingsBackButton />,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false, contentStyle: fullPage }} />
      <Stack.Screen name="(auth)" options={{ headerShown: false, contentStyle: fullPage }} />
      <Stack.Screen name="(tabs)" options={{ headerShown: false, contentStyle: fullPage }} />
      {/* Signed in, mobile number not confirmed yet — see src/lib/phoneGate.ts. */}
      <Stack.Screen name="verify-phone" options={{ headerShown: false }} />
      {/* Public: the link in a password-reset email opens this signed out. */}
      <Stack.Screen name="reset-password" options={{ headerShown: false }} />
      {/* Public: Meta must be able to fetch this without a login. */}
      <Stack.Screen name="privacy" options={{ title: 'Privacy Policy' }} />
      {/* Titles are declared here so a screen never flashes its file path while loading. */}
      <Stack.Screen name="billing" options={{ title: 'Plan & billing' }} />
      <Stack.Screen name="whatsapp-connect" options={{ title: 'Connect WhatsApp' }} />
      <Stack.Screen name="permissions-onboarding" options={{ title: 'Permissions' }} />
      <Stack.Screen name="settings/account" options={{ title: 'Account' }} />
      <Stack.Screen name="settings/call-cover" options={{ title: 'Missed & declined calls' }} />
      <Stack.Screen name="settings/connection" options={{ title: 'Connection' }} />
      <Stack.Screen name="settings/google-calendar" options={{ title: 'Google Calendar' }} />
      <Stack.Screen name="settings/microphone" options={{ title: 'Microphone' }} />
      <Stack.Screen name="settings/notifications" options={{ title: 'Notifications' }} />
      <Stack.Screen name="settings/voice" options={{ title: 'Voice' }} />
      <Stack.Screen name="settings/whatsapp-agent" options={{ title: 'Agent on WhatsApp' }} />
      <Stack.Screen name="settings/whatsapp-business" options={{ title: 'WhatsApp for customers' }} />
    </Stack>
  );
}
